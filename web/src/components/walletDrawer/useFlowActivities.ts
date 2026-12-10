import type { FlowSnapshot } from "@vetro-protocol/tx-flow";
import type { ActivityRow } from "components/base/activityList/types";
import { dismissFlow, useActiveFlows } from "stores/flowStore";
import { useAccount } from "wagmi";

import { useWalletDrawer } from "./walletDrawerContext";

const getHashes = (snapshot: FlowSnapshot) =>
  snapshot.path.flatMap(({ state }) => ("hash" in state ? [state.hash] : []));

export const useFlowActivities = function () {
  const { address } = useAccount();
  const flows = useActiveFlows(address);
  const { selectFlow } = useWalletDrawer();

  const rows: ActivityRow[] = flows.map(function ({ flow, flowId, meta }) {
    const snapshot = flow.getSnapshot();
    const { page, text, title } = meta.tracked[0].activity;
    return {
      badge: snapshot.status === "paused" ? "attention" : "pending",
      id: flowId,
      onClick: () => selectFlow(flowId),
      onDismiss: () => dismissFlow(flowId),
      page,
      text,
      title,
    };
  });

  const hashes = new Set<string>(
    flows.flatMap(({ flow }) => getHashes(flow.getSnapshot())),
  );

  return { hashes, rows };
};
