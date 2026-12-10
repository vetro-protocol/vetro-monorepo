# @vetro-protocol/tx-flow

Run a flow of wallet transactions with viem. A flow is a set of steps: transactions, signatures, and gates where the flow waits for the app. The engine runs the steps one at a time, tracks each transaction to its receipt, and saves a JSON snapshot, so a reload can resume the flow.

[STATES.md](./STATES.md) shows the status of a flow and of each step, and the changes between them.

## Installation

> [!NOTE]
> The package is not published yet. It will be published after it is tested with more flows. These steps show the installation after that.

```sh
pnpm add @vetro-protocol/tx-flow viem
```

## Example: approve, then deposit

```ts
import {
  checkDeposit,
  deposit,
  type DepositParams,
  validateDeposit,
} from "@vetro-protocol/gateway/actions";
import {
  createFlowStore,
  defineFlow,
  type StepContext,
  waitForOutcome,
} from "@vetro-protocol/tx-flow";
import { allowance, approve } from "viem-erc20/actions";

type Input = DepositParams & { approveAmount: bigint };
type Ctx = StepContext<Input>;

const readAllowance = async ({
  account,
  chainId,
  input,
  publicClients,
}: Ctx) => ({
  allowance: await allowance(publicClients[chainId], {
    address: input.tokenIn,
    owner: account,
    spender: input.address,
  }),
});

export const depositFlow = defineFlow({
  initial: "approve",
  steps: {
    approve: {
      before: readAllowance,
      kind: "tx",
      next: "deposit",
      send: ({ input, walletClient }) =>
        approve(walletClient, {
          address: input.tokenIn,
          amount: input.approveAmount,
          spender: input.address,
        }),
      skip: ({ input }, { allowance }) => allowance >= input.amountIn,
    },
    deposit: {
      async before({ chainId, input, publicClients }: Ctx) {
        const reason = await checkDeposit(publicClients[chainId], input);
        if (reason) {
          throw new Error(reason);
        }
      },
      kind: "tx",
      send: ({ input, walletClient }) => deposit(walletClient, input),
    },
  },
  type: "gateway.deposit",
  validate: (input: Input) =>
    validateDeposit(input) ??
    (input.approveAmount < input.amountIn
      ? "Approve amount must be greater than or equal to amount"
      : undefined),
});

const flows = createFlowStore({
  definitions: [depositFlow],
  key: "app:tx-flows",
  storage: localStorage,
});

const { flow } = flows.start("gateway.deposit", {
  clients: {
    public: { [mainnet.id]: publicClient },
    wallet: { [mainnet.id]: walletClient },
  },
  input,
  meta: { label: "Deposit" },
});

flow.on("deposit-transaction-succeeded", (receipt) => showToast(receipt));

// One attempt: resolves on success, rejects when the flow pauses.
// After a pause, flow.send({ type: "retry" }) runs the failed step again.
await waitForOutcome(flow);

// After a reload, when the wallet connects:
await flows.restore({ public: publicClients, wallet: walletClients });
```

## Example: a queue with a gate

A gate stops the flow with the status `waiting`, and `waitForOutcome` resolves. The app sends `continue` when the chain is ready.

```ts
const redeemFlow = defineFlow({
  initial: "request",
  steps: {
    request: {
      kind: "tx",
      next: "cooldown",
      send: ({ input, walletClient }) => requestRedeem(walletClient, input),
    },
    cooldown: { kind: "gate", next: "redeem" },
    redeem: {
      before: checkCooldownEnded,
      kind: "tx",
      send: ({ input, walletClient }) => redeem(walletClient, input),
    },
  },
  type: "gateway.queued-redeem",
  validate,
});

// The user clicks "Redeem" after the cooldown:
flow.send({ type: "continue" });

// With no saved flow (for example, on another device), start at a later step:
flows.start("gateway.queued-redeem", { clients, from: "redeem", input, meta });
```

## Example: a flow on more than one chain

A tunnel withdrawal from Hemi to Ethereum starts on Hemi, then proves and claims on Ethereum. Each step has its `chainId`, and the engine switches the wallet to it. `sendInitiate`, `sendProve` and `sendFinalize` send the transaction and return its hash.

```ts
import { hemi, mainnet } from "viem/chains";

const withdrawFlow = defineFlow({
  initial: "initiate",
  steps: {
    initiate: {
      chainId: hemi.id,
      kind: "tx",
      next: "provable",
      send: ({ input, walletClient }) => sendInitiate(walletClient, input),
    },
    provable: {
      before: readWithdrawalStatus,
      kind: "gate",
      next: "prove",
      skip: (ctx, { status }) => status === "ready-to-prove",
    },
    prove: {
      async before(ctx: Ctx) {
        await checkProvable(ctx);
        return buildProof(ctx.publicClients[hemi.id], ctx.receipts.initiate!);
      },
      chainId: mainnet.id,
      kind: "tx",
      next: "challenge",
      send: ({ walletClient }, proof) => sendProve(walletClient, proof),
    },
    challenge: {
      before: readWithdrawalStatus,
      kind: "gate",
      next: "claim",
      skip: (ctx, { status }) => status === "ready-to-finalize",
    },
    claim: {
      before: checkChallengeEnded,
      chainId: mainnet.id,
      kind: "tx",
      send: ({ input, walletClient }) => sendFinalize(walletClient, input),
    },
  },
  type: "tunnel.withdraw",
  validate,
});

flows.start("tunnel.withdraw", {
  chainId: hemi.id,
  clients: {
    public: { [hemi.id]: hemiPublicClient, [mainnet.id]: mainnetPublicClient },
    wallet: { [hemi.id]: hemiWalletClient, [mainnet.id]: mainnetWalletClient },
  },
  input,
  meta,
});
```

The app sends `continue` when the chain is ready, for example on a "Prove" click. The next `before` checks the chain again, so an early `continue` pauses the flow with no transaction.

## API

- `createFlowStore` creates persistent flow stores.
- `defineFlow` defines a typed flow.
- `waitForOutcome` waits for success or a paused gate.
- `FlowDisposedError` identifies a disposed flow.

## Tests

`pnpm test`
