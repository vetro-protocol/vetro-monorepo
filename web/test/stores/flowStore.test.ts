import {
  type Change,
  type Command,
  type FlowSnapshot,
  type RunningFlow,
  type TxStepState,
  type WalletClient,
} from "@vetro-protocol/tx-flow";
import { EventEmitter } from "events";
import type { Client } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FlowEntry, FlowForm, FlowMeta } from "../../src/flows/meta";
import { selectActiveFlows } from "../../src/flows/rules";

type FakeFlow = RunningFlow & {
  crash: (error: Error) => void;
  dispose: () => void;
  push: (snapshot: FlowSnapshot, change: Change) => void;
  sent: Command[];
};

const created = vi.hoisted(function () {
  const items = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
    },
  });
  return {
    factory: undefined as
      ((flowId: string, initial?: FlowSnapshot) => FakeFlow) | undefined,
    flows: [] as FakeFlow[],
    storage: items,
  };
});

vi.mock("../../../packages/tx-flow/src/engine.ts", () => ({
  engine: {
    resume(_definition: unknown, { snapshot }: { snapshot: FlowSnapshot }) {
      const flow = created.factory!(snapshot.flowId, snapshot);
      created.flows.push(flow);
      return flow;
    },
    start(_definition: unknown, { flowId }: { flowId: string }) {
      const flow = created.factory!(flowId);
      created.flows.push(flow);
      return flow;
    },
  },
}));

vi.mock("../../src/flows/effects", () => ({ listenToFlow: vi.fn() }));

let listenToFlow: typeof import("../../src/flows/effects").listenToFlow;
let store: typeof import("../../src/stores/flowStore");

const account = "0x0000000000000000000000000000000000000001";
const otherAccount = "0x0000000000000000000000000000000000000002";
const gatewayAddress = "0x0000000000000000000000000000000000000003";
const otherGatewayAddress = "0x0000000000000000000000000000000000000004";

const createSnapshot = function ({
  flowId,
  owner = account,
  state = { status: "idle" },
  status = "running",
}: {
  flowId: string;
  owner?: `0x${string}`;
  state?: TxStepState;
  status?: FlowSnapshot["status"];
}): FlowSnapshot {
  const base = {
    account: owner,
    chainId: 1,
    flowId,
    input: { address: gatewayAddress },
    path: [
      {
        key: "cancel#0" as const,
        kind: "tx" as const,
        state,
        stepId: "cancel",
      },
    ],
    results: {},
    type: "gateway.cancel-redeem-request",
  };
  if (status === "succeeded") {
    return { ...base, status };
  }
  if (status === "paused") {
    return { ...base, current: "cancel#0", retry: "resend", status };
  }
  return { ...base, current: "cancel#0", status };
};

function createFakeFlow(flowId: string, initial?: FlowSnapshot): FakeFlow {
  let snapshot = initial ?? createSnapshot({ flowId });
  const emitter = new EventEmitter();
  const plain = (listener: unknown) => listener as (...args: unknown[]) => void;
  const sent: Command[] = [];
  const flow: FakeFlow = {
    can: () => true,
    crash: (error) => emitter.emit("unexpected-error", error),
    dispose: vi.fn(() => emitter.emit("flow-disposed")),
    getSnapshot: () => snapshot,
    off(event, listener) {
      emitter.off(String(event), plain(listener));
      return flow;
    },
    on(event, listener) {
      emitter.on(String(event), plain(listener));
      return flow;
    },
    push(next, change) {
      snapshot = next;
      emitter.emit("change", next, change);
    },
    send(command) {
      sent.push(command);
      if (command.type === "abandon") {
        const previous = snapshot.status;
        flow.push(createSnapshot({ flowId, status: "abandoned" }), {
          from: previous,
          kind: "flow",
          to: "abandoned",
        });
      }
      return true;
    },
    sent,
  };
  return flow;
}

created.factory = createFakeFlow;

const meta = {
  label: { text: "Cancel 1 VUSD", title: "Swap · Cancel" },
  peggedToken: {},
  redeemableAmount: 1n,
  type: "gateway.cancel-redeem-request",
} as unknown as FlowMeta;

const start = (open?: boolean) =>
  store.startFlow({
    input: {} as never,
    meta,
    open,
    publicClient: {} as Client,
    type: "gateway.cancel-redeem-request",
    walletClient: { chain: { id: 1 } } as WalletClient,
  }).flowId;

const startReplacing = (replaces: (entry: FlowEntry) => boolean) =>
  store.startFlow({
    input: {} as never,
    meta,
    publicClient: {} as Client,
    replaces,
    type: "gateway.cancel-redeem-request",
    walletClient: {
      account: { address: account },
      chain: { id: 1 },
    } as unknown as WalletClient,
  }).flowId;

const lastFlow = () => created.flows.at(-1)!;

const pause = function (flow: FakeFlow, state: TxStepState) {
  const { flowId } = flow.getSnapshot();
  flow.push(createSnapshot({ flowId, state, status: "paused" }), {
    from: "running",
    kind: "flow",
    to: "paused",
  });
};

const succeed = function (flow: FakeFlow) {
  const { flowId } = flow.getSnapshot();
  flow.push(createSnapshot({ flowId, status: "succeeded" }), {
    from: "running",
    kind: "flow",
    to: "succeeded",
  });
};

const sign = function (flow: FakeFlow) {
  const { flowId } = flow.getSnapshot();
  flow.push(createSnapshot({ flowId, state: { status: "signing" } }), {
    from: "preparing",
    key: "cancel#0",
    kind: "step",
    stepId: "cancel",
    to: "signing",
  });
};

const pendingState: TxStepState = {
  hash: `0x${"a".repeat(64)}`,
  history: [],
  since: 1,
  status: "pending",
};

const reload = async function () {
  vi.resetModules();
  store = await import("../../src/stores/flowStore");
};

const clientsOf = (address: `0x${string}`, chainId = 1) => ({
  publicClient: {} as Client,
  walletClient: {
    account: { address },
    chain: { id: chainId },
  } as WalletClient,
});

const walletsOf = function (address: `0x${string}`, chainId = 1) {
  const { walletClient } = clientsOf(address, chainId);
  return { [chainId]: walletClient };
};

beforeEach(async function () {
  vi.resetModules();
  created.flows.length = 0;
  created.storage.clear();
  ({ listenToFlow } = await import("../../src/flows/effects"));
  store = await import("../../src/stores/flowStore");
});

describe("flowStore", function () {
  it("adds an entry and opens it on start", function () {
    const flowId = start();
    const { entries, openFlowId } = store.getFlowState();
    expect(entries.map((entry) => entry.flowId)).toEqual([flowId]);
    expect(entries[0]!.meta).toBe(meta);
    expect(openFlowId).toBe(flowId);
  });

  it("does not open the drawer when open is false", function () {
    const flowId = start(false);
    expect(store.getFlowState().openFlowId).toBeUndefined();
    expect(store.getFlowState().entries[0]!.flowId).toBe(flowId);
  });

  it("adds the flow listeners one time to a started flow", function () {
    start();
    expect(listenToFlow).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ entry: store.getFlowState().entries[0] }),
    );
  });

  it("keeps a running flow when its drawer closes", function () {
    const flowId = start();
    store.closeFlow(lastFlow().getSnapshot().flowId);
    expect(store.getFlowState().openFlowId).toBeUndefined();
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      flowId,
    ]);
    expect(lastFlow().sent).toEqual([]);
  });

  it("abandons and removes a paused flow with no sent transaction when its drawer closes", async function () {
    start();
    pause(lastFlow(), { error: new Error("no"), status: "rejected" });
    store.closeFlow(lastFlow().getSnapshot().flowId);
    expect(lastFlow().sent).toEqual([{ type: "abandon" }]);
    expect(store.getFlowState().entries).toEqual([]);
  });

  it("keeps a paused flow with on-chain progress when its drawer closes", function () {
    const flowId = start();
    pause(lastFlow(), {
      error: new Error("lost"),
      hash: pendingState.hash,
      status: "lost",
    });
    store.closeFlow(flowId);
    expect(lastFlow().sent).toEqual([]);
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      flowId,
    ]);
  });

  it("abandons a paused flow whose only transaction reverted when its drawer closes", function () {
    const flowId = start();
    pause(lastFlow(), {
      hash: pendingState.hash,
      receipt: {} as never,
      status: "reverted",
    });
    store.closeFlow(flowId);
    expect(lastFlow().sent).toEqual([{ type: "abandon" }]);
    expect(store.getFlowState().entries).toEqual([]);
  });

  it("ignores a close for a flow that is not open", function () {
    const first = start(false);
    pause(lastFlow(), { error: new Error("no"), status: "rejected" });
    store.closeFlow(first);
    expect(lastFlow().sent).toEqual([]);
    expect(store.getFlowState().entries).toHaveLength(1);
  });

  it("dismisses a flow that waits for the wallet, with no error toast", async function () {
    const flowId = start(false);
    const flow = lastFlow();
    flow.push(createSnapshot({ flowId, state: { status: "signing" } }), {
      from: "preparing",
      key: "cancel#0",
      kind: "step",
      stepId: "cancel",
      to: "signing",
    });
    store.dismissFlow(flowId);
    expect(flow.dispose).toHaveBeenCalledOnce();
    expect(store.getFlowState().entries).toEqual([]);
  });

  it("dismisses a pending flow at once, before its transaction is slow", function () {
    const flowId = start(false);
    const flow = lastFlow();
    flow.push(
      createSnapshot({ flowId, state: { ...pendingState, since: Date.now() } }),
      {
        from: "signing",
        key: "cancel#0",
        kind: "step",
        stepId: "cancel",
        to: "pending",
      },
    );
    store.dismissFlow(flowId);
    expect(flow.dispose).toHaveBeenCalledOnce();
    expect(store.getFlowState().entries).toEqual([]);
  });

  it("removes a flow whose definition failed and shows an error toast", async function () {
    const flowId = start();
    lastFlow().crash(new Error("next bug"));
    await vi.waitFor(() => expect(store.getFlowState().entries).toEqual([]));
    expect(store.getFlowState().openFlowId).toBeUndefined();
    expect(store.getFlowState().toasts).toMatchObject([{ variant: "error" }]);
    expect(flowId).toBeTypeOf("string");
  });

  it("applies the close rules to the open flow when another flow opens", function () {
    start();
    const first = lastFlow();
    pause(first, { error: new Error("no"), status: "rejected" });
    const second = start();
    expect(first.sent).toEqual([{ type: "abandon" }]);
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      second,
    ]);
    expect(store.getFlowState().openFlowId).toBe(second);
  });

  it("removes a succeeded flow when another flow takes the open position", async function () {
    const first = start();
    succeed(lastFlow());
    const second = start(false);
    store.openFlow(second);
    expect(
      store.getFlowState().entries.map((entry) => entry.flowId),
    ).not.toContain(first);
  });

  it("abandons a paused flow on dismiss", function () {
    start(false);
    pause(lastFlow(), {
      hash: pendingState.hash,
      receipt: {} as never,
      status: "reverted",
    });
    store.dismissFlow(lastFlow().getSnapshot().flowId);
    expect(lastFlow().sent).toEqual([{ type: "abandon" }]);
    expect(store.getFlowState().entries).toEqual([]);
  });

  it("dismisses a running flow that has not sent a transaction", function () {
    start(false);
    store.dismissFlow(lastFlow().getSnapshot().flowId);
    expect(lastFlow().sent).toEqual([{ type: "abandon" }]);
    expect(store.getFlowState().entries).toEqual([]);
  });

  it("removes a flow that succeeds while its drawer is closed", function () {
    start();
    store.closeFlow(lastFlow().getSnapshot().flowId);
    succeed(lastFlow());
    expect(store.getFlowState().entries).toEqual([]);
    expect(lastFlow().dispose).toHaveBeenCalledOnce();
  });

  it("keeps a flow that succeeds while its drawer is open until the user closes it", function () {
    const flowId = start();
    succeed(lastFlow());
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      flowId,
    ]);
    store.closeFlow(flowId);
    expect(store.getFlowState().entries).toEqual([]);
  });

  it("opens the drawer of a closed flow when the wallet asks to sign", function () {
    const flowId = start();
    store.closeFlow(flowId);
    sign(lastFlow());
    expect(store.getFlowState().openFlowId).toBe(flowId);
  });

  it("keeps the open drawer when another flow asks to sign", function () {
    start(false);
    const background = lastFlow();
    const open = start();
    sign(background);
    expect(store.getFlowState().openFlowId).toBe(open);
    expect(background.sent).toEqual([]);
  });

  it("abandons a paused flow that the new flow replaces", function () {
    start(false);
    const paused = lastFlow();
    pause(paused, { error: new Error("no"), status: "rejected" });
    const flowId = startReplacing(() => true);
    expect(paused.sent).toEqual([{ type: "abandon" }]);
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      flowId,
    ]);
  });

  it("keeps a paused flow with on-chain progress that the new flow replaces", function () {
    const first = start(false);
    const paused = lastFlow();
    pause(paused, {
      error: new Error("lost"),
      hash: pendingState.hash,
      status: "lost",
    });
    const flowId = startReplacing(() => true);
    expect(paused.sent).toEqual([]);
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      first,
      flowId,
    ]);
  });

  it("keeps a running flow that the new flow replaces", function () {
    const running = start(false);
    const flowId = startReplacing(() => true);
    expect(created.flows[0]!.sent).toEqual([]);
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      running,
      flowId,
    ]);
  });

  it("keeps a paused flow that the new flow does not replace", function () {
    const first = start(false);
    const paused = lastFlow();
    pause(paused, { error: new Error("no"), status: "rejected" });
    const flowId = startReplacing(() => false);
    expect(paused.sent).toEqual([]);
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      first,
      flowId,
    ]);
  });

  it("sends retry to the flow", function () {
    const flowId = start();
    expect(store.sendFlowCommand(flowId, { type: "retry" })).toBe(true);
    expect(lastFlow().sent).toEqual([{ type: "retry" }]);
    expect(store.sendFlowCommand("unknown", { type: "retry" })).toBe(false);
  });

  it("selects the active flows of the account, oldest first", function () {
    start(false);
    const first = lastFlow();
    start(false);
    const second = lastFlow();
    start(false);
    const other = lastFlow();
    other.push(
      createSnapshot({
        flowId: other.getSnapshot().flowId,
        owner: otherAccount,
      }),
      {
        from: "idle",
        key: "cancel#0",
        kind: "step",
        stepId: "cancel",
        to: "preparing",
      },
    );
    pause(second, pendingState);
    const { entries } = store.getFlowState();

    expect(
      selectActiveFlows({ account, entries }).map((entry) => entry.flow),
    ).toEqual([first, second]);
    expect(
      selectActiveFlows({ account: otherAccount, entries }).map(
        (entry) => entry.flow,
      ),
    ).toEqual([other]);
    expect(selectActiveFlows({ account: undefined, entries })).toEqual([]);
  });

  it("adds and dismisses flow toasts", function () {
    store.showFlowToast({ description: "Done", title: "Redeem cancelled" });
    const [toast] = store.getFlowState().toasts;
    expect(toast).toMatchObject({
      description: "Done",
      title: "Redeem cancelled",
    });
    store.dismissToast(toast!.id);
    expect(store.getFlowState().toasts).toEqual([]);
  });
});

const formOf = (address: `0x${string}`) =>
  ({
    peggedToken: { gatewayAddress: address },
    redeemableAmount: 1n,
    type: "gateway.cancel-redeem-request",
  }) as FlowForm;

describe("flowStore with a form", function () {
  it("keeps the form open when the flow of the form starts", function () {
    const form = formOf(gatewayAddress);
    store.openForm({ account, form });
    expect(store.getFlowState().openFlowId).toBeUndefined();
    const flowId = start();
    expect(store.getFlowState()).toMatchObject({ form, openFlowId: flowId });
  });

  it("opens the form with the running flow of its gateway", function () {
    const flowId = start(false);
    store.openForm({ account, form: formOf(otherGatewayAddress) });
    expect(store.getFlowState().openFlowId).toBeUndefined();
    store.closeOpenFlow();
    store.openForm({ account, form: formOf(gatewayAddress) });
    expect(store.getFlowState().openFlowId).toBe(flowId);
  });

  it("closes the form and applies the close rules to its flow", function () {
    store.openForm({ account, form: formOf(gatewayAddress) });
    start();
    pause(lastFlow(), { error: new Error("no"), status: "rejected" });
    store.closeOpenFlow();
    expect(lastFlow().sent).toEqual([{ type: "abandon" }]);
    expect(store.getFlowState()).toMatchObject({
      entries: [],
      form: undefined,
      openFlowId: undefined,
    });
  });

  it("closes the form when another flow opens", function () {
    const flowId = start(false);
    store.openForm({ account, form: formOf(otherGatewayAddress) });
    store.openFlow(flowId);
    expect(store.getFlowState()).toMatchObject({
      form: undefined,
      openFlowId: flowId,
    });
  });
});

describe("flowStore in a second tab", function () {
  it("does not resume a flow that the first tab runs", async function () {
    const flowId = start(false);
    const firstTab = store;
    await vi.waitFor(async function () {
      const { held = [] } = await globalThis.navigator.locks.query();
      expect(held.map((lock) => lock.name)).toContain(
        `vetro:tx-flows:${flowId}`,
      );
    });
    await reload();
    await store.restoreFlows(walletsOf(account));
    expect(store.getFlowState().entries).toEqual([]);
    expect(firstTab.getFlowState().entries).toHaveLength(1);
  });
});

describe("flowStore after a reload", function () {
  // A reload ends the page, and with it the locks of its flows. In the test,
  // the store of the first page stays in memory, so it runs with no locks.
  beforeEach(function () {
    vi.stubGlobal("navigator", {});
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it("adds the flow listeners to a resumed flow", async function () {
    start(false);
    pause(lastFlow(), { error: new Error("no"), status: "rejected" });
    await reload();
    vi.mocked(listenToFlow).mockClear();

    await store.restoreFlows(walletsOf(account));
    expect(listenToFlow).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ entry: store.getFlowState().entries[0] }),
    );
  });

  it("resumes a saved flow when the wallet is on another chain", async function () {
    const flowId = start(false);
    await reload();
    await store.restoreFlows(walletsOf(account, 43111));
    expect(store.getFlowState().entries.map((entry) => entry.flowId)).toEqual([
      flowId,
    ]);
  });

  it("does not save a flow that was removed", async function () {
    start(false);
    succeed(lastFlow());
    expect(store.getFlowState().entries).toEqual([]);
    await reload();
    await store.restoreFlows(walletsOf(account));
    expect(store.getFlowState().entries).toEqual([]);
  });
});
