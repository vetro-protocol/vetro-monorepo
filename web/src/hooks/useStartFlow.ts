import { useEnsureConnectedTo } from "@hemilabs/react-hooks/useEnsureConnectedTo";
import { useMutation } from "@tanstack/react-query";
import { waitForOutcome } from "@vetro-protocol/tx-flow";
import { mainnet } from "networks/mainnet";
import { config } from "providers/web3Provider";
import {
  type FlowType,
  type StartFlowParams,
  startFlow,
} from "stores/flowStore";
import { getWalletClient } from "wagmi/actions";

export const useStartFlow = function <Type extends FlowType>(type: Type) {
  const ensureConnectedTo = useEnsureConnectedTo();
  return useMutation({
    async mutationFn(
      params: Omit<StartFlowParams<Type>, "type" | "walletClient">,
    ) {
      await ensureConnectedTo(mainnet.id);
      const walletClient = await getWalletClient(config, {
        chainId: mainnet.id,
      });
      return waitForOutcome(startFlow({ ...params, type, walletClient }).flow);
    },
  });
};
