# Transaction flows

A flow runs a sequence of transactions with `@vetro-protocol/tx-flow`. Read the package README for the step API (`before`, `skip`, `send`, `next`, gates).

This guide assumes that the package write actions exist. Each one returns the hash, and a `check*` action reads the on-chain flags.

## Files to add or change

`gateway.deposit` (approve → mint → optional stake) is the reference.

| #   | File                                                        | What                                                                                                                      |
| --- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | `src/flows/<name>.ts`                                       | The definition: `defineFlow` with the steps and a unique `type`. Approve steps use `approveStep.ts`.                      |
| 2   | `src/flows/meta.ts`                                         | The meta type (UI data for the drawer), the `Entry` type, the unions.                                                     |
| 3   | `src/flows/definitions.ts`                                  | Add the definition to `definitions`. `withGeoRestriction` wraps each one.                                                 |
| 4   | `src/flows/effects/<name>.ts`, `src/flows/effects/index.ts` | Cache updates and query invalidations. Add the listeners to `listenersByType`.                                            |
| 5   | A drawer or modal, `src/components/flows/flowHost.tsx`      | The UI of the running flow. Add an `isEntryOf` branch in `HostedFlow`. Its status function goes in `src/flows/status.ts`. |
| 6   | The form                                                    | Start the flow with `useStartFlow(type)`.                                                                                 |
| 7   | Tests                                                       | `test/flows/quotes.test.ts` for the `before` hooks, `e2e/flows.spec.ts` for close, reopen, reload and Retry.              |

## 1. Definition (`src/flows/gatewayDeposit.ts`)

```ts
type Ctx = StepContext<GatewayDepositInput>; // a typed `before` gives its data type to `send`

export const gatewayDepositFlow = defineFlow({
  initial: "approve",
  steps: {
    approve: {
      ...approveTokenIn,
      before: checkAndReadAllowance, // (ctx: Ctx) => checkDeposit, then the allowance
      next: "deposit",
    },
    deposit: {
      before: quoteDeposit, // (ctx: Ctx) => checkDeposit, then { minPeggedTokenOut, preview }
      kind: "tx",
      next: ({ input }) => (input.stake ? "stake-approve" : "done"),
      send: ({ input, walletClient }, { minPeggedTokenOut }) =>
        deposit(walletClient, {
          address: input.address,
          amountIn: input.amountIn,
          minPeggedTokenOut,
          receiver: input.receiver,
          tokenIn: input.tokenIn,
        }),
    },
    // "stake-approve", "stake"
  },
  type: "gateway.deposit",
  validate,
});
```

A step with a min-out quotes again on a resend (`resendCount > 0`). Its `before` returns the new `preview` next to the min-out, and `undefined` on the first attempt, which uses the quote of the form. The drawer shows the received amount once the step succeeded (`getReceivedOutput` in `src/flows/status.ts`), else `snapshot.results.<step>.preview`, else the amount in the meta. So the drawer always shows the quote that the transaction used.

## 2. Meta (`src/flows/meta.ts`)

```ts
type DepositMeta = {
  fromToken: TokenWithGateway;
  tracked: TrackedSteps;
  type: "gateway.deposit";
  // ...
};
export type DepositEntry = Entry<typeof gatewayDepositFlow, DepositMeta>;
// Add DepositMeta to FlowMeta and DepositEntry to FlowEntry.
```

`tracked` lists the steps that go to the activity list, with an optional toast. Their texts need translation keys. The first item is also the row of the flow in the wallet drawer.

## 4. Effects (`src/flows/effects/deposit.ts`)

The store adds the listeners to each flow that it starts or resumes after a reload. The event names come from the step ids.

```ts
export const depositListeners = function ({
  emitter,
  ...params
}: FlowListenerParams<DepositEntry>) {
  // setQueryData after the mint transaction
  emitter.on("deposit-transaction-succeeded", (receipt) =>
    applyMint({ ...params, receipt }),
  );
  // invalidateQueries when the flow succeeds, pauses or is abandoned
  onFlowSettled(emitter, () => invalidateMint(params));
};
```

## 6. Start (`src/components/swapForm/deposit.tsx`)

```ts
const { mutate: runFlow } = useStartFlow("gateway.deposit");

runFlow({
  input, // the input of the definition
  meta: { /* DepositMeta */ type: "gateway.deposit" },
  onEvents: (emitter) => emitter.on("deposit-transaction-succeeded", onReset),
  publicClient,
  replaces: isSwapEntry, // abandons a paused swap flow of the account that has no on-chain progress
  walletClient,
});
```

The mutation resolves when the flow succeeds or reaches a gate. It rejects when the flow pauses, is abandoned or is removed. The store opens the drawer, and the drawer retries with `useFlowCommand()`.

A Swap flow also goes in `isSwapEntry` (`src/components/swapForm/useSwapInProgress.ts`). A running Swap flow blocks the Swap form.

## A flow that a form opens first

The claim and the cancel of the redeem queue open their UI before the flow exists. Such a flow also changes:

- `FlowForm` in `src/flows/meta.ts`.
- `OpenForm` in `src/components/flows/flowHost.tsx`.
- `openForm` (`src/stores/flowStore.ts`), called from the row that opens it.
- `findFormFlow` in `src/flows/rules.ts`, which binds the form to a running flow.
