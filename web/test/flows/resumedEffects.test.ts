import { tokenBalanceQueryKey } from "@hemilabs/react-hooks/useTokenBalance";
import { QueryClient, type QueryKey } from "@tanstack/react-query";
import { EventEmitter } from "events";
import type { TransactionReceipt } from "viem";
import { describe, expect, it } from "vitest";
import { getBalanceQueryKey } from "wagmi/query";

import { cancelRedeemRequestListeners } from "../../src/flows/effects/cancelRedeemRequest";
import { depositListeners } from "../../src/flows/effects/deposit";
import { redeemListeners } from "../../src/flows/effects/redeem";
import { requestRedeemListeners } from "../../src/flows/effects/requestRedeem";
import {
  type FlowListenerParams,
  getRedeemRequestKeys,
  trackNativeBalance,
} from "../../src/flows/effects/shared";
import type { FlowEntry } from "../../src/flows/meta";
import { costBasisQueryKey } from "../../src/hooks/useCostBasis";
import { stakedBalanceQueryKey } from "../../src/hooks/useStakedBalance";
import { mainnet } from "../../src/networks/mainnet";

const account = "0x00000000000000000000000000000000000000aa";
const gateway = "0x0000000000000000000000000000000000000001";
const usdc = "0x0000000000000000000000000000000000000003";
const peggedToken = "0x0000000000000000000000000000000000000005";
const vaultAddress = "0x0000000000000000000000000000000000000006";

const receipt = {
  effectiveGasPrice: 2n,
  from: account,
  gasUsed: 50n,
  logs: [],
  status: "success",
} as unknown as TransactionReceipt;

const balanceKey = (token: string) =>
  tokenBalanceQueryKey(
    { address: token as `0x${string}`, chainId: mainnet.id },
    account,
  );

const requestKeys = getRedeemRequestKeys({
  account,
  gatewayAddress: gateway,
  peggedToken,
});

const stakedKey = stakedBalanceQueryKey({
  account,
  chainId: mainnet.id,
  stakingVaultAddress: vaultAddress,
});

const createEntry = function ({
  input,
  meta,
  path = [],
  results = {},
  resumed,
}: {
  input: object;
  meta: object;
  path?: object[];
  results?: object;
  resumed: boolean;
}) {
  const flow = Object.assign(new EventEmitter(), {
    getSnapshot: () => ({
      account,
      chainId: mainnet.id,
      input,
      path,
      results,
    }),
  });
  return { flow, meta, resumed } as unknown as FlowEntry;
};

const emitterOf = (entry: FlowEntry) => entry.flow as unknown as EventEmitter;

const listen = function <Entry extends FlowEntry>({
  entry,
  listeners,
  seed,
}: {
  entry: FlowEntry;
  listeners: (params: FlowListenerParams<Entry>) => void;
  seed: [QueryKey, unknown][];
}) {
  const queryClient = new QueryClient();
  seed.forEach(([queryKey, data]) => queryClient.setQueryData(queryKey, data));
  listeners({
    emitter: entry.flow,
    entry,
    queryClient,
  } as unknown as FlowListenerParams<Entry>);
  const read = (queryKey: QueryKey) => queryClient.getQueryData(queryKey);
  const isInvalidated = (queryKey: QueryKey) =>
    queryClient.getQueryState(queryKey)?.isInvalidated;
  return {
    emit: emitterOf(entry).emit.bind(emitterOf(entry)),
    isInvalidated,
    read,
  };
};

const depositInput = {
  address: gateway,
  amountIn: 1_000n,
  receiver: account,
  stake: { approve10x: false, peggedToken, vaultAddress },
  tokenIn: usdc,
};

const depositMeta = {
  outputAmount: 990n,
  toToken: {
    address: peggedToken,
    chainId: mainnet.id,
    gatewayAddress: gateway,
  },
};

describe("the deposit effects", function () {
  const mint = (resumed: boolean) =>
    listen({
      entry: createEntry({ input: depositInput, meta: depositMeta, resumed }),
      listeners: depositListeners,
      seed: [
        [balanceKey(usdc), 5_000n],
        [balanceKey(peggedToken), 0n],
      ],
    });

  it("patches the balances when the mint succeeds", function () {
    const { emit, read } = mint(false);
    emit("deposit-transaction-succeeded", receipt);
    expect([read(balanceKey(usdc)), read(balanceKey(peggedToken))]).toEqual([
      4_000n,
      990n,
    ]);
  });

  it("refetches the balances of a resumed mint instead of patching them", function () {
    const { emit, isInvalidated, read } = mint(true);
    emit("deposit-transaction-succeeded", receipt);
    expect([read(balanceKey(usdc)), read(balanceKey(peggedToken))]).toEqual([
      5_000n,
      0n,
    ]);
    expect(isInvalidated(balanceKey(usdc))).toBe(true);
  });

  const stake = (resumed: boolean) =>
    listen({
      entry: createEntry({
        input: depositInput,
        meta: depositMeta,
        path: [{ key: "stake-approve#0", stepId: "stake-approve" }],
        results: { stake: { assets: 500n } },
        resumed,
      }),
      listeners: depositListeners,
      seed: [
        [stakedKey, 1_000n],
        [costBasisQueryKey(account), { [vaultAddress]: 1_000n }],
      ],
    });

  it("patches the staked balance and the cost basis when the stake succeeds", function () {
    const { emit, read } = stake(false);
    emit("stake-transaction-succeeded", receipt);
    expect([read(stakedKey), read(costBasisQueryKey(account))]).toEqual([
      1_500n,
      { [vaultAddress]: 1_500n },
    ]);
  });

  it("keeps the staked balance and the cost basis of a resumed stake", function () {
    const { emit, read } = stake(true);
    emit("stake-transaction-succeeded", receipt);
    expect([read(stakedKey), read(costBasisQueryKey(account))]).toEqual([
      1_000n,
      { [vaultAddress]: 1_000n },
    ]);
  });

  it.each<[boolean, object | undefined]>([
    [false, { [vaultAddress]: 1_500n }],
    [true, undefined],
  ])(
    "keeps the bumped cost basis on settle unless the stake resumed (resumed %s)",
    function (resumed, expected) {
      const { emit, read } = stake(resumed);
      emit("stake-transaction-succeeded", receipt);
      emit("flow-paused");
      expect(read(costBasisQueryKey(account))).toEqual(expected);
    },
  );
});

describe("the redeem effects", function () {
  const redeem = (resumed: boolean) =>
    listen({
      entry: createEntry({
        input: {
          address: gateway,
          peggedToken,
          peggedTokenIn: 200n,
          tokenOut: usdc,
        },
        meta: { outputAmount: 199n },
        results: { approve: { allowance: 0n, mode: "instant" } },
        resumed,
      }),
      listeners: redeemListeners,
      seed: [
        [requestKeys.peggedBalance, 1_000n],
        [balanceKey(usdc), 0n],
      ],
    });

  it.each<[boolean, [bigint, bigint]]>([
    [false, [800n, 199n]],
    [true, [1_000n, 0n]],
  ])(
    "patches the balances of a redeem unless it resumed (resumed %s)",
    function (resumed, expected) {
      const { emit, read } = redeem(resumed);
      emit("redeem-transaction-succeeded", receipt);
      expect([read(requestKeys.peggedBalance), read(balanceKey(usdc))]).toEqual(
        expected,
      );
    },
  );
});

describe("the request redeem effects", function () {
  it.each<[boolean, bigint]>([
    [false, 800n],
    [true, 1_000n],
  ])(
    "patches the pegged balance of a request unless it resumed (resumed %s)",
    function (resumed, expected) {
      const { emit, read } = listen({
        entry: createEntry({
          input: {
            address: gateway,
            peggedToken,
            peggedTokenAmount: 200n,
          },
          meta: {},
          resumed,
        }),
        listeners: requestRedeemListeners,
        seed: [[requestKeys.peggedBalance, 1_000n]],
      });
      emit("request-transaction-succeeded", receipt);
      expect(read(requestKeys.peggedBalance)).toBe(expected);
    },
  );
});

describe("the cancel redeem request effects", function () {
  it.each<[boolean, [bigint, [bigint, bigint]]]>([
    [false, [1_200n, [0n, 0n]]],
    [true, [1_000n, [200n, 9n]]],
  ])(
    "patches the balance and the request of a cancel unless it resumed (resumed %s)",
    function (resumed, expected) {
      const { emit, read } = listen({
        entry: createEntry({
          input: { address: gateway },
          meta: {
            peggedToken: { address: peggedToken, gatewayAddress: gateway },
            redeemableAmount: 200n,
          },
          resumed,
        }),
        listeners: cancelRedeemRequestListeners,
        seed: [
          [requestKeys.peggedBalance, 1_000n],
          [requestKeys.request, [200n, 9n]],
        ],
      });
      emit("cancel-transaction-succeeded", receipt);
      expect([
        read(requestKeys.peggedBalance),
        read(requestKeys.request),
      ]).toEqual(expected);
    },
  );
});

describe("the gas of a flow", function () {
  const nativeKey = getBalanceQueryKey({
    address: account,
    chainId: mainnet.id,
  });

  it.each<[boolean, bigint, boolean]>([
    [false, 900n, false],
    [true, 1_000n, true],
  ])(
    "subtracts the gas of a step unless the flow resumed (resumed %s)",
    function (resumed, value, invalidated) {
      const entry = createEntry({ input: {}, meta: {}, resumed });
      const queryClient = new QueryClient();
      queryClient.setQueryData(nativeKey, { value: 1_000n });
      trackNativeBalance({ entry, queryClient });
      emitterOf(entry).emit(
        "change",
        {
          path: [
            {
              key: "deposit#0",
              state: { receipt, status: "succeeded" },
              stepId: "deposit",
            },
          ],
        },
        { key: "deposit#0", kind: "step", to: "succeeded" },
      );
      expect(queryClient.getQueryData(nativeKey)).toEqual({ value });
      expect(queryClient.getQueryState(nativeKey)?.isInvalidated).toBe(
        invalidated,
      );
    },
  );
});
