import { useQuery } from "@tanstack/react-query";
import { gatewayAddresses } from "@vetro-protocol/gateway";
import { getTreasury } from "@vetro-protocol/gateway/actions";
import { getSanctionsList } from "@vetro-protocol/treasury/actions";
import { type Address, type Client, isAddressEqual, zeroAddress } from "viem";
import { readContract } from "viem/actions";
import { useAccount } from "wagmi";

import { useEthereumClient } from "./useEthereumClient";

const sanctionsListAbi = [
  {
    inputs: [{ name: "addr", type: "address" }],
    name: "isSanctioned",
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "view",
    type: "function",
  },
] as const;

export const fetchIsSanctioned = async function ({
  address,
  client,
}: {
  address: Address;
  client: Client;
}) {
  const checks = gatewayAddresses.map(async function (gatewayAddress) {
    try {
      const treasuryAddress = await getTreasury(client, {
        address: gatewayAddress,
      });
      const sanctionsListAddress = await getSanctionsList(client, {
        address: treasuryAddress,
      });
      if (isAddressEqual(sanctionsListAddress, zeroAddress)) {
        return false;
      }
      return await readContract(client, {
        abi: sanctionsListAbi,
        address: sanctionsListAddress,
        args: [address],
        functionName: "isSanctioned",
      });
    } catch {
      // Each Treasury and sanctions list is independent. Fail open for one
      // unavailable read, while still allowing a successful true result to
      // block.
      return false;
    }
  });

  const results = await Promise.all(checks);
  return results.some(Boolean);
};

export const useIsSanctioned = function () {
  const { address } = useAccount();
  const client = useEthereumClient();

  // Fail open on unavailable reads: contracts still revert for sanctioned
  // senders, and an RPC outage must not lock every user out of the app.
  const { data: isSanctioned = false } = useQuery({
    enabled: !!address && !!client,
    queryFn: () => fetchIsSanctioned({ address: address!, client: client! }),
    // Treasury and sanctions-list checks are chain-independent for each
    // connected address, so address alone is a sufficient cache key.
    queryKey: ["is-sanctioned", address],
    retry: false,
    // Sanction status changes very infrequently; avoid unnecessary mainnet RPC
    // calls on remounts and window refocus.
    staleTime: 1000 * 60 * 60,
  });

  return isSanctioned;
};
