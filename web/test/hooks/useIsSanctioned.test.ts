import { type Address, type Client, zeroAddress } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchIsSanctioned } from "../../src/hooks/useIsSanctioned";

const mocks = vi.hoisted(() => ({
  gatewayAddresses: [
    "0x0000000000000000000000000000000000000101" as Address,
    "0x0000000000000000000000000000000000000102" as Address,
  ],
  getSanctionsList: vi.fn(),
  getTreasury: vi.fn(),
  readContract: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: unknown) => options,
}));

vi.mock("@vetro-protocol/gateway", () => ({
  gatewayAddresses: mocks.gatewayAddresses,
}));

vi.mock("@vetro-protocol/gateway/actions", () => ({
  getTreasury: mocks.getTreasury,
}));

vi.mock("@vetro-protocol/treasury/actions", () => ({
  getSanctionsList: mocks.getSanctionsList,
}));

vi.mock("viem/actions", () => ({
  readContract: mocks.readContract,
}));

vi.mock("wagmi", () => ({
  useAccount: () => ({ address: undefined }),
}));

vi.mock("../../src/hooks/useEthereumClient", () => ({
  useEthereumClient: () => undefined,
}));

const address = "0x0000000000000000000000000000000000000020" as Address;
const treasuryOne = "0x0000000000000000000000000000000000000201" as Address;
const treasuryTwo = "0x0000000000000000000000000000000000000202" as Address;
const sanctionsOne = "0x0000000000000000000000000000000000000301" as Address;
const sanctionsTwo = "0x0000000000000000000000000000000000000302" as Address;

// @ts-expect-error - We only create an empty client for testing purposes
const client: Client = {};

describe("fetchIsSanctioned", function () {
  beforeEach(function () {
    vi.resetAllMocks();
  });

  it("skips a treasury whose sanctions list is disabled", async function () {
    mocks.getTreasury.mockResolvedValue(treasuryOne);
    mocks.getSanctionsList.mockResolvedValue(zeroAddress);

    await expect(fetchIsSanctioned({ address, client })).resolves.toBe(false);
    expect(mocks.readContract).not.toHaveBeenCalled();
  });

  it("blocks if any sanctions list returns true despite another read failing", async function () {
    mocks.getTreasury.mockImplementation(
      async (_client: Client, parameters: { address: Address }) =>
        parameters.address === mocks.gatewayAddresses[0]
          ? treasuryOne
          : Promise.reject(new Error("RPC failure")),
    );
    mocks.getSanctionsList.mockResolvedValue(sanctionsOne);
    mocks.readContract.mockResolvedValue(true);

    await expect(fetchIsSanctioned({ address, client })).resolves.toBe(true);
  });

  it.each([0, 1])(
    "blocks when sanctions read %i rejects and the other list returns true",
    async function (failedReadIndex) {
      mocks.getTreasury
        .mockResolvedValueOnce(treasuryOne)
        .mockResolvedValueOnce(treasuryTwo);
      mocks.getSanctionsList
        .mockResolvedValueOnce(sanctionsOne)
        .mockResolvedValueOnce(sanctionsTwo);
      if (failedReadIndex === 0) {
        mocks.readContract
          .mockRejectedValueOnce(new Error("RPC failure"))
          .mockResolvedValueOnce(true);
      } else {
        mocks.readContract
          .mockResolvedValueOnce(true)
          .mockRejectedValueOnce(new Error("RPC failure"));
      }

      await expect(fetchIsSanctioned({ address, client })).resolves.toBe(true);
    },
  );

  it("fails open when every sanctions check is disabled or fails", async function () {
    mocks.getTreasury.mockImplementation(
      async (_client: Client, parameters: { address: Address }) =>
        parameters.address === mocks.gatewayAddresses[0]
          ? treasuryOne
          : treasuryTwo,
    );
    mocks.getSanctionsList
      .mockResolvedValueOnce(zeroAddress)
      .mockRejectedValueOnce(new Error("RPC failure"));

    await expect(fetchIsSanctioned({ address, client })).resolves.toBe(false);
  });

  it("checks each configured sanctions list", async function () {
    mocks.getTreasury
      .mockResolvedValueOnce(treasuryOne)
      .mockResolvedValueOnce(treasuryTwo);
    mocks.getSanctionsList
      .mockResolvedValueOnce(sanctionsOne)
      .mockResolvedValueOnce(sanctionsTwo);
    mocks.readContract
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);

    await expect(fetchIsSanctioned({ address, client })).resolves.toBe(false);
    expect(mocks.readContract).toHaveBeenCalledTimes(2);
    expect(mocks.readContract).toHaveBeenNthCalledWith(1, client, {
      abi: expect.anything(),
      address: sanctionsOne,
      args: [address],
      functionName: "isSanctioned",
    });
    expect(mocks.readContract).toHaveBeenNthCalledWith(2, client, {
      abi: expect.anything(),
      address: sanctionsTwo,
      args: [address],
      functionName: "isSanctioned",
    });
  });
});
