import { gatewayAddresses } from "@vetro-protocol/gateway";
import { getTreasury } from "@vetro-protocol/gateway/actions";
import { isSanctioned } from "@vetro-protocol/treasury/actions";
import type { Address, Client } from "viem";

export const fetchIsSanctioned = async function ({
  address,
  client,
}: {
  address: Address;
  client: Client;
}) {
  const results = await Promise.allSettled(
    gatewayAddresses.map(async function (gatewayAddress) {
      const treasuryAddress = await getTreasury(client, {
        address: gatewayAddress,
      });
      return isSanctioned(client, {
        account: address,
        address: treasuryAddress,
      });
    }),
  );

  if (results.some((result) => result.status === "fulfilled" && result.value)) {
    return true;
  }

  // An unavailable check must not become a fresh, cached "not sanctioned".
  const failedRead = results.find((result) => result.status === "rejected");
  if (failedRead) {
    throw failedRead.reason;
  }

  return false;
};
