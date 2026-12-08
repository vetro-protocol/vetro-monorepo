import { useMutation } from "@tanstack/react-query";
import { waitForOutcome } from "@vetro-protocol/tx-flow";
import { getFlow, sendFlowCommand } from "stores/flowStore";

// TODO: extend with "continue" command for the bridge delivery gate.
export const useFlowCommand = () =>
  useMutation({
    async mutationFn(flowId: string) {
      const flow = getFlow(flowId);
      if (!flow || !sendFlowCommand(flowId, { type: "retry" })) {
        throw new Error(`Flow ${flowId} cannot retry`);
      }
      return waitForOutcome(flow);
    },
  });
