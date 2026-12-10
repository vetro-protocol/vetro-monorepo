import {
  createFlowStore,
  type FlowDefinition,
  type FlowEmitter,
  type FlowEvents,
  type RunningFlow,
  type WalletClient,
} from "@vetro-protocol/tx-flow";
import type { ToastData } from "components/base/toast";
import { listenToFlow } from "flows/effects";
import { gatewayCancelRedeemRequestFlow } from "flows/gatewayCancelRedeemRequest";
import { gatewayDepositFlow } from "flows/gatewayDeposit";
import { gatewayRedeemFlow } from "flows/gatewayRedeem";
import { gatewayRequestRedeemFlow } from "flows/gatewayRequestRedeem";
import { withGeoRestriction } from "flows/geoRestriction";
import type { FlowEntry, FlowForm, FlowMeta } from "flows/meta";
import {
  findFormFlow,
  type FlowUiAction,
  flowUiReducer,
  getRelease,
  initialFlowUiState,
  isSettled,
  selectActiveFlows,
} from "flows/rules";
import i18next from "i18next";
import { allChains } from "networks";
import { queryClient } from "providers/queryClient";
import { config } from "providers/web3Provider";
import { useCallback, useSyncExternalStore } from "react";
import type { Address, Client } from "viem";
import { getPublicClient, getWalletClient } from "wagmi/actions";

const publicClients: Record<number, Client> = Object.fromEntries(
  allChains.flatMap(function (chain) {
    const client = getPublicClient(config, { chainId: chain.id });
    return client ? [[chain.id, client]] : [];
  }),
);

const clientsWith = (publicClient: Client, walletClient: WalletClient) => ({
  public: { ...publicClients, [walletClient.chain.id]: publicClient },
  wallet: { [walletClient.chain.id]: walletClient },
});

export const getWalletClients = async function () {
  const entries = await Promise.all(
    allChains.map(async function (chain) {
      try {
        const client = await getWalletClient(config, {
          assertChainId: false,
          chainId: chain.id,
        });
        return [[chain.id, client]];
      } catch {
        return [];
      }
    }),
  );
  return Object.fromEntries(entries.flat()) as Record<number, WalletClient>;
};

const getLocalStorage = function () {
  try {
    return globalThis.localStorage as Storage | undefined;
  } catch {
    return undefined;
  }
};

let state = initialFlowUiState;
let version = 0;
const listeners = new Set<() => void>();

const notify = function () {
  version++;
  listeners.forEach((listener) => listener());
};

const dispatch = function (action: FlowUiAction) {
  state = flowUiReducer(state, action);
  notify();
};

const subscribe = function (listener: () => void) {
  listeners.add(listener);
  return function () {
    listeners.delete(listener);
  };
};

export { isActive, selectActiveFlows } from "flows/rules";

export const showFlowToast = (toast: Omit<ToastData, "id">) =>
  dispatch({ toast, type: "toast-shown" });

export const dismissToast = (id: number | string) =>
  dispatch({ id, type: "toast-dismissed" });

const definitions = [
  gatewayCancelRedeemRequestFlow,
  gatewayDepositFlow,
  gatewayRedeemFlow,
  gatewayRequestRedeemFlow,
].map(withGeoRestriction);

export type FlowType = (typeof definitions)[number]["type"];

type TypesOf<Type extends FlowType> =
  Extract<(typeof definitions)[number], { type: Type }> extends FlowDefinition<
    infer Input,
    infer Results,
    Type
  >
    ? { input: Input; results: Results }
    : never;

const flows = createFlowStore({
  definitions,
  key: "vetro:tx-flows",
  storage: getLocalStorage(),
});

flows.subscribe(notify);

const removeEntry = function (entry: FlowEntry) {
  dispatch({ flowId: entry.flowId, type: "flow-removed" });
  flows.remove(entry.flowId);
};

flows.onFlow(function (stored) {
  // TypeScript cannot check that a meta and its flow belong together.
  const entry = stored as FlowEntry;
  listenToFlow({ entry, queryClient, showToast: showFlowToast });
  stored.flow.on("change", function (snapshot, change) {
    if (
      change.kind === "step" &&
      change.to === "signing" &&
      state.openFlowId === undefined
    ) {
      dispatch({ flowId: entry.flowId, form: undefined, type: "open" });
    }
    if (
      change.kind === "flow" &&
      isSettled(snapshot) &&
      state.openFlowId !== entry.flowId
    ) {
      removeEntry(entry);
    }
  });
  stored.flow.on("unexpected-error", function () {
    showFlowToast({
      title: i18next.t("pages.server-error.title"),
      variant: "error",
    });
    queueMicrotask(() => removeEntry(entry));
  });
});

const getEntries = () => flows.list() as FlowEntry[];

const findEntry = (flowId: string | undefined) =>
  flowId === undefined
    ? undefined
    : (flows.get(flowId) as FlowEntry | undefined);

const release = function (entry: FlowEntry) {
  const kind = getRelease(entry.flow.getSnapshot());
  if (kind === "abandon") {
    entry.flow.send({ type: "abandon" });
  }
  if (kind !== "keep") {
    removeEntry(entry);
  }
};

const setOpen = function ({
  flowId,
  form,
}: {
  flowId: string | undefined;
  form: FlowForm | undefined;
}) {
  const previous = findEntry(state.openFlowId);
  dispatch({ flowId, form, type: "open" });
  if (previous && previous.flowId !== flowId) {
    release(previous);
  }
};

export type StartFlowParams<Type extends FlowType> = {
  from?: keyof TypesOf<Type>["results"] & string;
  input: TypesOf<Type>["input"];
  meta: FlowMeta;
  onEvents?: (
    emitter: FlowEmitter<FlowEvents<TypesOf<Type>["results"]>>,
  ) => void;
  open?: boolean;
  publicClient: Client;
  replaces?: (entry: FlowEntry) => boolean;
  type: Type;
  walletClient: WalletClient;
};

const abandonReplaced = function ({
  account,
  replaces,
}: {
  account: Address | undefined;
  replaces: (entry: FlowEntry) => boolean;
}) {
  selectActiveFlows({ account, entries: getEntries() })
    .filter(
      (entry) =>
        getRelease(entry.flow.getSnapshot()) === "abandon" && replaces(entry),
    )
    .forEach(function (entry) {
      entry.flow.send({ type: "abandon" });
      removeEntry(entry);
    });
};

export const startFlow = function <Type extends FlowType>({
  from,
  input,
  meta,
  onEvents,
  open = true,
  publicClient,
  replaces,
  type,
  walletClient,
}: StartFlowParams<Type>) {
  if (replaces) {
    abandonReplaced({ account: walletClient.account?.address, replaces });
  }
  const { flow, flowId } = flows.start(type, {
    clients: clientsWith(publicClient, walletClient),
    from,
    input,
    meta,
  });
  onEvents?.(flow);
  if (open) {
    setOpen({
      flowId,
      form: state.form?.type === type ? state.form : undefined,
    });
  }
  return { flow, flowId };
};

// The wallet can be on any chain of the app: the engine switches it for each
// step.
export const restoreFlows = (wallet: Record<number, WalletClient>) =>
  flows.restore({ public: publicClients, wallet });

export const openFlow = function (flowId: string) {
  if (findEntry(flowId)) {
    setOpen({ flowId, form: undefined });
  }
};

export const dismissFlow = function (flowId: string) {
  const entry = findEntry(flowId);
  if (!entry) {
    return;
  }
  entry.flow.send({ type: "abandon" });
  removeEntry(entry);
};

export const closeOpenFlow = function () {
  const entry = findEntry(state.openFlowId);
  dispatch({ type: "close" });
  if (entry) {
    release(entry);
  }
};

export const closeFlow = function (flowId: string) {
  if (state.openFlowId === flowId) {
    closeOpenFlow();
  }
};

export const sendFlowCommand = (flowId: string, command: { type: "retry" }) =>
  findEntry(flowId)?.flow.send(command) ?? false;

export const getFlow = (flowId: string): RunningFlow | undefined =>
  findEntry(flowId)?.flow;

export const openForm = ({
  account,
  form,
}: {
  account: Address | undefined;
  form: FlowForm;
}) =>
  setOpen({
    flowId: findFormFlow({ account, entries: getEntries(), form }),
    form,
  });

export const getFlowState = () => ({ ...state, entries: getEntries() });

export const useFlowEntry = (flowId: string | undefined) =>
  useSyncExternalStore(
    subscribe,
    () => findEntry(flowId),
    () => undefined,
  );

export const useRunningFlowSnapshot = function <Input, Results>(
  flow: RunningFlow<Input, Results>,
) {
  const subscribeToFlow = useCallback(
    function (listener: () => void) {
      flow.on("change", listener);
      return function () {
        flow.off("change", listener);
      };
    },
    [flow],
  );
  return useSyncExternalStore(
    subscribeToFlow,
    () => flow.getSnapshot(),
    () => flow.getSnapshot(),
  );
};

export const useFlowSnapshot = (flowId: string | undefined) =>
  useSyncExternalStore(
    subscribe,
    () => findEntry(flowId)?.flow.getSnapshot(),
    () => undefined,
  );

const noToasts: ToastData[] = [];

export const useFlowToasts = () =>
  useSyncExternalStore(
    subscribe,
    () => state.toasts,
    () => noToasts,
  );

export const useOpenFlowId = () =>
  useSyncExternalStore(
    subscribe,
    () => state.openFlowId,
    () => undefined,
  );

export const useOpenForm = () =>
  useSyncExternalStore(
    subscribe,
    () => state.form,
    () => undefined,
  );

const noActiveFlows: FlowEntry[] = [];
const activeFlowsByAccount = new Map<
  string,
  { flows: FlowEntry[]; version: number }
>();

// useSyncExternalStore needs the same array until the store changes.
const getActiveFlows = function (account: Address | undefined) {
  if (account === undefined) {
    return noActiveFlows;
  }
  const key = account.toLowerCase();
  const cached = activeFlowsByAccount.get(key);
  if (cached?.version === version) {
    return cached.flows;
  }
  const active = selectActiveFlows({ account, entries: getEntries() });
  activeFlowsByAccount.set(key, { flows: active, version });
  return active;
};

export const useActiveFlows = (account: Address | undefined) =>
  useSyncExternalStore(
    subscribe,
    () => getActiveFlows(account),
    () => noActiveFlows,
  );

export const useHasActiveFlow = (
  account: Address | undefined,
  predicate: (entry: FlowEntry) => boolean,
) =>
  useSyncExternalStore(
    subscribe,
    () => selectActiveFlows({ account, entries: getEntries() }).some(predicate),
    () => false,
  );
