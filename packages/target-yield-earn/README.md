# @vetro-protocol/target-yield-earn

Vetro Protocol target-yield earning vault actions for viem clients. The vault is an epoch-based ERC-7540 async vault over a pegged token (`VUSDx` over `VUSD` being the first instance): each epoch is a fixed term carrying a target yield, not a guaranteed return.

## Installation

```sh
npm add @vetro-protocol/target-yield-earn viem
```

## Overview

- Deposits and redemptions are asynchronous following ERC-7540.
- The vault runs in epochs. Each epoch is a term with its own target APR, a max deposit cap, and an exit window at its end during which redeem requests are accepted. `getEpochId` returns the current epoch (`0n` when none has started yet).
- The APR is a target, not a promise. It's set per epoch before that epoch starts and applies only to that term — nothing commits the vault to it beyond the current epoch — and the owner can terminate the vault once an epoch ends, after which yield stops accruing for good.
- A request is either pending (`getPendingDepositRequest`) or claimable (`getClaimableDepositRequest`), never both. A new deposit request or a redeem request claims a claimable one first.
- Targets the whitelisted target-yield vaults, exported as `vusdxAddress` and the combined `targetYieldVaultAddresses` list (also from the `/addresses` subpath).
- `minEpochDurationSeconds`, `minExitWindowSeconds` and `maxExitWindowSeconds` mirror the vault's hardcoded values. They're exported as seconds.

## Usage

```ts
import {
  getCancelableDepositRequest,
  getCancelableRedeemRequest,
  getCanEntry,
  getClaimableDepositRequest,
  getClaimableRedeemRequest,
  getEntryGate,
  getEpoch,
  getEpochId,
  getMaxMint,
  getMaxRequestDeposit,
  getMaxRequestRedeem,
  getPendingDepositRequest,
  getPendingRedeemRequest,
} from "@vetro-protocol/target-yield-earn/actions";
import { createPublicClient, http } from "viem";
import { hemi } from "viem/chains";

const publicClient = createPublicClient({ chain: hemi, transport: http() });

const vaultAddress = "0x...";

// Current epoch, or 0n if the vault hasn't started one yet.
const epochId = await getEpochId(publicClient, { address: vaultAddress });

// Full epoch: rate, deposit cap and windows as absolute timestamps.
const epoch = await getEpoch(publicClient, { address: vaultAddress, epochId });

// The vault's entry gate. The zero address when the vault has no entry gate.
const entryGate = await getEntryGate(publicClient, { address: vaultAddress });

// Whether the entry gate lets this owner request a deposit into the vault.
const canEntry = await getCanEntry(publicClient, {
  address: entryGate,
  owner: "0x...",
  vault: vaultAddress,
});

// Max amount of assets this owner can still request for deposit.
const maxAssets = await getMaxRequestDeposit(publicClient, {
  address: vaultAddress,
  controller: "0x...",
  owner: "0x...",
});

// Max amount of shares this owner can still request for redemption.
const maxShares = await getMaxRequestRedeem(publicClient, {
  address: vaultAddress,
  controller: "0x...",
  owner: "0x...",
});

// Assets requested for deposit that the keeper hasn't fulfilled yet.
const pendingAssets = await getPendingDepositRequest(publicClient, {
  address: vaultAddress,
  controller: "0x...",
});

// Assets of a pending deposit request that the controller can cancel now.
const cancelableAssets = await getCancelableDepositRequest(publicClient, {
  address: vaultAddress,
  controller: "0x...",
});

// Assets of a fulfilled deposit request, ready to claim.
const claimableAssets = await getClaimableDepositRequest(publicClient, {
  address: vaultAddress,
  controller: "0x...",
});

// Shares the controller gets when it claims. 0n while the vault is shut down.
const claimableShares = await getMaxMint(publicClient, {
  address: vaultAddress,
  controller: "0x...",
});

// Shares requested for redemption that the keeper hasn't fulfilled yet.
const pendingShares = await getPendingRedeemRequest(publicClient, {
  address: vaultAddress,
  controller: "0x...",
});

// Shares of a pending redeem request that the controller can cancel now.
const cancelableShares = await getCancelableRedeemRequest(publicClient, {
  address: vaultAddress,
  controller: "0x...",
});

// Shares of a fulfilled redeem request, ready to claim.
const claimableRedeemShares = await getClaimableRedeemRequest(publicClient, {
  address: vaultAddress,
  controller: "0x...",
});
```

## API

- Epoch utilities: `getEpochActions` and `getEpochPhase`.
- Public actions: `getCancelableDepositRequest`, `getCancelableRedeemRequest`, `getCanEntry`, `getClaimableDepositRequest`, `getClaimableRedeemRequest`, `getEntryGate`, `getEpoch`, `getEpochId`, `getIsOperator`, `getIsPaused`, `getIsShutdown`, `getIsTerminated`, `getMaxMint`, `getMaxRequestDeposit`, `getMaxRequestRedeem`, `getPendingDepositRequest`, `getPendingRedeemRequest`, and `getRate`.
- Wallet actions: `cancelDepositRequest`, `cancelRedeemRequest`, `claimDeposit`, `claimRedeem`, `requestDeposit`, and `requestRedeem`. Each returns `{ emitter, promise }`.
- Calldata encoders: `encodeCancelDepositRequest`, `encodeCancelRedeemRequest`, `encodeClaimDeposit`, `encodeClaimRedeem`, `encodeRequestDeposit`, and `encodeRequestRedeem`.
- Constants: `maxExitWindowSeconds`, `minEpochDurationSeconds`, `minExitWindowSeconds`, `targetYieldVaultAddresses`, `vusdxAddress`, and `targetYieldEarnVaultAbi`.
