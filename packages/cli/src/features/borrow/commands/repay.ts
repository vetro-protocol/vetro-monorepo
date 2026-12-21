import { morphoBlueAddress } from "@vetro-protocol/morpho-blue-market";
import { encodeRepayAssets } from "@vetro-protocol/morpho-blue-market/actions";
import { type Command } from "commander";
import { type Address, formatUnits } from "viem";
import { getBlock } from "viem/actions";

import {
  type MarketSelector,
  parseAmount,
  parseMarket,
  parseOnBehalf,
  parseTokenAmount,
} from "../../../lib/args.ts";
import { type GlobalOptions, createVetroClient } from "../../../lib/client.ts";
import { resolveMarket } from "../../../lib/markets.ts";
import { printTransactionRequest } from "../../../lib/output.ts";
import { readPosition } from "../../../lib/positions.ts";
import { skipStateChecksOption } from "../../../lib/stateChecks.ts";

export function register(borrow: Command) {
  borrow
    .command("repay")
    .description("Print the calldata to repay part of the debt of a position.")
    .requiredOption(
      "--market <market>",
      "Market, as <collateral>/<loan> (symbols or addresses) or a market id",
      parseMarket,
    )
    .requiredOption(
      "--amount <n>",
      "Amount of the loan token, in human units",
      parseAmount,
    )
    .requiredOption(
      "--on-behalf <addr>",
      "Position owner whose debt is repaid. It can be different from the signer",
      parseOnBehalf,
    )
    .addOption(skipStateChecksOption())
    .action(async function (
      options: {
        amount: string;
        market: MarketSelector;
        onBehalf: Address;
        skipStateChecks?: true;
      },
      command: Command,
    ) {
      const { chainId, client } = await createVetroClient(
        command.optsWithGlobals<GlobalOptions>(),
      );
      const [
        { collateralToken, irm, lltv, loanToken, marketId, oracle },
        block,
      ] = await Promise.all([
        resolveMarket({ client, selector: options.market }),
        options.skipStateChecks ? undefined : getBlock(client),
      ]);
      const amount = parseTokenAmount({
        amount: options.amount,
        decimals: loanToken.decimals,
        token: loanToken.symbol,
      });
      if (block) {
        const { borrowAssets } = await readPosition({
          account: options.onBehalf,
          block,
          client,
          marketId,
        });
        if (amount > borrowAssets) {
          const format = (value: bigint) =>
            `${formatUnits(value, loanToken.decimals)} ${loanToken.symbol}`;
          throw new Error(
            `Amount exceeds the debt: ${format(amount)} is above the ${format(borrowAssets)} that "${options.onBehalf}" owes`,
          );
        }
      }
      printTransactionRequest({
        chainId,
        data: encodeRepayAssets({
          amount,
          marketParams: {
            collateralToken: collateralToken.address,
            irm,
            lltv,
            loanToken: loanToken.address,
            oracle,
          },
          onBehalf: options.onBehalf,
        }),
        to: morphoBlueAddress,
      });
    });
}
