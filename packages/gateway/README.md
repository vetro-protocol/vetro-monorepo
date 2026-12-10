# @vetro-protocol/gateway

Vetro Protocol gateway actions for viem clients. Mints pegged tokens (VUSD, vetBTC) from whitelisted underlying assets and handles redemptions back out.

## Installation

```sh
pnpm add @vetro-protocol/gateway @vetro-protocol/treasury viem viem-erc20
```

## Overview

- `gateways` lists the VUSD and vetBTC gateways; `gatewayAddresses` contains their addresses.
- `deposit` mints a pegged token. `requestRedeem`, `redeem`, and `cancelRedeemRequest` manage the Redeem Queue or instant redeem flow.
- Read actions provide previews, fees, redeem requests, treasury and pegged-token addresses, and withdrawal-delay configuration.

## Usage

```ts
import { gateways } from "@vetro-protocol/gateway";
import { deposit, previewDeposit } from "@vetro-protocol/gateway/actions";
import { createPublicClient, createWalletClient, custom, http } from "viem";
import { hemi } from "viem/chains";

const publicClient = createPublicClient({ chain: hemi, transport: http() });
const walletClient = createWalletClient({
  chain: hemi,
  transport: custom(window.ethereum),
});

const vusdGateway = gateways[0]; // VUSD gateway

// 1. Quote how much VUSD a USDT deposit would mint.
const expectedOut = await previewDeposit(publicClient, {
  address: vusdGateway.address,
  amountIn: 1_000_000n, // 1 USDT (6 decimals)
  tokenIn: "0x...", // USDT address
});

// 2. Deposit (approval handled automatically).
const { emitter, promise } = deposit(walletClient, {
  amountIn: 1_000_000n,
  gatewayAddress: vusdGateway.address,
  minPeggedTokenOut: expectedOut,
  receiver: "0x...",
  tokenIn: "0x...",
});

emitter.on("user-signed-deposit", (hash) => console.log("tx hash:", hash));
emitter.on("deposit-transaction-succeeded", (receipt) =>
  console.log("minted:", receipt),
);

await promise;
```

## API

- Public actions: `getGateway`, `getMaxDeposit`, `getMaxMint`, `getMaxWithdraw`, `getMintFee`, `getPeggedToken`, `getRedeemFee`, `getRedeemRequest`, `getTreasury`, `getWithdrawalDelay`, `getWithdrawalDelayEnabled`, `isInstantRedeemWhitelisted`, `previewDeposit`, `previewRedeem`, and `previewWithdraw`.
- Wallet actions: `cancelRedeemRequest`, `deposit`, `redeem`, and `requestRedeem`. Each returns `{ emitter, promise }`.
- Calldata encoders: `encodeCancelRedeemRequest`, `encodeDeposit`, `encodeRedeem`, and `encodeRequestRedeem`.
- Constants: `gateways`, `gatewayAddresses`, and `gatewayAbi`.
- Types: `Gateway`, `CancelRedeemRequestEvents`, `DepositEvents`, `RedeemEvents`, and `RequestRedeemEvents`.
