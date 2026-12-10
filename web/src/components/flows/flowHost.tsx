import { Toaster } from "components/base/toast";
import { CancelRedeemModal } from "components/swapForm/cancelRedeemModal";
import { ClaimRedeemFlowDrawer } from "components/swapForm/redeemQueue";
import { type FlowForm, isEntryOf } from "flows/meta";
import { useCallback, useEffect } from "react";
import {
  closeFlow,
  closeOpenFlow,
  dismissToast,
  getWalletClients,
  restoreFlows,
  useFlowEntry,
  useFlowToasts,
  useOpenFlowId,
  useOpenForm,
} from "stores/flowStore";
import { useAccount, useWalletClient } from "wagmi";

import { SwapDepositFlowDrawer } from "./swapDepositFlowDrawer";
import { SwapRedeemFlowDrawer } from "./swapRedeemFlowDrawer";
import { SwapRequestRedeemFlowDrawer } from "./swapRequestRedeemFlowDrawer";

function HostedFlow({ flowId }: { flowId: string }) {
  const entry = useFlowEntry(flowId);
  const onClose = useCallback(() => closeFlow(flowId), [flowId]);
  if (!entry) {
    return null;
  }
  if (isEntryOf(entry, "gateway.cancel-redeem-request")) {
    return (
      <CancelRedeemModal
        flowId={flowId}
        onClose={onClose}
        peggedToken={entry.meta.peggedToken}
        redeemableAmount={entry.meta.redeemableAmount}
      />
    );
  }
  if (isEntryOf(entry, "gateway.deposit")) {
    return <SwapDepositFlowDrawer entry={entry} />;
  }
  if (isEntryOf(entry, "gateway.redeem")) {
    return entry.meta.source === "queue" ? (
      <ClaimRedeemFlowDrawer
        amountLocked={entry.meta.amountLocked ?? 0n}
        flowId={flowId}
        onClose={onClose}
        peggedToken={entry.meta.fromToken}
        whitelistedTokens={[entry.meta.toToken]}
      />
    ) : (
      <SwapRedeemFlowDrawer entry={entry} />
    );
  }
  return isEntryOf(entry, "gateway.request-redeem") ? (
    <SwapRequestRedeemFlowDrawer entry={entry} />
  ) : null;
}

function OpenForm({
  flowId,
  form,
}: {
  flowId: string | undefined;
  form: FlowForm;
}) {
  if (form.type === "gateway.cancel-redeem-request") {
    return (
      <CancelRedeemModal
        flowId={flowId}
        onClose={closeOpenFlow}
        peggedToken={form.peggedToken}
        redeemableAmount={form.redeemableAmount}
      />
    );
  }
  return (
    <ClaimRedeemFlowDrawer
      amountLocked={form.amountLocked}
      flowId={flowId}
      onClose={closeOpenFlow}
      peggedToken={form.peggedToken}
      whitelistedTokens={form.whitelistedTokens}
    />
  );
}

export function FlowHost() {
  const flowId = useOpenFlowId();
  const form = useOpenForm();
  const toasts = useFlowToasts();
  const { address } = useAccount();
  // The wallet client of the current chain: a wallet on any chain of the app
  // restores its flows.
  const { data: walletClient } = useWalletClient();

  useEffect(
    function resumeSavedFlows() {
      if (walletClient) {
        void getWalletClients().then(restoreFlows);
      }
    },
    [walletClient],
  );

  useEffect(
    function closeFlowOnAccountChange() {
      closeOpenFlow();
    },
    [address],
  );

  return (
    <>
      {form ? (
        <OpenForm flowId={flowId} form={form} />
      ) : (
        flowId && <HostedFlow flowId={flowId} key={flowId} />
      )}
      <Toaster onClose={dismissToast} toasts={toasts} />
    </>
  );
}
