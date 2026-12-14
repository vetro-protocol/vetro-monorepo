import { Address, Client, zeroAddress } from "viem";
import { readContract } from "viem/actions";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSanctionsList } from "../../src/actions/public/getSanctionsList.ts";

vi.mock("viem/actions", () => ({
  readContract: vi.fn(),
}));

const validParameters = {
  address: "0x1234567890123456789012345678901234567890" as Address,
};

// @ts-expect-error - We only create an empty client for testing purposes
const client: Client = {};

describe("getSanctionsList", function () {
  beforeEach(function () {
    vi.clearAllMocks();
  });

  it("should throw an error if client is not defined", async function () {
    await expect(
      // @ts-expect-error - Testing invalid input
      getSanctionsList(undefined, validParameters),
    ).rejects.toThrow("Client is not defined");
    expect(readContract).not.toHaveBeenCalled();
  });

  it("should throw an error if parameters are not provided", async function () {
    // @ts-expect-error - Testing invalid input
    await expect(getSanctionsList(client, undefined)).rejects.toThrow(
      "Parameters are required",
    );
    expect(readContract).not.toHaveBeenCalled();
  });

  it("should throw an error if the address is not provided", async function () {
    const parameters = {};
    // @ts-expect-error - Testing invalid input
    await expect(getSanctionsList(client, parameters)).rejects.toThrow(
      "Treasury address is invalid",
    );
    expect(readContract).not.toHaveBeenCalled();
  });

  it("should throw an error if the address is not valid", async function () {
    const parameters = {
      ...validParameters,
      address: "invalid_address",
    };
    // @ts-expect-error - Testing invalid input
    await expect(getSanctionsList(client, parameters)).rejects.toThrow(
      "Treasury address is invalid",
    );
    expect(readContract).not.toHaveBeenCalled();
  });

  it("should throw an error if the address is zero address", async function () {
    await expect(
      getSanctionsList(client, { address: zeroAddress }),
    ).rejects.toThrow("Treasury address is invalid");
    expect(readContract).not.toHaveBeenCalled();
  });

  it("should call readContract with the sanctionsList function and no args", async function () {
    await getSanctionsList(client, validParameters);

    expect(readContract).toHaveBeenCalledExactlyOnceWith(client, {
      abi: expect.anything(),
      address: validParameters.address,
      functionName: "sanctionsList",
    });
  });

  it("should return the sanctions list from the treasury", async function () {
    const sanctionsList = "0x1111111111111111111111111111111111111111";
    vi.mocked(readContract).mockResolvedValueOnce(sanctionsList);

    const result = await getSanctionsList(client, validParameters);

    expect(result).toBe(sanctionsList);
  });
});
