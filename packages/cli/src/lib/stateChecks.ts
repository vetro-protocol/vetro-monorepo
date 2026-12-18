import { Option } from "commander";

import { parseAmount } from "./args.ts";

export const skipStateChecksOption = () =>
  new Option(
    "--skip-state-checks",
    "Skip the checks that read chain state that can change before the transaction is sent",
  );

export const minOutOption = (token: string) =>
  new Option(
    "--min-out <n>",
    `Least ${token} amount to receive, in human units; replaces --slippage and skips the preview`,
  )
    .argParser(parseAmount)
    .conflicts("slippage");
