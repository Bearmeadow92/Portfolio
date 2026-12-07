/**
 * @file Unit tests for encoding.ts.
 *
 * The key property is the round trip: decode(encode(x)) must give back x for every codec,
 * including emoji and accented text, which is where naive Base64 code breaks. The known
 * answers (like SHA-256 of "abc") are official published test vectors.
 */
import { describe, expect, it } from "vitest";
import { codecs, hash, rot13, type Codec } from "./encoding";

describe("codecs", () => {
  const samples = ["Hello, world!", "Ship it 🚀", "ünïcødé ✓", "", "\uFEFFstarts with a BOM", "a+b=c & d?"];

  it("round trips every codec, including emoji", () => {
    for (const name of Object.keys(codecs) as Codec[]) {
      for (const s of samples) {
        expect(codecs[name].decode(codecs[name].encode(s))).toBe(s);
      }
    }
  });

  it("matches known encodings", () => {
    expect(codecs.base64.encode("hi")).toBe("aGk=");
    expect(codecs.hex.encode("hi")).toBe("68 69");
    expect(codecs.binary.encode("A")).toBe("01000001");
    expect(rot13("Hello")).toBe("Uryyb");
  });

  it("throws on invalid input", () => {
    expect(() => codecs.hex.decode("abc")).toThrow();
    expect(() => codecs.hex.decode("zz")).toThrow();
    expect(() => codecs.hex.decode("hello")).toThrow();
    expect(() => codecs.binary.decode("0102")).toThrow();
    expect(() => codecs.base64.decode("a")).toThrow("not valid Base64");
    expect(() => codecs.url.decode("100%")).toThrow();
    // Valid hex, but 0xff is never valid UTF-8.
    expect(() => codecs.hex.decode("ff")).toThrow("UTF-8");
  });

  it("accepts common real world formats", () => {
    expect(codecs.hex.decode("0x68 0x69")).toBe("hi");
    expect(codecs.hex.decode("\\x68\\x69")).toBe("hi");
    expect(codecs.hex.decode("68:69")).toBe("hi");
    // URL-safe Base64 (JWT style) without padding: "??>" is "Pz8-" there, "Pz8+" normally.
    expect(codecs.base64.decode("Pz8-")).toBe("??>");
    expect(codecs.base64.decode("aGk")).toBe("hi");
    expect(codecs.base64.decode("aG\nk=")).toBe("hi");
    expect(codecs.url.decode("hello+world%21")).toBe("hello world!");
  });
});

describe("hash", () => {
  it("produces the known SHA-256 of 'abc'", async () => {
    expect(await hash("abc", "SHA-256")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
