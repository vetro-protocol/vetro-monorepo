import { gatewayCancelRedeemRequestFlow } from "./gatewayCancelRedeemRequest";
import { gatewayDepositFlow } from "./gatewayDeposit";
import { gatewayRedeemFlow } from "./gatewayRedeem";
import { gatewayRequestRedeemFlow } from "./gatewayRequestRedeem";
import { withGeoRestriction } from "./geoRestriction";

export const definitions = [
  gatewayCancelRedeemRequestFlow,
  gatewayDepositFlow,
  gatewayRedeemFlow,
  gatewayRequestRedeemFlow,
].map(withGeoRestriction);
