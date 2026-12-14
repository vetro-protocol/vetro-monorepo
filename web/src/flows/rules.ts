import type { FlowSnapshot } from "@vetro-protocol/tx-flow";
import type { ToastData } from "components/base/toast";
import { type Address, isAddressEqual } from "viem";

import type { FlowEntry, FlowForm } from "./meta";
import { hasOnChainProgress } from "./status";

type FlowUiState = {
  form?: FlowForm;
  nextToastId: number;
  openFlowId?: string;
  toasts: ToastData[];
};

export type FlowUiAction =
  | { flowId: string | undefined; form: FlowForm | undefined; type: "open" }
  | { type: "close" }
  | { flowId: string; type: "flow-removed" }
  | { id: number | string; type: "toast-dismissed" }
  | { toast: Omit<ToastData, "id">; type: "toast-shown" };

export const initialFlowUiState: FlowUiState = { nextToastId: 1, toasts: [] };

export const flowUiReducer = function (
  state: FlowUiState,
  action: FlowUiAction,
) {
  switch (action.type) {
    case "open":
      return { ...state, form: action.form, openFlowId: action.flowId };
    case "close":
      return { ...state, form: undefined, openFlowId: undefined };
    case "flow-removed":
      return state.openFlowId === action.flowId
        ? { ...state, openFlowId: undefined }
        : state;
    case "toast-shown":
      return {
        ...state,
        nextToastId: state.nextToastId + 1,
        toasts: [...state.toasts, { ...action.toast, id: state.nextToastId }],
      };
    case "toast-dismissed":
      return {
        ...state,
        toasts: state.toasts.filter((toast) => toast.id !== action.id),
      };
    default:
      return state;
  }
};

export const isSettled = (snapshot: FlowSnapshot) =>
  snapshot.status === "succeeded" || snapshot.status === "abandoned";

export const isActive = (snapshot: FlowSnapshot) =>
  snapshot.status === "running" || snapshot.status === "paused";

export const getRelease = function (snapshot: FlowSnapshot) {
  if (isSettled(snapshot)) {
    return "remove";
  }
  return snapshot.status === "paused" && !hasOnChainProgress(snapshot)
    ? "abandon"
    : "keep";
};

export const selectActiveFlows = ({
  account,
  entries,
}: {
  account: Address | undefined;
  entries: FlowEntry[];
}) =>
  account === undefined
    ? []
    : entries.filter(function (entry) {
        const snapshot = entry.flow.getSnapshot();
        return isActive(snapshot) && isAddressEqual(snapshot.account, account);
      });

export const findFormFlow = ({
  account,
  entries,
  form,
}: {
  account: Address | undefined;
  entries: FlowEntry[];
  form: FlowForm;
}) =>
  selectActiveFlows({ account, entries }).find(
    (entry) =>
      entry.meta.type === form.type &&
      entry.flow.getSnapshot().status === "running" &&
      (entry.meta.type !== "gateway.redeem" || entry.meta.source === "queue") &&
      isAddressEqual(
        entry.flow.getSnapshot().input.address,
        form.peggedToken.gatewayAddress,
      ),
  )?.flowId;
