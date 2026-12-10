# @vetro-protocol/cli

`vetro-cli` reads Vetro state and encodes Vetro transactions as JSON-RPC transaction requests.

## Local development

```sh
node packages/cli/src/cli.ts swap pegged-token --gateway 0x...
pnpm --filter @vetro-protocol/cli bundle
node packages/cli/_esm/cli.js swap pegged-token --gateway 0x...
```

The bundle's `@vetro-protocol/*` imports resolve to workspace source inside the monorepo.

## Configuration

`--rpc-url <url>` sets the RPC endpoint for the whole command. It is accepted before or after the subcommand and defaults to `RPC_URL`, then Ethereum mainnet `https://eth.drpc.org`.

Only Ethereum mainnet (`1`) and local forks (`31337`) are supported.

## Output

Successful commands write JSON to stdout. Read output uses JSON strings and booleans; on-chain `uint256` values are decimal strings and non-integer values are JSON numbers.

Write commands emit JSON-RPC transaction requests:

```json
{ "chainId": "0x1", "data": "0x...", "to": "0x...", "value": "0x0" }
```

Runtime failures write JSON to stderr and usage failures write parser text to stderr. Both exit non-zero.

## Commands

### `gateways`

| Command              | Flags | Output                                                         |
| -------------------- | ----- | -------------------------------------------------------------- |
| `vetro-cli gateways` | None  | Enabled gateways and their pegged and staking-vault addresses. |

### `swap`

Mint and redeem gateway tokens.

| Command                   | Required flags                     | Output                                                           |
| ------------------------- | ---------------------------------- | ---------------------------------------------------------------- |
| `swap allowance`          | `--token`, `--account`             | Gateway spending allowance.                                      |
| `swap approve`            | `--token`, `--amount`              | ERC-20 approval calldata.                                        |
| `swap cancel-redeem`      | `--account`, `--gateway`           | Redeem-cancellation calldata.                                    |
| `swap cooldown`           | `--gateway`                        | Redeem cooldown in seconds.                                      |
| `swap cooldown-enabled`   | `--gateway`                        | Whether the Redeem Queue is enabled.                             |
| `swap is-instant-redeem`  | `--account`, `--gateway`           | Whether the account bypasses the queue.                          |
| `swap mint`               | `--from`, `--amount`, `--receiver` | Mint transaction calldata. `--to` and `--slippage` are optional. |
| `swap mint-fee`           | `--token`                          | Mint fee in basis points.                                        |
| `swap max-out`            | `--token`                          | Maximum withdrawable amount.                                     |
| `swap pegged-token`       | `--gateway`                        | Pegged-token address.                                            |
| `swap preview-mint`       | `--from`, `--amount`               | Expected pegged-token output.                                    |
| `swap preview-redeem`     | `--to`, `--amount`                 | Expected whitelisted-token output.                               |
| `swap price`              | `--token`                          | Oracle latest and unit prices.                                   |
| `swap redeem`             | `--to`, `--amount`, `--receiver`   | Redeem transaction calldata. `--slippage` is optional.           |
| `swap redeem-fee`         | `--token`                          | Redeem fee in basis points.                                      |
| `swap request`            | `--account`, `--gateway`           | Open redeem request and cooldown status.                         |
| `swap send-to-queue`      | `--from`, `--amount`               | Redeem-request transaction calldata.                             |
| `swap token-config`       | `--token`                          | Treasury token configuration.                                    |
| `swap treasury`           | `--gateway`                        | Treasury address.                                                |
| `swap whitelisted-tokens` | `--gateway`                        | Accepted whitelisted tokens and configuration.                   |

### `variable-yield`

Stake or unstake a pegged token through its staking vault.

| Command                              | Required flags                                                     | Output                                 |
| ------------------------------------ | ------------------------------------------------------------------ | -------------------------------------- |
| `variable-yield allowance`           | `--token`, `--account`                                             | Staking-vault allowance.               |
| `variable-yield approve`             | `--token`, `--amount`                                              | ERC-20 approval calldata.              |
| `variable-yield cancel`              | `--token`, `--request-id`                                          | Exit-ticket cancellation calldata.     |
| `variable-yield claim`               | `--token`, `--request-id`, `--receiver`                            | Exit-ticket claim calldata.            |
| `variable-yield claim-all`           | `--token`, `--account`, `--receiver`                               | Batch claim calldata.                  |
| `variable-yield cooldown`            | `--token`                                                          | Cooldown duration and enabled state.   |
| `variable-yield exit-tickets`        | `--token`, `--account`                                             | Open cooldown or ready exit tickets.   |
| `variable-yield instant-withdraw`    | `--token`, `--account`, `--receiver`, and `--amount` or `--shares` | Instant withdrawal calldata.           |
| `variable-yield is-instant-withdraw` | `--token`, `--account`                                             | Whether instant withdrawal is allowed. |
| `variable-yield position`            | `--token`, `--account`                                             | Share-token balance.                   |
| `variable-yield preview-stake`       | `--token`, `--amount`                                              | Expected share-token output.           |
| `variable-yield stake`               | `--token`, `--amount`, `--receiver`                                | Staking transaction calldata.          |
| `variable-yield total-assets`        | `--token`                                                          | Pegged-token assets in the vault.      |
| `variable-yield unstake`             | `--token`, `--account`, and `--amount` or `--shares`               | Exit-ticket request calldata.          |

### `borrow`

Supply collateral and inspect enabled Morpho Blue markets.

| Command                    | Required flags                        | Output                                          |
| -------------------------- | ------------------------------------- | ----------------------------------------------- |
| `borrow allowance`         | `--token`, `--account`                | Morpho allowance.                               |
| `borrow approve`           | `--token`, `--amount`                 | ERC-20 approval calldata.                       |
| `borrow market`            | `--market`                            | Market state.                                   |
| `borrow markets`           | None                                  | Enabled markets.                                |
| `borrow position`          | `--market`, `--account`               | Borrow position.                                |
| `borrow positions`         | `--account`                           | The account's positions across enabled markets. |
| `borrow supply-collateral` | `--market`, `--amount`, `--on-behalf` | Collateral-supply calldata.                     |

### Examples

```sh
vetro-cli swap mint --from USDT --amount 100 --receiver 0xAgent
vetro-cli swap redeem --to USDT --amount 100 --receiver 0xAgent
vetro-cli variable-yield stake --token VUSD --amount 100 --receiver 0xAgent
vetro-cli variable-yield unstake --token sVUSD --shares 100 --account 0xAgent
vetro-cli borrow supply-collateral --market hemiBTC/VUSD --amount 0.5 --on-behalf 0xAgent
```
