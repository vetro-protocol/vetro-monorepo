import {
  type Address,
  type Client,
  encodeFunctionData,
  isAddress,
  isAddressEqual,
  zeroAddress,
} from "viem";
import { writeContract } from "viem/actions";

import { gatewayAbi } from "../../abi/gatewayAbi.ts";
import { getWithdrawalDelayEnabled } from "../public/getWithdrawalDelayEnabled.ts";

export type RequestRedeemParams = {
  address: Address;
  peggedTokenAmount: bigint;
};

export const validateRequestRedeem = function ({
  address,
  peggedTokenAmount,
}: RequestRedeemParams) {
  if (!address || !isAddress(address)) {
    return "Invalid gateway address";
  }
  if (isAddressEqual(address, zeroAddress)) {
    return "Gateway address cannot be zero address";
  }
  if (typeof peggedTokenAmount !== "bigint") {
    return "Amount must be a bigint";
  }
  if (peggedTokenAmount <= 0n) {
    return "Amount must be greater than 0";
  }
  return undefined;
};

export const checkRequestRedeem = async function (
  client: Client,
  params: RequestRedeemParams,
) {
  const reason = validateRequestRedeem(params);
  if (reason) {
    return reason;
  }
  const delayEnabled = await getWithdrawalDelayEnabled(client, {
    address: params.address,
  });
  return delayEnabled ? undefined : "Withdrawal delay is not enabled";
};

export const requestRedeem = async function (
  client: Client,
  params: RequestRedeemParams,
) {
  if (!client.account) {
    throw new Error("Client must have an account");
  }
  if (!client.chain) {
    throw new Error("Chain is not defined on wallet client");
  }
  const reason = validateRequestRedeem(params);
  if (reason) {
    throw new Error(reason);
  }
  return writeContract(client, {
    abi: gatewayAbi,
    account: client.account,
    address: params.address,
    args: [params.peggedTokenAmount],
    chain: client.chain,
    functionName: "requestRedeem",
  });
};

export const encodeRequestRedeem = ({
  peggedTokenAmount,
}: Omit<RequestRedeemParams, "address">) =>
  encodeFunctionData({
    abi: gatewayAbi,
    args: [peggedTokenAmount],
    functionName: "requestRedeem",
  });
