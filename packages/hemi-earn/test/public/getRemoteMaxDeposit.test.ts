import { getGateway, getMaxDeposit } from "@vetro-protocol/gateway/actions";
import { type Address, type Client, zeroAddress } from "viem";
import { asset } from "viem-erc4626/actions";
import { describe, expect, it, vi } from "vitest";

import { getAssetData } from "../../src/actions/public/getAssetData.ts";
import { getRemoteMaxDeposit } from "../../src/actions/public/getRemoteMaxDeposit.ts";

vi.mock("../../src/actions/public/getAssetData.ts", () => ({
  getAssetData: vi.fn(),
}));

vi.mock("@vetro-protocol/gateway/actions", () => ({
  getGateway: vi.fn(),
  getMaxDeposit: vi.fn(),
}));

vi.mock("viem-erc4626/actions", () => ({
  asset: vi.fn(),
}));

// @ts-expect-error - Empty clients are sufficient for mocked action tests
const client: Client = {};
// @ts-expect-error - Empty clients are sufficient for mocked action tests
const ethereumClient: Client = {};
const assetAddress = "0x000000000000000000000000000000000000dEaD" as Address;
const remoteAsset = "0x000000000000000000000000000000000000c0DE" as Address;
const remoteShare = "0x000000000000000000000000000000000000FEeD" as Address;
const gateway = "0x000000000000000000000000000000000000bEEF" as Address;

describe("getRemoteMaxDeposit", function () {
  it("reads the remote asset and gateway, then returns the max deposit", async function () {
    vi.mocked(getAssetData).mockResolvedValue({
      enabled: true,
      remoteAsset,
      remoteShare,
      share: zeroAddress,
    });
    vi.mocked(asset).mockResolvedValue(remoteAsset);
    vi.mocked(getGateway).mockResolvedValue(gateway);
    vi.mocked(getMaxDeposit).mockResolvedValue(123n);

    await expect(
      getRemoteMaxDeposit(client, { asset: assetAddress, ethereumClient }),
    ).resolves.toBe(123n);

    expect(getAssetData).toHaveBeenCalledExactlyOnceWith(client, {
      asset: assetAddress,
    });
    expect(asset).toHaveBeenCalledExactlyOnceWith(ethereumClient, {
      address: remoteShare,
    });
    expect(getGateway).toHaveBeenCalledExactlyOnceWith(ethereumClient, {
      address: remoteAsset,
    });
    expect(getMaxDeposit).toHaveBeenCalledExactlyOnceWith(ethereumClient, {
      address: gateway,
      tokenIn: remoteAsset,
    });
  });

  it("returns zero without Ethereum reads when deposits are disabled", async function () {
    vi.mocked(getAssetData).mockResolvedValue({
      enabled: false,
      remoteAsset,
      remoteShare,
      share: zeroAddress,
    });

    await expect(
      getRemoteMaxDeposit(client, { asset: assetAddress, ethereumClient }),
    ).resolves.toBe(0n);

    expect(asset).not.toHaveBeenCalled();
    expect(getGateway).not.toHaveBeenCalled();
    expect(getMaxDeposit).not.toHaveBeenCalled();
  });

  it("rejects an undefined Hemi client", async function () {
    await expect(
      getRemoteMaxDeposit(undefined as unknown as Client, {
        asset: assetAddress,
        ethereumClient,
      }),
    ).rejects.toThrow("Client is not defined");
  });

  it("rejects an undefined Ethereum client", async function () {
    await expect(
      getRemoteMaxDeposit(client, {
        asset: assetAddress,
        // @ts-expect-error - Testing invalid input
        ethereumClient: undefined,
      }),
    ).rejects.toThrow("Ethereum client is not defined");
  });

  it("rejects an invalid asset", async function () {
    await expect(
      getRemoteMaxDeposit(client, {
        asset: zeroAddress,
        ethereumClient,
      }),
    ).rejects.toThrow("Asset address is invalid");
  });
});
