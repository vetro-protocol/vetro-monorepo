import { EventEmitter } from "events";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { trackSteps } from "../../src/flows/effects/activity";
import type { FlowEntry, TrackedStep } from "../../src/flows/meta";
import { addActivity, updateActivity } from "../../src/stores/activityStore";

vi.mock("../../src/stores/activityStore", () => ({
  addActivity: vi.fn(),
  updateActivity: vi.fn(),
}));
vi.mock("../../src/utils/date", () => ({ unixNowTimestamp: () => 1234 }));

const account = "0x00000000000000000000000000000000000000aa";
const hashA = `0x${"a".repeat(64)}` as const;
const hashB = `0x${"b".repeat(64)}` as const;
const activity = { page: "swap" as const, text: "Swap 1 USDC", title: "Swap" };

const track = function (
  tracked: TrackedStep[],
  path: { state: object; stepId: string }[] = [],
) {
  const emitter = new EventEmitter();
  const flow = {
    getSnapshot: () => ({ account, path }),
    on(event: string, listener: (...args: unknown[]) => void) {
      emitter.on(event, listener);
      return flow;
    },
  };
  const showToast = vi.fn();
  trackSteps({
    entry: { flow, meta: { tracked } } as unknown as FlowEntry,
    showToast,
  });
  return {
    emit: (event: string, ...args: unknown[]) => emitter.emit(event, ...args),
    showToast,
  };
};

const trackDeposit = () => track([{ activity, stepId: "deposit" }]);

beforeEach(function () {
  vi.clearAllMocks();
});

describe("trackSteps: activity", function () {
  it("adds a pending activity at the signature and completes it on success", function () {
    const { emit } = trackDeposit();
    emit("user-signed-approve", hashB);
    expect(addActivity).not.toHaveBeenCalled();
    emit("user-signed-deposit", hashA);
    expect(addActivity).toHaveBeenCalledExactlyOnceWith(account, {
      date: 1234,
      page: "swap",
      status: "pending",
      text: "Swap 1 USDC",
      title: "Swap",
      txHash: hashA,
    });
    emit("deposit-transaction-succeeded", {});
    expect(updateActivity).toHaveBeenCalledExactlyOnceWith({
      address: account,
      txHash: hashA,
      updates: { status: "completed" },
    });
  });

  it("moves the activity to the new hash on a speed up and completes the new hash", function () {
    const { emit } = trackDeposit();
    emit("user-signed-deposit", hashA);
    emit("deposit-transaction-repriced", hashB, hashA);
    emit("deposit-transaction-succeeded", {});
    expect(vi.mocked(updateActivity).mock.calls).toEqual([
      [{ address: account, txHash: hashA, updates: { txHash: hashB } }],
      [{ address: account, txHash: hashB, updates: { status: "completed" } }],
    ]);
  });

  it.each([
    "deposit-transaction-reverted",
    "deposit-transaction-cancelled",
    "deposit-transaction-replaced",
    "deposit-transaction-lost",
  ])("marks the activity failed on %s", function (event) {
    const { emit } = trackDeposit();
    emit("user-signed-deposit", hashA);
    emit(event, {});
    expect(updateActivity).toHaveBeenCalledExactlyOnceWith({
      address: account,
      txHash: hashA,
      updates: { status: "failed" },
    });
  });

  it.each([
    ["deposit-transaction-succeeded", "completed"],
    ["deposit-transaction-replaced", "failed"],
  ])(
    "updates the activity of a transaction that was pending before a reload on %s",
    function (event, status) {
      const { emit } = track(
        [{ activity, stepId: "deposit" }],
        [
          { state: { hash: hashB, status: "succeeded" }, stepId: "approve" },
          { state: { hash: hashA, status: "pending" }, stepId: "deposit" },
        ],
      );
      emit(event, {});
      expect(addActivity).not.toHaveBeenCalled();
      expect(updateActivity).toHaveBeenCalledExactlyOnceWith({
        address: account,
        txHash: hashA,
        updates: { status },
      });
    },
  );

  it("adds a new activity for the signature of a retry", function () {
    const { emit } = trackDeposit();
    emit("user-signed-deposit", hashA);
    emit("deposit-transaction-reverted", {});
    emit("user-signed-deposit", hashB);
    emit("deposit-transaction-succeeded", {});
    expect(
      vi.mocked(addActivity).mock.calls.map(([, added]) => added.txHash),
    ).toEqual([hashA, hashB]);
    expect(vi.mocked(updateActivity).mock.calls.at(-1)).toEqual([
      { address: account, txHash: hashB, updates: { status: "completed" } },
    ]);
  });
});

describe("trackSteps: toast", function () {
  it("shows the toast only when the transaction of its step succeeds", function () {
    const toast = { description: "d", title: "t" };
    const { emit, showToast } = track([
      { activity, stepId: "approve" },
      { activity, stepId: "deposit", toast },
    ]);
    emit("approve-transaction-succeeded", {});
    expect(showToast).not.toHaveBeenCalled();
    emit("deposit-transaction-succeeded", {});
    expect(showToast).toHaveBeenCalledExactlyOnceWith(toast);
  });

  it("tracks each step of the meta with its own activity", function () {
    const stake = { page: "earn" as const, text: "Stake", title: "Earn" };
    const { emit } = track([
      { activity, stepId: "deposit" },
      { activity: stake, stepId: "stake" },
    ]);
    emit("user-signed-deposit", hashA);
    emit("user-signed-stake", hashB);
    expect(
      vi
        .mocked(addActivity)
        .mock.calls.map(([, added]) => [added.page, added.txHash]),
    ).toEqual([
      ["swap", hashA],
      ["earn", hashB],
    ]);
  });
});
