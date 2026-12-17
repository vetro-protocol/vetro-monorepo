// eslint-disable-next-line prefer-arrow/prefer-arrow-functions -- Package exports use declarations.
export function redactAddresses(text: string) {
  // Keep full hashes intact and consume any zeros adjoining padded addresses.
  return text.replace(/\b0x[0-9a-f]{40}\b|0{24,}[0-9a-f]{40}/gi, "[address]");
}
