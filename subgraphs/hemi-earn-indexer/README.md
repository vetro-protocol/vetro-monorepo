# hemi-earn-indexer

A multichain [Envio HyperIndex](https://docs.envio.dev) indexer for the Hemi Earn cross-chain request flow.

## What it indexes

A deposit or a redeem is a request that uses contracts on two chains:

| Chain          | Contract     | Role                                                                          |
| -------------- | ------------ | ----------------------------------------------------------------------------- |
| Hemi (`43111`) | `Router`     | Creates the `requestId`, emits `*Requested`, tracks the lifecycle.            |
| Hemi (`43111`) | `ShareToken` | Share OFTs. Their `Transfer` events feed the fair-market-value (FMV) pricing. |
| Ethereum (`1`) | `Agent`      | Stakes and unstakes, emits `*Processed` with the amounts.                     |

All events have the same `requestId`, which is the `Request` entity id.

The `Request` entity (see `schema.graphql`) has:

- The parties and the asset: `initiator`, `receiver`, `asset`, `kind`.
- The amounts: `amountIn`, `amountOut`, `sharesMinted`, and `stakedAmount`. `stakedAmount` is the pegged amount that a deposit staked, and it is the cost basis of the earned value. `sharesMinted` is the amount of shares that the Agent minted for a deposit. The share OFT trims it to a multiple of its shared decimals before the receiver gets it, and `amountOut` takes the trimmed amount. The ratio `amountOut ÷ sharesMinted` scales `stakedAmount` down to the value that the receiver got.
- The lifecycle `status`, and the timestamp and transaction hash of each step.

### Fair-market-value data

Two more entities support the FMV cost basis of share tokens that a wallet gets without a deposit:

- **`ShareTransfer`**: wallet-to-wallet share OFT transfers on Hemi.
- **`RateSnapshot`**: the share-to-asset rate (`rateNumerator`/`rateDenominator`) of each processed deposit and redeem, with its `blockNumber` and `logIndex` to order rates that share a timestamp. It gives an approximate vault `convertToAssets` value at a past timestamp, without a read on the other chain.

### `initiator`

The indexer reads `initiator` from the `caller` param of the Router `*Requested` events. It is the wallet that made the request, including for Safe and ERC-4337 accounts.

### Addresses

The indexer stores all addresses in lowercase.

## Commands

Run these commands from this folder (`subgraphs/hemi-earn-indexer`):

```sh
pnpm dev       # run the indexer locally (codegen → Docker → migrate → index)
pnpm dev -r    # clear the local database and index again from the start block
pnpm stop      # stop the local containers and delete the local database
pnpm codegen   # make the types from config.yaml and schema.graphql (no Docker)
pnpm test      # run the handler tests
```
