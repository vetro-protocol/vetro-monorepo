# @vetro-protocol/hemi-earn

Vetro Protocol Hemi Earn actions for viem clients. Hemi Earn lets a user on Hemi stake in a Vetro staking vault on Ethereum. The Router on Hemi takes the request, and the Agent on Ethereum fulfills it. LayerZero carries the messages and the tokens between the two chains.

## Installation

```sh
pnpm add @vetro-protocol/hemi-earn viem
```

## Overview

- The Router is on Hemi, at `hemiEarnRouterAddress`. Router actions use this address by default. Each one accepts an optional `address` to use a different Router.
- The Agent is on Ethereum, at `hemiEarnAgentAddress`. Agent actions do not use it by default: pass it, or the address that `getAgentAddress` reads from the Router, as `address`.
- A deposit or a redeem is a request. `requestDeposit` and `requestRedeem` quote the LayerZero fee, approve the token if necessary, and send the request with the fee as `msg.value`. If the native balance is less than the fee, they stop before the approval. If an approval occurs, they quote the fee again and check the native balance again before they send the request. `requestDeposit` and `requestRedeem` set `automatic` to `true`. Thus when the Agent fulfills or cancels the request, the Router sends the tokens to the receiver. If that transfer fails, the Router emits `AutoFinalizationFailed`. Then the user calls `claimDeposit` or `claimRedeem` for a fulfilled request, or `recoverDeposit` or `recoverRedeem` for a cancelled one. A request encoded with `automatic: false` always needs these calls.
- `cancelRequest`, `retryRequest` and `claimUnstake` make the Agent send tokens back to Hemi. The Agent adds the `msg.value` of the call to the fee that it stored with the request, so these actions take no fee param. Each one reads the stored request, quotes the fee of the send right before it, and sends only the shortfall: the quote minus the stored fee, or nothing if the stored fee covers it. If the native balance is less than the shortfall, the action stops before it sends. It fails validation when it finds no request.
- `hemiEarnVaults` and `hemiEarnLinks` hold the off-chain data that Hemi Earn frontends show for Vetro vaults.

## Usage

```ts
import { requestDeposit } from "@vetro-protocol/hemi-earn/actions";
import { createWalletClient, custom } from "viem";
import { hemi } from "viem/chains";

const walletClient = createWalletClient({
  account: "0x...",
  chain: hemi,
  transport: custom(window.ethereum),
});

const { emitter, promise } = requestDeposit(walletClient, {
  amount: 1_000_000_000_000_000_000n,
  asset: "0x...", // pegged token on Hemi
  callbackFee: 0n,
  operator: "0x...",
  receiver: "0x...",
  sharesOutMin: 0n,
});

emitter.on("user-signed-deposit", (hash) => console.log("tx hash:", hash));
emitter.on("deposit-transaction-succeeded", (receipt) =>
  console.log("requested:", receipt),
);

await promise;
```

## API

- Public actions: `getAgentAddress`, `getAssetData`, `getFailedRequest`, `getRemoteMaxDeposit`, `getRequest`, `getUnstakeRequest`, `quoteDeposit`, `quoteDepositFulfillment`, `quoteRedeem`, `quoteRedeemFulfillment`, and `resolveIsInstant`.
- Wallet actions: `cancelRedeem`, `cancelRequest`, `claimDeposit`, `claimRedeem`, `claimUnstake`, `recoverDeposit`, `recoverRedeem`, `requestDeposit`, `requestRedeem`, and `retryRequest`. Each returns `{ emitter, promise }`.
- Calldata encoders: `encodeClaimDeposit`, `encodeClaimRedeem`, `encodeRecoverDeposit`, `encodeRecoverRedeem`, `encodeRequestDeposit`, and `encodeRequestRedeem`.
- Constants and metadata: `hemiEarnAgentAddress`, `hemiEarnRouterAddress`, `hemiEarnVaults`, `hemiEarnLinks`, `hemiEarnRouterAbi`, and `hemiEarnAgentAbi`.
- Restrictions: `restrictedCountries` and `sanctionedCountries`, exported from `/restrictions`.
- Types: `HemiEarnVault`, `RequestKind`, `RequestStatus`, and the package event types.
