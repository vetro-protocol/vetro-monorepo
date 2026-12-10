# @vetro-protocol/core

Shared building blocks and small utilities used across the Vetro Protocol packages and apps that would otherwise be copied into every package.

## Installation

This package is private to this monorepo — not published to npm. Depend on it with `workspace:*`:

```json
{ "dependencies": { "@vetro-protocol/core": "workspace:*" } }
```

## Usage

Example usage:

```ts
import { isAddressValid, knownTokens, type Token } from "@vetro-protocol/core";
import { mainnet } from "viem/chains";

const usdc: Token | undefined = knownTokens.find(
  (token) => token.chainId === mainnet.id && token.symbol === "USDC",
);

if (!isAddressValid(usdc?.address)) {
  throw new Error("USDC is missing from the token list");
}
```

## API

- Types: `DexPool`, `DexPoolRange`, `DexPoolReward`, `DexRewardToken`, and `Token`.
- Token and protocol data: `knownTokens`, `gateways`, `gatewayAddresses`, `stakingVaultAddresses`, `marketIds`, `morphoBlueAddress`, `vetroLinks`, `restrictedCountries`, `sanctionedCountries`, and `DEFAULT_SLIPPAGE`.
- Address utility: `isAddressValid`.
- RPC utilities: `updateRpcUrls`, `createRpcTransport`, and `createMainnetClient`.
