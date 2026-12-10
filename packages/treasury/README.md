# @vetro-protocol/treasury

Vetro Protocol treasury read actions for viem clients. The treasury holds the underlying assets backing a gateway's pegged token (e.g. the USDT backing VUSD); this package exposes the read-only surface needed to inspect that backing.

## Installation

```sh
pnpm add @vetro-protocol/treasury viem
```

## Overview

- Read-only — no wallet actions, no events. The treasury is administered separately; consumers query it.
- `getWhitelistedTokens` lists every underlying asset the treasury accepts.
- `getTokenConfig` / `getPrice` return the per-token configuration and oracle price (denominated in the gateway's peg unit; convert to USD via the matching `Gateway.pegBaseSymbol`).
- `getReserve` returns the total value of every whitelisted token the treasury holds, as the treasury values it on-chain, so it always matches the protocol's own valuation.
- `getWithdrawable` returns how much of a given token can be withdrawn given the current state.

## Usage

```ts
import {
  getPrice,
  getWhitelistedTokens,
} from "@vetro-protocol/treasury/actions";
import { createPublicClient, http } from "viem";
import { hemi } from "viem/chains";

const publicClient = createPublicClient({ chain: hemi, transport: http() });

const treasuryAddress = "0x..."; // from getTreasury() on the matching gateway

const tokens = await getWhitelistedTokens(publicClient, {
  address: treasuryAddress,
});

const price = await getPrice(publicClient, {
  address: treasuryAddress,
  token: tokens[0],
});
```

## API

- Public actions: `getKeeperRole`, `getPrice`, `getReserve`, `getTokenConfig`, `getWhitelistedTokens`, and `getWithdrawable`.
- Export: `treasuryAbi`.
