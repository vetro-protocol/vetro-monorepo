const paddedAddress = /0{24,}[0-9a-f]{40}/gi;

// eslint-disable-next-line prefer-arrow/prefer-arrow-functions -- Package exports use declarations.
export function redactAddresses(text: string) {
  // ABI word boundaries keep an address's padding separate from its neighbors.
  return text.replace(/0x([0-9a-f]+)\b/gi, function (match, hex: string) {
    if (hex.length === 40) {
      return "[address]";
    }
    const selectorLength = hex.length % 64 === 8 ? 8 : 0;
    if ((hex.length - selectorLength) % 64 !== 0) {
      return match.replace(paddedAddress, "[address]");
    }
    const words = hex.slice(selectorLength).match(/.{64}/g) ?? [];
    return `0x${hex.slice(0, selectorLength)}${words
      .map((word) => (/^0{24}/.test(word) ? "[address]" : word))
      .join("")}`;
  });
}
