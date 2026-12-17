import { describe, expect, it } from "vitest";

import { redactAddresses } from "../src/index.ts";

describe("redactAddresses", function () {
  it("redacts repeated mixed-case addresses without changing surrounding text", function () {
    expect(
      redactAddresses(
        "from 0x1234567890aBcDeF1234567890abcdef12345678 to 0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
      ),
    ).toBe("from [address] to [address]");
  });

  it("redacts consecutive calldata-padded addresses and preserves the selector", function () {
    expect(
      redactAddresses(
        "0x123456780000000000000000000000001234567890abcdef1234567890abcdef12345678000000000000000000000000abcdefabcdefabcdefabcdefabcdefabcdefabcd",
      ),
    ).toBe("0x12345678[address][address]");
  });

  it("redacts padding even when the previous word ends in zeros", function () {
    const word = `${"a".repeat(62)}00`;
    expect(
      redactAddresses(
        `0x12345600${word}000000000000000000000000001234567890abcdef1234567890abcdef123456`,
      ),
    ).toBe(`0x12345600${"a".repeat(62)}[address]`);
  });

  it("redacts selector-free data with consecutive padded addresses", function () {
    const first = "1234567890abcdef1234567890abcdef12345678";
    const second = "abcdefabcdefabcdefabcdefabcdefabcdefabcd";
    const padding = "0".repeat(24);

    expect(redactAddresses(`0x${padding}${first}${padding}${second}`)).toBe(
      "0x[address][address]",
    );
    expect(
      redactAddresses(
        `0x${"0".repeat(64)}${padding}${first}${padding}${second}`,
      ),
    ).toBe("0x[address][address]");
  });

  it("redacts padded addresses with leading zeros", function () {
    const address = "001234567890abcdef1234567890abcdef123456";
    expect(redactAddresses(`0x${"0".repeat(24)}${address}`)).toBe(
      "0x[address]",
    );
  });

  it("preserves a transaction hash", function () {
    const hash = `0x${"abcdef12".repeat(8)}`;
    expect(redactAddresses(hash)).toBe(hash);
  });

  it("leaves short hex strings unchanged", function () {
    expect(redactAddresses("0x12345678")).toBe("0x12345678");
  });

  it("redacts a standalone padded word", function () {
    expect(
      redactAddresses(
        "0x0000000000000000000000001234567890abcdef1234567890abcdef12345678",
      ),
    ).toBe("0x[address]");
  });
});
