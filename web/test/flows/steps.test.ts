import { beforeEach, describe, expect, it, vi } from "vitest";

import { gatewayDepositFlow } from "../../src/flows/gatewayDeposit";
import { gatewayRedeemFlow } from "../../src/flows/gatewayRedeem";

vi.mock("@vetro-protocol/gateway/actions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  deposit: vi.fn(),
  redeem: vi.fn(),
}));

vi.mock("viem-erc20/actions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  approve: vi.fn(),
}));

const gateway = await import("@vetro-protocol/gateway/actions");
const erc20 = await import("viem-erc20/actions");

const address = "0x0000000000000000000000000000000000000001";
const token = "0x0000000000000000000000000000000000000002";
const account = "0x0000000000000000000000000000000000000003";
const peggedToken = "0x0000000000000000000000000000000000000004";
const vaultAddress = "0x0000000000000000000000000000000000000005";

const walletClient = { chain: { id: 1 } };

type LooseTxStep = {
  send: (ctx: never, data: never) => Promise<unknown>;
  skip?: (ctx: never, data: never) => boolean;
};

const txStep = function (step: { kind: string }) {
  if (step.kind !== "tx") {
    throw new Error("The step is not a tx step");
  }
  return step as unknown as LooseTxStep;
};

const depositInput = {
  address,
  amountIn: 1_000_000n,
  approveAmount: 1_000_000n,
  minPeggedTokenOut: 990_000n,
  receiver: account,
  slippage: 1,
  stake: { approve10x: false, peggedToken, vaultAddress },
  tokenIn: token,
};

const redeemInput = {
  address,
  approveAmount: 2_000n,
  minAmountOut: 1_900n,
  peggedToken,
  peggedTokenIn: 2_000n,
  receiver: account,
  slippage: 1,
  tokenOut: token,
};

beforeEach(function () {
  vi.mocked(gateway.deposit).mockResolvedValue("0xd");
  vi.mocked(gateway.redeem).mockResolvedValue("0xr");
  vi.mocked(erc20.approve).mockResolvedValue("0xa");
});

describe("the min-out that a step sends", function () {
  it("sends the min-out of the deposit before, not the one of the input", async function () {
    const { send } = txStep(gatewayDepositFlow.steps.deposit);
    await send(
      { input: depositInput, walletClient } as never,
      { minPeggedTokenOut: 891_000n } as never,
    );
    expect(gateway.deposit).toHaveBeenCalledExactlyOnceWith(walletClient, {
      address,
      amountIn: 1_000_000n,
      minPeggedTokenOut: 891_000n,
      receiver: account,
      tokenIn: token,
    });
  });

  it("sends the min-out of the redeem before, not the one of the input", async function () {
    const { send } = txStep(gatewayRedeemFlow.steps.redeem);
    await send(
      { input: redeemInput, walletClient } as never,
      { minAmountOut: 1_485n } as never,
    );
    expect(gateway.redeem).toHaveBeenCalledExactlyOnceWith(walletClient, {
      address,
      minAmountOut: 1_485n,
      peggedTokenIn: 2_000n,
      receiver: account,
      tokenOut: token,
    });
  });
});

describe("the redeem approval", function () {
  const { skip } = txStep(gatewayRedeemFlow.steps.approve);

  it.each<["instant" | "queued", bigint, boolean]>([
    ["queued", 0n, true],
    ["instant", 0n, false],
    ["instant", 2_000n, true],
  ])(
    "skips a %s redeem with an allowance of %s: %s",
    function (mode, allowance, expected) {
      expect(
        skip!({ input: redeemInput } as never, { allowance, mode } as never),
      ).toBe(expected);
    },
  );
});

describe("the stake approval", function () {
  const { send, skip } = txStep(gatewayDepositFlow.steps["stake-approve"]);

  it.each<[bigint, boolean]>([
    [499n, false],
    [500n, true],
  ])(
    "skips with an allowance of %s for 500 assets: %s",
    function (allowance, expected) {
      expect(
        skip!(
          { input: depositInput } as never,
          { allowance, assets: 500n } as never,
        ),
      ).toBe(expected);
    },
  );

  it.each<[boolean, bigint]>([
    [false, 500n],
    [true, 5_000n],
  ])(
    "approves the vault with approve10x %s for %s",
    async function (approve10x, amount) {
      await send(
        {
          input: {
            ...depositInput,
            stake: { ...depositInput.stake, approve10x },
          },
          walletClient,
        } as never,
        { allowance: 0n, assets: 500n } as never,
      );
      expect(erc20.approve).toHaveBeenCalledExactlyOnceWith(walletClient, {
        address: peggedToken,
        amount,
        spender: vaultAddress,
      });
    },
  );
});
