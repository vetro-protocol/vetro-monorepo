// eslint-disable-next-line prefer-arrow/prefer-arrow-functions -- Package exports use declarations.
export function redactAddresses(text: string) {
  // Calldata cannot be split into words without its ABI, so retain only the
  // first four bytes of longer hex data.
  return text.replace(/0x([0-9a-f]+)\b/gi, function (match, hex: string) {
    if (hex.length === 40) {
      return "[address]";
    }
    if (hex.length === 64) {
      return /^0{24}/.test(hex) ? "[address]" : match;
    }
    if (hex.length < 40) {
      return match;
    }
    return `0x${hex.slice(0, 8)}[data]`;
  });
}
