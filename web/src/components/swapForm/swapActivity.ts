import type { TFunction } from "i18next";
import type { TokenWithGateway } from "types";
import { formatNumber } from "utils/format";

export const getSwapActivity = ({
  fromAmount,
  fromToken,
  t,
  toAmount,
  toToken,
}: {
  fromAmount: string;
  fromToken: TokenWithGateway;
  t: TFunction;
  toAmount: string;
  toToken: TokenWithGateway;
}) => ({
  activity: {
    page: "swap" as const,
    text: t("pages.swap.activity.swap-text", {
      fromAmount,
      fromSymbol: fromToken.symbol,
      toAmount,
      toSymbol: toToken.symbol,
    }),
    title: t("nav.swap"),
  },
  toast: {
    description: t("pages.swap.toast.swap-success-description", {
      fromAmount: formatNumber(fromAmount),
      fromSymbol: fromToken.symbol,
      toAmount: formatNumber(toAmount),
      toSymbol: toToken.symbol,
    }),
    title: t("pages.swap.toast.swap-success-title"),
  },
});
