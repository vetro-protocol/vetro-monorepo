import { isAddressValid } from "@vetro-protocol/core";
import { getGateway, getMaxDeposit } from "@vetro-protocol/gateway/actions";
import type { Address, Client } from "viem";
import { asset } from "viem-erc4626/actions";

import { hemiEarnRouterAddress } from "../../constants.ts";

import { getAssetData } from "./getAssetData.ts";

export const getRemoteMaxDeposit = async function (
  client: Client,
  {
    address = hemiEarnRouterAddress,
    asset: hemiAsset,
    ethereumClient,
  }: {
    address?: Address;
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

  const { enabled, remoteAsset, remoteShare } = await getAssetData(client, {
    address,
    asset: hemiAsset,
  });

  if (!enabled) {
    return 0n;
  }

  const peggedToken = await asset(ethereumClient, { address: remoteShare });
  const gateway = await getGateway(ethereumClient, { address: peggedToken });

  return getMaxDeposit(ethereumClient, {
    address: gateway,
    tokenIn: remoteAsset,
  });
};
