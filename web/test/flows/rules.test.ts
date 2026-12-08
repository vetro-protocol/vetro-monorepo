import type { FlowSnapshot, TxStepState } from "@vetro-protocol/tx-flow";
import { describe, expect, it } from "vitest";

import type { FlowEntry, FlowForm, FlowMeta } from "../../src/flows/meta";
import {
  findFormFlow,
  flowUiReducer,
  getRelease,
  initialFlowUiState,
  selectActiveFlows,
} from "../../src/flows/rules";

const account = "0x0000000000000000000000000000000000000001";
const otherAccount = "0x0000000000000000000000000000000000000002";
const gateway = "0x0000000000000000000000000000000000000003";
const otherGateway = "0x0000000000000000000000000000000000000004";
const hash = `0x${"a".repeat(64)}` as const;

const pending: TxStepState = { hash, history: [], since: 1, status: "pending" };
const rejected: TxStepState = { error: new Error("no"), status: "rejected" };

const createSnapshot = function ({
  address = gateway,
  owner = account,
  state = { status: "idle" },
  status = "running",
}: {
  address?: `0x${string}`;
  owner?: `0x${string}`;
  state?: TxStepState;
  status?: FlowSnapshot["status"];
} = {}): FlowSnapshot {
  const base = {
    account: owner,
    chainId: 1,
    flowId: "f",
    input: { address },
    path: [{ key: "a#0" as const, kind: "tx" as const, state, stepId: "a" }],
    results: {},
    type: "t",
  };
  if (status === "succeeded") {
    return { ...base, status };
  }
  if (status === "paused") {
    return { ...base, current: "a#0", retry: "resend", status };
  }
  return { ...base, current: "a#0", status };
};

const createEntry = ({
  flowId,
  meta,
  snapshot,
}: {
  flowId: string;
  meta: Partial<FlowMeta>;
  snapshot: FlowSnapshot;
}) =>
  ({
    flow: { getSnapshot: () => snapshot },
    flowId,
    meta,
  }) as unknown as FlowEntry;

const cancelForm = {
  peggedToken: { gatewayAddress: gateway },
  redeemableAmount: 1n,
  type: "gateway.cancel-redeem-request",
} as unknown as FlowForm;

describe("flowUiReducer", function () {
  it("opens a flow with its form, and closes both", function () {
    const opened = flowUiReducer(initialFlowUiState, {
      flowId: "a",
      form: cancelForm,
      type: "open",
    });
    expect(opened).toMatchObject({ form: cancelForm, openFlowId: "a" });
    expect(flowUiReducer(opened, { type: "close" })).toMatchObject({
      form: undefined,
      openFlowId: undefined,
    });
  });

  it("forgets the open flow when it is removed, and keeps its form", function () {
    const opened = flowUiReducer(initialFlowUiState, {
      flowId: "a",
      form: cancelForm,
      type: "open",
    });
    expect(flowUiReducer(opened, { flowId: "b", type: "flow-removed" })).toBe(
      opened,
    );
    expect(
      flowUiReducer(opened, { flowId: "a", type: "flow-removed" }),
    ).toMatchObject({ form: cancelForm, openFlowId: undefined });
  });

  it("gives each toast a new id, and dismisses one toast", function () {
    const shown = [{ title: "First" }, { title: "Second" }].reduce(
      (state, toast) => flowUiReducer(state, { toast, type: "toast-shown" }),
      initialFlowUiState,
    );
    expect(shown.toasts).toEqual([
      { id: 1, title: "First" },
      { id: 2, title: "Second" },
    ]);
    expect(
      flowUiReducer(shown, { id: 1, type: "toast-dismissed" }).toasts,
    ).toEqual([{ id: 2, title: "Second" }]);
  });
});

describe("getRelease", function () {
  it.each<[string, FlowSnapshot, ReturnType<typeof getRelease>]>([
    ["a succeeded flow", createSnapshot({ status: "succeeded" }), "remove"],
    ["an abandoned flow", createSnapshot({ status: "abandoned" }), "remove"],
    [
      "a paused flow with no sent transaction",
      createSnapshot({ state: rejected, status: "paused" }),
      "abandon",
    ],
    [
      "a paused flow with a pending transaction",
      createSnapshot({ state: pending, status: "paused" }),
      "keep",
    ],
    ["a running flow", createSnapshot(), "keep"],
  ])("returns the release of %s", function (_, snapshot, release) {
    expect(getRelease(snapshot)).toBe(release);
  });
});

describe("selectActiveFlows", function () {
  it("selects the running and paused flows of the account", function () {
    const running = createEntry({
      flowId: "a",
      meta: {},
      snapshot: createSnapshot(),
    });
    const paused = createEntry({
      flowId: "b",
      meta: {},
      snapshot: createSnapshot({ status: "paused" }),
    });
    const entries = [
      running,
      paused,
      createEntry({
        flowId: "c",
        meta: {},
        snapshot: createSnapshot({ status: "succeeded" }),
      }),
      createEntry({
        flowId: "d",
        meta: {},
        snapshot: createSnapshot({ owner: otherAccount }),
      }),
    ];
    expect(selectActiveFlows({ account, entries })).toEqual([running, paused]);
    expect(selectActiveFlows({ account: undefined, entries })).toEqual([]);
  });
});

describe("findFormFlow", function () {
  it("finds the running flow of the form type on the form gateway", function () {
    const entries = [
      createEntry({
        flowId: "paused",
        meta: { type: "gateway.cancel-redeem-request" },
        snapshot: createSnapshot({ status: "paused" }),
      }),
      createEntry({
        flowId: "other-gateway",
        meta: { type: "gateway.cancel-redeem-request" },
        snapshot: createSnapshot({ address: otherGateway }),
      }),
      createEntry({
        flowId: "bound",
        meta: { type: "gateway.cancel-redeem-request" },
        snapshot: createSnapshot(),
      }),
    ];
    expect(findFormFlow({ account, entries, form: cancelForm })).toBe("bound");
    expect(
      findFormFlow({ account: otherAccount, entries, form: cancelForm }),
    ).toBeUndefined();
  });

  it("finds a redeem flow only when it started from the queue", function () {
    const form = {
      amountLocked: 1n,
      peggedToken: { gatewayAddress: gateway },
      type: "gateway.redeem",
      whitelistedTokens: [],
    } as unknown as FlowForm;
    const fromForm = createEntry({
      flowId: "form",
      meta: { source: "form", type: "gateway.redeem" },
      snapshot: createSnapshot(),
    });
    const fromQueue = createEntry({
      flowId: "queue",
      meta: { source: "queue", type: "gateway.redeem" },
      snapshot: createSnapshot(),
    });
    expect(
      findFormFlow({ account, entries: [fromForm], form }),
    ).toBeUndefined();
    expect(
      findFormFlow({ account, entries: [fromForm, fromQueue], form }),
    ).toBe("queue");
  });
});
