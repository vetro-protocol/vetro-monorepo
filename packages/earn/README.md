# @vetro-protocol/earn

Vetro Protocol staking-vault actions for viem clients. Wraps the `sVUSD` and `sVetBTC` ERC-4626 vaults with their deposit, cooldown, and withdraw flows.

## Installation

```sh
pnpm add @vetro-protocol/earn viem
```

## Overview

- Targets the two whitelisted staking vaults — `sVUSD` and `sVetBTC` — exported as `sVusdAddress`, `sVetBtcAddress`, and the combined `stakingVaultAddresses` list.
- `deposit` runs the full ERC-4626 deposit: on-chain allowance check, approval if needed, then `deposit(assets, receiver)`. Each step emits through an `EventEmitter`.
- Withdrawals follow the vault's cooldown protocol: `requestRedeem` / `requestWithdraw` opens a cooldown, `claimWithdraw` / `claimWithdrawBatch` finalises it once the cooldown elapses, and `cancelWithdraw` aborts an open request.
- Read actions (`getCooldownDuration`, `getCooldownEnabled`, `getInstantWithdrawWhitelist`, `getPendingRequests`, `getActiveRequestIds`, `getClaimableRequests`, `getRequestDetails`, `getTotalAssetsInCooldown`, `getYieldDistributor`, `getPeriodFinish`, `getRewardRate`) cover the data needed to drive a UI around the flows above.

## Usage

```ts
import { sVusdAddress } from "@vetro-protocol/earn";
import { deposit, getPendingRequests } from "@vetro-protocol/earn/actions";
import { createPublicClient, createWalletClient, custom, http } from "viem";
import { hemi } from "viem/chains";

const publicClient = createPublicClient({ chain: hemi, transport: http() });
const walletClient = createWalletClient({
  chain: hemi,
  transport: custom(window.ethereum),
});

// Stake VUSD into sVUSD (approval handled automatically).
const { emitter, promise } = deposit(walletClient, {
  assets: 1_000_000_000_000_000_000n,
  receiver: "0x...",
  token: "0x...", // underlying VUSD address
  vaultAddress: sVusdAddress,
});

emitter.on("user-signed-deposit", (hash) => console.log("tx hash:", hash));
emitter.on("deposit-transaction-succeeded", (receipt) =>
  console.log("deposited:", receipt),
);

await promise;

// Inspect any pending withdraw requests for the user.
const pending = await getPendingRequests(publicClient, {
  account: "0x...",
  address: sVusdAddress,
});
```

## API

- Public actions: `getActiveRequestIds`, `getClaimableRequests`, `getCooldownDuration`, `getCooldownEnabled`, `getInstantWithdrawWhitelist`, `getPendingRequests`, `getPeriodFinish`, `getRequestDetails`, `getRewardRate`, `getTotalAssetsInCooldown`, and `getYieldDistributor`.
- Wallet actions: `cancelWithdraw`, `claimWithdraw`, `claimWithdrawBatch`, `deposit`, `requestRedeem`, and `requestWithdraw`. Each returns `{ emitter, promise }`.
- Calldata encoders: `encodeCancelWithdraw`, `encodeClaimWithdraw`, `encodeClaimWithdrawBatch`, `encodeDeposit`, `encodeRedeem`, `encodeRequestRedeem`, `encodeRequestWithdraw`, and `encodeWithdraw`.
- Constants: `sVusdAddress`, `sVetBtcAddress`, `stakingVaultAddresses`, and `stakingVaultAbi`.
- Types: `CancelWithdrawEvents`, `ClaimWithdrawBatchEvents`, `ClaimWithdrawEvents`, `CooldownRequest`, `DepositEvents`, `RequestRedeemEvents`, and `RequestWithdrawEvents`.
