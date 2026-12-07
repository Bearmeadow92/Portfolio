/**
 * @file Encoders, decoders, and hashing. All of it runs locally in the browser.
 * Text is converted with TextEncoder so emoji and non-Latin characters round-trip correctly.
 *
 * The common pitfall this avoids: btoa() only accepts characters 0 to 255, so
 * btoa("héllo 👋") throws. The fix is to turn text into UTF-8 bytes first (TextEncoder),
 * Base64 those bytes, and reverse the steps when decoding. Every codec here works on
 * bytes for the same reason, so the hex and binary views show the real UTF-8 encoding.
 *
 * Note that none of this is encryption. Base64, hex and ROT13 hide nothing: anyone can
 * reverse them. Hashing is one way, but it is a fingerprint, not a lock.
 */

// One shared encoder and decoder for the whole module. They hold no per-call state,
// so creating them once is cheaper than creating them on every call.
const enc = new TextEncoder();
// fatal: true makes decoding throw on invalid UTF-8 instead of silently inserting
// replacement characters, so the UI can say "that input is not valid".
// ignoreBOM: true keeps a leading byte order mark instead of silently dropping it, so
// decode(encode(text)) always gives back exactly the original text.
const dec = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** UTF-8 decode with a readable error instead of the browser's generic message. */
function decodeUtf8(bytes: Uint8Array): string {
  try {
    return dec.decode(bytes);
  } catch {
    throw new Error("Those bytes decode fine, but they are not valid UTF-8 text.");
  }
}

/**
 * Encodes text as Base64. Goes through UTF-8 bytes first, so emoji and accents survive. O(n).
 *
 * Pseudocode:
 *   bytes = UTF-8 encode the text           ("hi" -> [0x68, 0x69])
 *   bin = one character per byte            ([0x68, 0x69] -> "hi")
 *   return btoa(bin)                        ("hi" -> "aGk=")
 */
export function toBase64(text: string): string {
  let bin = "";
  // Build a "binary string": one character per byte, which is the input btoa expects.
  for (const byte of enc.encode(text)) bin += String.fromCharCode(byte);
  return btoa(bin);
}

/**
 * Decodes Base64 back to text. Also accepts the URL-safe alphabet (- and _ instead of
 * + and /, as used in JWTs) and missing "=" padding. Throws on malformed input or
 * invalid UTF-8. O(n).
 *
 * Pseudocode (the reverse of toBase64):
 *   normalize: drop whitespace, map - to + and _ to /
 *   bin = atob(input)                       (throws if it is not valid Base64)
 *   bytes = the char code of each character
 *   return UTF-8 decode the bytes           (throws if the bytes are not valid UTF-8)
 */
export function fromBase64(b64: string): string {
  const normalized = b64.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  let bin: string;
  try {
    // atob also accepts input without "=" padding, as long as the length is possible.
    bin = atob(normalized);
  } catch {
    throw new Error("That is not valid Base64.");
  }
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return decodeUtf8(bytes);
}

/** Text to space separated hex bytes, such as "68 69". O(n). */
export function toHex(text: string): string {
  // For each UTF-8 byte: write it in base 16, pad to two digits (0x0a -> "0a"),
  // then join the pairs with spaces.
  return Array.from(enc.encode(text), (b) => b.toString(16).padStart(2, "0")).join(" ");
}

/**
 * Hex to text. Accepts common separators and prefixes ("68 69", "68:69", "6869",
 * "0x68 0x69", "\x68\x69"). Throws on any other character or an odd digit count. O(n).
 */
export function fromHex(hex: string): string {
  // 1. Remove "0x" and "\x" prefixes, then separators (whitespace, colon, dash, comma).
  // 2. Anything left that is not a hex digit is an error, rather than silently ignored,
  //    so "hello" is rejected instead of quietly decoding just its one "e".
  // 3. Two hex digits make one byte, so an odd count cannot be valid.
  // 4. Parse each pair as a base 16 number into a byte array, then UTF-8 decode it.
  const clean = hex.replace(/0x|\\x/gi, "").replace(/[\s:,-]+/g, "");
  if (/[^0-9a-f]/i.test(clean)) throw new Error("Hex input can only contain 0-9 and a-f.");
  if (clean.length % 2 !== 0) throw new Error("Hex input must have an even number of digits.");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return decodeUtf8(bytes);
}

/** Text to space separated 8-bit binary groups. O(n). */
export function toBinaryString(text: string): string {
  // Same idea as toHex, in base 2: each byte becomes eight bits, "A" (65) -> "01000001".
  return Array.from(enc.encode(text), (b) => b.toString(2).padStart(8, "0")).join(" ");
}

/** Binary groups back to text. Throws if any group is not made of 0s and 1s. O(n). */
export function fromBinaryString(bin: string): string {
  // 1. Split on any whitespace into groups like "01000001".
  // 2. Reject the whole input if any group has a character other than 0 or 1, or is longer
  //    than 8 bits (one byte).
  // 3. Parse each group in base 2 into a byte, then UTF-8 decode the bytes.
  const groups = bin.trim().split(/\s+/).filter(Boolean);
  if (groups.some((g) => !/^[01]{1,8}$/.test(g))) throw new Error("Binary input must be groups of 0s and 1s.");
  return decodeUtf8(Uint8Array.from(groups, (g) => parseInt(g, 2)));
}

/** ROT13 is its own inverse, so one function both encodes and decodes. */
export function rot13(text: string): string {
  // Only letters change. The regex finds each one (either case) and the callback shifts it.
  return text.replace(/[a-z]/gi, (c) => {
    // Shift each letter 13 places around the alphabet. 65 is the char code of "A" and 97
    // of "a", so the math is done on 0..25 and wraps with % 26. Applying it twice gives
    // back the original, since 13 + 13 = 26.
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

// The hash algorithms the browser's Web Crypto API supports, by their official names.
export type HashAlgo = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

/** Hash via the native Web Crypto API (SubtleCrypto), which is fast and constant memory. */
export async function hash(text: string, algo: HashAlgo): Promise<string> {
  // digest() returns raw bytes (an ArrayBuffer). Each byte is then written as two hex
  // digits, which is the familiar form of a hash like "315f5bdb...". SHA-1 is included
  // for comparison only: it is broken for security use (collisions are practical).
  const digest = await crypto.subtle.digest(algo, enc.encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Decodes percent-encoding ("%20", "%F0%9F%9A%80"). A "+" is read as a space too, because
 * that is how HTML forms and most query strings encode spaces. Our own encoder writes a
 * literal plus as "%2B", so round trips are unaffected. O(n).
 */
export function fromUrl(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    throw new Error("That has a broken % escape. Each % must be followed by two hex digits.");
  }
}

// Every reversible encoding the Crypto Kit tool offers.
export type Codec = "base64" | "hex" | "binary" | "url" | "rot13";

/** Every reversible codec, keyed by id, so the UI can list them without a switch statement. */
export const codecs: Record<Codec, { label: string; encode: (s: string) => string; decode: (s: string) => string }> = {
  base64: { label: "Base64", encode: toBase64, decode: fromBase64 },
  hex: { label: "Hex", encode: toHex, decode: fromHex },
  binary: { label: "Binary", encode: toBinaryString, decode: fromBinaryString },
  // encodeURIComponent escapes everything that is not safe inside a URL query value.
  url: { label: "URL", encode: encodeURIComponent, decode: fromUrl },
  rot13: { label: "ROT13", encode: rot13, decode: rot13 },
};
