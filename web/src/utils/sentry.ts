import { type ErrorEvent, type EventHint } from "@sentry/react";
import { redactValues } from "@vetro-protocol/core";

// EIP-1193 "Disconnected": the provider is not connected to any chain.
const disconnectedErrorCode = 4900;

const extensionContextInvalidated = "Extension context invalidated";
const walletMustHaveAtLeastOneAccount = "wallet must has at least one account";

// Wallet extensions reject promises with plain objects or strings we can't act
// on. Generic RPC codes like -32603 are not matched because real errors use
// them.
export function isWalletExtensionError(exception: unknown) {
  if (typeof exception === "string") {
    return exception.includes(extensionContextInvalidated);
  }
  if (typeof exception !== "object" || exception === null) {
    return false;
  }
  const { code, message } = exception as { code?: unknown; message?: unknown };
  return (
    code === disconnectedErrorCode ||
    (typeof message === "string" &&
      (message.includes(extensionContextInvalidated) ||
        message.includes(walletMustHaveAtLeastOneAccount)))
  );
}

function containsEnsLookup(
  value: unknown,
  seen = new WeakSet<object>(),
): boolean {
  if (typeof value === "string") {
    return /\beuc\.li\b/i.test(value);
  }
  if (value === null || typeof value !== "object" || seen.has(value)) {
    return false;
  }
  seen.add(value);
  return Object.entries(value).some(
    ([key, item]) =>
      containsEnsLookup(key, seen) || containsEnsLookup(item, seen),
  );
}

export function beforeSend(event: ErrorEvent, hint: EventHint) {
  if (isWalletExtensionError(hint.originalException)) {
    return null;
  }
  if (event.contexts) {
    delete event.contexts.culture;
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.filter(
      (breadcrumb) => !containsEnsLookup(breadcrumb),
    );
  }
  return redactValues(event) as ErrorEvent;
}
