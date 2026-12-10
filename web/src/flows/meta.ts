import type { Token } from "@vetro-protocol/core";
import type { FlowDefinition, RunningFlow } from "@vetro-protocol/tx-flow";
import type { ActivityPage } from "components/base/activityList/types";
import type { ToastContent } from "components/base/toast";
import type { TokenWithGateway } from "types";
import type { Address } from "viem";

import type { gatewayCancelRedeemRequestFlow } from "./gatewayCancelRedeemRequest";
import type { gatewayDepositFlow } from "./gatewayDeposit";
import type { gatewayRedeemFlow } from "./gatewayRedeem";
import type { gatewayRequestRedeemFlow } from "./gatewayRequestRedeem";

// A step whose transaction goes to the activity list, with an optional toast
// when it succeeds.
export type TrackedStep = {
  activity: { page: ActivityPage; text: string; title: string };
  stepId: string;
  toast?: ToastContent;
};

type TrackedSteps = [TrackedStep, ...TrackedStep[]];

type DepositMeta = {
  fromAmount: string;
  fromToken: TokenWithGateway;
  outputAmount: bigint | undefined;
  outputValue: string;
  stake?: {
    needsApproval: boolean;
    previewAssets: bigint;
    shareToken: Token;
    stakingVaultAddress: Address;
  };
  startedWithApproval: boolean;
  toToken: TokenWithGateway;
  tracked: TrackedSteps;
  type: "gateway.deposit";
};

export type RedeemMeta = {
  amountLocked?: bigint;
  fromAmount: string;
  fromToken: TokenWithGateway;
  outputAmount: bigint | undefined;
  outputValue: string;
  source: "form" | "queue";
  startedWithApproval: boolean;
  toToken: TokenWithGateway;
  tracked: TrackedSteps;
  type: "gateway.redeem";
};

type RequestRedeemMeta = {
  fromAmount: string;
  fromToken: TokenWithGateway;
  startedWithApproval: boolean;
  subtitle: string;
  tracked: TrackedSteps;
  type: "gateway.request-redeem";
};

type CancelRedeemMeta = {
  peggedToken: TokenWithGateway;
  redeemableAmount: bigint;
  tracked: TrackedSteps;
  type: "gateway.cancel-redeem-request";
};

export type FlowMeta =
  CancelRedeemMeta | DepositMeta | RedeemMeta | RequestRedeemMeta;

export type FlowForm =
  | {
      amountLocked: bigint;
      peggedToken: TokenWithGateway;
      type: "gateway.redeem";
      whitelistedTokens: TokenWithGateway[];
    }
  | {
      peggedToken: TokenWithGateway;
      redeemableAmount: bigint;
      type: "gateway.cancel-redeem-request";
    };

type FlowTypes<D> =
  D extends FlowDefinition<infer Input, infer Results>
    ? { input: Input; results: Results }
    : never;

type Entry<D, Meta> = {
  flow: RunningFlow<FlowTypes<D>["input"], FlowTypes<D>["results"]>;
  flowId: string;
  meta: Meta;
  resumed: boolean;
};

export type DepositEntry = Entry<typeof gatewayDepositFlow, DepositMeta>;
export type RedeemEntry = Entry<typeof gatewayRedeemFlow, RedeemMeta>;
export type RequestRedeemEntry = Entry<
  typeof gatewayRequestRedeemFlow,
  RequestRedeemMeta
>;
export type CancelRedeemEntry = Entry<
  typeof gatewayCancelRedeemRequestFlow,
  CancelRedeemMeta
>;

export type FlowEntry =
  CancelRedeemEntry | DepositEntry | RedeemEntry | RequestRedeemEntry;

export const isEntryOf = <Type extends FlowMeta["type"]>(
  entry: FlowEntry,
  type: Type,
): entry is Extract<FlowEntry, { meta: { type: Type } }> =>
  entry.meta.type === type;
