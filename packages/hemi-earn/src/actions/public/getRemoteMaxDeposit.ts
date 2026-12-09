import { isAddressValid } from "@vetro-protocol/core";
import { getGateway, getMaxDeposit } from "@vetro-protocol/gateway/actions";
import type { Address, Client } from "viem";
import { asset } from "viem-erc4626/actions";

import { getAssetData } from "./getAssetData.ts";

export async function getRemoteMaxDeposit(
  client: Client,
  {
    asset: hemiAsset,
    ethereumClient,
  }: {
    asset: Address;
    ethereumClient: Client;
  },
) {
  if (!client) {
    throw new Error("Client is not defined");
  }
  if (!ethereumClient) {
    throw new Error("Ethereum client is not defined");
  }
  if (!isAddressValid(hemiAsset)) {
    throw new Error("Asset address is invalid");
  }

  const { enabled, remoteShare } = await getAssetData(client, {
    asset: hemiAsset,
  });

  if (!enabled) {
    return 0n;
  }

  const remoteAsset = await asset(ethereumClient, { address: remoteShare });
  const gateway = await getGateway(ethereumClient, { address: remoteAsset });

  return getMaxDeposit(ethereumClient, {
    address: gateway,
    tokenIn: remoteAsset,
  });
}
