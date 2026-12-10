import type { StepContext, WalletClient } from "@vetro-protocol/tx-flow";
import type { Client } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { gatewayCancelRedeemRequestFlow } from "../../src/flows/gatewayCancelRedeemRequest";
import { gatewayDepositFlow } from "../../src/flows/gatewayDeposit";
import { gatewayRedeemFlow } from "../../src/flows/gatewayRedeem";
import { gatewayRequestRedeemFlow } from "../../src/flows/gatewayRequestRedeem";

vi.mock("@vetro-protocol/gateway/actions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkCancelRedeemRequest: vi.fn(),
  checkDeposit: vi.fn(),
  checkRedeem: vi.fn(),
  checkRequestRedeem: vi.fn(),
  getWithdrawalDelayEnabled: vi.fn(),
  isInstantRedeemWhitelisted: vi.fn(),
  previewDeposit: vi.fn(),
  previewRedeem: vi.fn(),
}));

vi.mock("viem-erc20/actions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  allowance: vi.fn(),
}));

const gateway = await import("@vetro-protocol/gateway/actions");
const erc20 = await import("viem-erc20/actions");

const address = "0x0000000000000000000000000000000000000001";
const token = "0x0000000000000000000000000000000000000002";
const account = "0x0000000000000000000000000000000000000003";

const createContext = <Input>({
  input,
  resendCount,
}: {
  input: Input;
  resendCount: number;
}): StepContext<Input> => ({
  account,
  chainId: 1,
  input,
  publicClients: { 1: {} as Client },
  receipts: {},
  resendCount,
  results: {},
  signatures: {},
  visit: 0,
  walletClient: { chain: { id: 1 } } as WalletClient,
});

const depositInput = {
  address,
  amountIn: 1_000_000n,
  approveAmount: 1_000_000n,
  minPeggedTokenOut: 990_000n,
  receiver: account,
  slippage: 1,
  tokenIn: token,
} as const;

const redeemInput = {
  address,
  approveAmount: 2_000n,
  minAmountOut: 1_900n,
  peggedToken: token,
  peggedTokenIn: 2_000n,
  receiver: account,
  slippage: 1,
  tokenOut: token,
} as const;

const requestInput = {
  address,
  approveAmount: 2_000n,
  peggedToken: token,
  peggedTokenAmount: 2_000n,
} as const;

beforeEach(function () {
  vi.mocked(gateway.checkDeposit).mockResolvedValue(undefined);
  vi.mocked(gateway.checkRedeem).mockResolvedValue(undefined);
  vi.mocked(gateway.previewDeposit).mockResolvedValue(900_000n);
  vi.mocked(gateway.previewRedeem).mockResolvedValue(1_500n);
});

const getBefore = function <Step extends { before?: unknown; kind: string }>(
  step: Step,
) {
  if (step.kind !== "tx" || !step.before) {
    throw new Error("The step has no before");
  }
  return step.before as NonNullable<Step["before"]>;
};

const depositBefore = function () {
  const step = gatewayDepositFlow.steps.deposit;
  if (step.kind !== "tx" || !step.before) {
    throw new Error("The deposit step has no before");
  }
  return step.before;
};

const redeemBefore = function () {
  const step = gatewayRedeemFlow.steps.redeem;
  if (step.kind !== "tx" || !step.before) {
    throw new Error("The redeem step has no before");
  }
  return step.before;
};

describe("the min-out of a retry", function () {
  it("sends the min-out of the input on the first deposit try", async function () {
    const before = depositBefore();
    await expect(
      before(createContext({ input: depositInput, resendCount: 0 })),
    ).resolves.toStrictEqual({
      minPeggedTokenOut: 990_000n,
      preview: undefined,
    });
    expect(gateway.previewDeposit).not.toHaveBeenCalled();
  });

  it("quotes the deposit again on a retry", async function () {
    const before = depositBefore();
    await expect(
      before(createContext({ input: depositInput, resendCount: 1 })),
    ).resolves.toEqual({ minPeggedTokenOut: 891_000n, preview: 900_000n });
  });

  it("sends the min-out of the input on the first redeem try", async function () {
    const before = redeemBefore();
    await expect(
      before(createContext({ input: redeemInput, resendCount: 0 })),
    ).resolves.toStrictEqual({ minAmountOut: 1_900n, preview: undefined });
    expect(gateway.previewRedeem).not.toHaveBeenCalled();
  });

  it("quotes the redeem again on a retry", async function () {
    const before = redeemBefore();
    await expect(
      before(createContext({ input: redeemInput, resendCount: 1 })),
    ).resolves.toEqual({ minAmountOut: 1_485n, preview: 1_500n });
  });
});

describe("the on-chain checks", function () {
  it("fails the deposit approval with the reason of checkDeposit, before it reads the allowance", async function () {
    vi.mocked(gateway.checkDeposit).mockResolvedValue(
      "Amount exceeds the maximum deposit for this token",
    );
    const before = getBefore(gatewayDepositFlow.steps.approve);
    await expect(
      before(createContext({ input: depositInput, resendCount: 0 })),
    ).rejects.toThrow("Amount exceeds the maximum deposit for this token");
    expect(gateway.checkDeposit).toHaveBeenCalledExactlyOnceWith(
      {},
      depositInput,
    );
    expect(erc20.allowance).not.toHaveBeenCalled();
  });

  it("reads the allowance for the deposit approval when checkDeposit passes", async function () {
    vi.mocked(erc20.allowance).mockResolvedValue(5n);
    const before = getBefore(gatewayDepositFlow.steps.approve);
    await expect(
      before(createContext({ input: depositInput, resendCount: 0 })),
    ).resolves.toEqual({ allowance: 5n });
  });

  it("fails the deposit with the reason of checkDeposit", async function () {
    vi.mocked(gateway.checkDeposit).mockResolvedValue(
      "Deposits are not active for this token",
    );
    const before = depositBefore();
    await expect(
      before(createContext({ input: depositInput, resendCount: 0 })),
    ).rejects.toThrow("Deposits are not active for this token");
  });

  it("checks the redeem with the min-out of the new quote on a retry", async function () {
    const before = redeemBefore();
    await before(createContext({ input: redeemInput, resendCount: 1 }));
    expect(gateway.checkRedeem).toHaveBeenCalledExactlyOnceWith(
      {},
      { ...redeemInput, account, minAmountOut: 1_485n },
    );
  });

  it("fails the redeem approval with the reason of checkRedeem, before it reads the allowance", async function () {
    vi.mocked(gateway.checkRedeem).mockResolvedValue(
      "Withdrawals are not active for this token",
    );
    const before = getBefore(gatewayRedeemFlow.steps.approve);
    await expect(
      before(createContext({ input: redeemInput, resendCount: 0 })),
    ).rejects.toThrow("Withdrawals are not active for this token");
    expect(gateway.checkRedeem).toHaveBeenCalledExactlyOnceWith(
      {},
      { ...redeemInput, account },
    );
    expect(erc20.allowance).not.toHaveBeenCalled();
  });

  it("reads the allowance for the redeem approval when checkRedeem passes", async function () {
    vi.mocked(erc20.allowance).mockResolvedValue(5n);
    vi.mocked(gateway.getWithdrawalDelayEnabled).mockResolvedValue(false);
    vi.mocked(gateway.isInstantRedeemWhitelisted).mockResolvedValue(false);
    const before = getBefore(gatewayRedeemFlow.steps.approve);
    await expect(
      before(createContext({ input: redeemInput, resendCount: 0 })),
    ).resolves.toEqual({ allowance: 5n, mode: "instant" });
  });

  it("fails the redeem with the reason of checkRedeem", async function () {
    vi.mocked(gateway.checkRedeem).mockResolvedValue(
      "Not enough balance in treasury",
    );
    const before = redeemBefore();
    await expect(
      before(createContext({ input: redeemInput, resendCount: 0 })),
    ).rejects.toThrow("Not enough balance in treasury");
  });

  it("fails the request approval with the reason of checkRequestRedeem, before it reads the allowance", async function () {
    vi.mocked(gateway.checkRequestRedeem).mockResolvedValue(
      "Withdrawal delay is not enabled",
    );
    const before = getBefore(gatewayRequestRedeemFlow.steps.approve);
    await expect(
      before(createContext({ input: requestInput, resendCount: 0 })),
    ).rejects.toThrow("Withdrawal delay is not enabled");
    expect(gateway.checkRequestRedeem).toHaveBeenCalledExactlyOnceWith(
      {},
      requestInput,
    );
    expect(erc20.allowance).not.toHaveBeenCalled();
  });

  it("reads the allowance for the request approval when checkRequestRedeem passes", async function () {
    vi.mocked(gateway.checkRequestRedeem).mockResolvedValue(undefined);
    vi.mocked(erc20.allowance).mockResolvedValue(5n);
    const before = getBefore(gatewayRequestRedeemFlow.steps.approve);
    await expect(
      before(createContext({ input: requestInput, resendCount: 0 })),
    ).resolves.toEqual({ allowance: 5n });
  });

  it("fails the request with the reason of checkRequestRedeem", async function () {
    vi.mocked(gateway.checkRequestRedeem).mockResolvedValue(
      "Withdrawal delay is not enabled",
    );
    const before = getBefore(gatewayRequestRedeemFlow.steps.request);
    await expect(
      before(createContext({ input: requestInput, resendCount: 0 })),
    ).rejects.toThrow("Withdrawal delay is not enabled");
    expect(gateway.checkRequestRedeem).toHaveBeenCalledExactlyOnceWith(
      {},
      requestInput,
    );
  });

  it("fails the cancel with the reason of checkCancelRedeemRequest", async function () {
    vi.mocked(gateway.checkCancelRedeemRequest).mockResolvedValue(
      "No active redeem request",
    );
    const before = getBefore(gatewayCancelRedeemRequestFlow.steps.cancel);
    await expect(
      before(createContext({ input: { address }, resendCount: 0 })),
    ).rejects.toThrow("No active redeem request");
    expect(gateway.checkCancelRedeemRequest).toHaveBeenCalledExactlyOnceWith(
      {},
      { account, address },
    );
  });
});
