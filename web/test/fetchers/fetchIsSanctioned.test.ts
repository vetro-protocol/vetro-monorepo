import { QueryClient } from "@tanstack/react-query";
import type { Address, Client } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchIsSanctioned } from "../../src/fetchers/fetchIsSanctioned";

const mocks = vi.hoisted(() => ({
  gatewayAddresses: [
    "0x0000000000000000000000000000000000000101" as Address,
    "0x0000000000000000000000000000000000000102" as Address,
  ],
  getTreasury: vi.fn(),
  isSanctioned: vi.fn(),
}));

vi.mock("@vetro-protocol/gateway", () => ({
  gatewayAddresses: mocks.gatewayAddresses,
}));

vi.mock("@vetro-protocol/gateway/actions", () => ({
  getTreasury: mocks.getTreasury,
}));

vi.mock("@vetro-protocol/treasury/actions", () => ({
  isSanctioned: mocks.isSanctioned,
}));

const address = "0x0000000000000000000000000000000000000020" as Address;
const treasuryOne = "0x0000000000000000000000000000000000000201" as Address;
const treasuryTwo = "0x0000000000000000000000000000000000000202" as Address;

// @ts-expect-error - We only create an empty client for testing purposes
const client: Client = {};

describe("fetchIsSanctioned", function () {
  beforeEach(function () {
    vi.resetAllMocks();
    mocks.getTreasury
      .mockResolvedValueOnce(treasuryOne)
      .mockResolvedValueOnce(treasuryTwo);
  });

  it("checks each gateway's treasury for the requested account", async function () {
    mocks.isSanctioned.mockResolvedValue(false);

    await expect(fetchIsSanctioned({ address, client })).resolves.toBe(false);
    expect(mocks.getTreasury).toHaveBeenCalledTimes(2);
    expect(mocks.getTreasury).toHaveBeenNthCalledWith(1, client, {
      address: mocks.gatewayAddresses[0],
    });
    expect(mocks.getTreasury).toHaveBeenNthCalledWith(2, client, {
      address: mocks.gatewayAddresses[1],
    });
    expect(mocks.isSanctioned).toHaveBeenCalledTimes(2);
    expect(mocks.isSanctioned).toHaveBeenNthCalledWith(1, client, {
      account: address,
      address: treasuryOne,
    });
    expect(mocks.isSanctioned).toHaveBeenNthCalledWith(2, client, {
      account: address,
      address: treasuryTwo,
    });
  });

  it("blocks despite another gateway's treasury read failing", async function () {
    mocks.getTreasury
      .mockReset()
      .mockRejectedValueOnce(new Error("RPC failure"))
      .mockResolvedValueOnce(treasuryTwo);
    mocks.isSanctioned.mockResolvedValue(true);

    await expect(fetchIsSanctioned({ address, client })).resolves.toBe(true);
  });

  it.each([0, 1])(
    "blocks when sanctions read %i rejects and the other treasury returns true",
    async function (failedReadIndex) {
      if (failedReadIndex === 0) {
        mocks.isSanctioned
          .mockRejectedValueOnce(new Error("RPC failure"))
          .mockResolvedValueOnce(true);
      } else {
        mocks.isSanctioned
          .mockResolvedValueOnce(true)
          .mockRejectedValueOnce(new Error("RPC failure"));
      }

      await expect(fetchIsSanctioned({ address, client })).resolves.toBe(true);
    },
  );

  it.each(["treasury", "sanctions"])(
    "rejects when a %s read fails and no treasury flags the account",
    async function (failedRead) {
      const error = new Error("RPC failure");
      mocks.isSanctioned.mockResolvedValue(false);
      if (failedRead === "treasury") {
        mocks.getTreasury
          .mockReset()
          .mockResolvedValueOnce(treasuryOne)
          .mockRejectedValueOnce(error);
      } else {
        mocks.isSanctioned
          .mockResolvedValueOnce(false)
          .mockRejectedValueOnce(error);
      }

      await expect(fetchIsSanctioned({ address, client })).rejects.toBe(error);
    },
  );

  it("rejects when every sanctions read fails", async function () {
    const error = new Error("RPC failure");
    mocks.isSanctioned.mockRejectedValue(error);

    await expect(fetchIsSanctioned({ address, client })).rejects.toBe(error);
  });

  it("does not cache an unavailable check as a fresh false result", async function () {
    const queryClient = new QueryClient();
    const options = {
      gcTime: Infinity,
      queryFn: () => fetchIsSanctioned({ address, client }),
      queryKey: ["is-sanctioned", address],
      retry: false,
      staleTime: 1000 * 60 * 60,
    };
    const error = new Error("RPC failure");
    mocks.isSanctioned.mockRejectedValue(error);

    try {
      await expect(queryClient.fetchQuery(options)).rejects.toBe(error);
      expect(queryClient.getQueryData(options.queryKey)).toBeUndefined();

      mocks.getTreasury.mockResolvedValue(treasuryOne);
      mocks.isSanctioned.mockResolvedValue(true);

      await expect(queryClient.fetchQuery(options)).resolves.toBe(true);
    } finally {
      queryClient.clear();
    }
  });

  it("preserves a confirmed sanctioned result after a failed refetch", async function () {
    const queryClient = new QueryClient();
    const options = {
      gcTime: Infinity,
      queryFn: () => fetchIsSanctioned({ address, client }),
      queryKey: ["is-sanctioned", address],
      retry: false,
      staleTime: 0,
    };
    mocks.isSanctioned.mockResolvedValue(true);

    try {
      await expect(queryClient.fetchQuery(options)).resolves.toBe(true);

      const error = new Error("RPC failure");
      mocks.getTreasury.mockResolvedValue(treasuryOne);
      mocks.isSanctioned.mockRejectedValue(error);

      await expect(queryClient.fetchQuery(options)).rejects.toBe(error);
      expect(queryClient.getQueryData(options.queryKey)).toBe(true);
    } finally {
      queryClient.clear();
    }
  });
});
