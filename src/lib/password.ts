/**
 * @file Password analysis and generation.
 * Entropy is estimated as length * log2(poolSize), then penalized for common weaknesses.
 * Generation uses crypto.getRandomValues with rejection sampling, so there is no modulo bias.
 *
 * What entropy means here: if a password is `length` characters each picked from a pool
 * of `pool` possible characters, there are pool^length possibilities. Entropy is that
 * count in bits, log2(pool^length) = length * log2(pool). Every extra bit doubles the
 * work for an attacker. That formula assumes random characters, which people rarely
 * pick, so the analyzer subtracts entropy for patterns attackers try first (common
 * passwords, repeats, keyboard runs). It is an estimate, not a guarantee.
 */

// The four character sets the generator can draw from. `as const` makes TypeScript
// treat these as fixed strings, so CharsetKey below is exactly "lower" | "upper" | ...
export const CHARSETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.<>?/~",
} as const;

export type CharsetKey = keyof typeof CHARSETS;

/**
 * True for the 33 printable ASCII symbols, space included: every character from 0x20 to
 * 0x7E that is not a letter or digit. A range check covers all of them (including
 * " ' ` \ |, which a hand written list easily misses) in O(1) with no lookup table.
 * Callers check letters and digits first, so only the symbol range is left here.
 */
const isAsciiSymbol = (ch: string): boolean => ch.length === 1 && ch >= " " && ch <= "~";

/** A small sample of the most breached passwords. Set membership is O(1). */
const COMMON = new Set([
  "password", "123456", "12345678", "qwerty", "letmein", "admin", "welcome",
  "iloveyou", "monkey", "dragon", "football", "baseball", "abc123", "111111",
  "passw0rd", "letmein1", "trustno1", "sunshine", "master", "login",
  "princess", "qwertyuiop", "solo", "starwars", "whatever", "shadow", "superman",
  "michael", "hello", "freedom", "charlie", "batman", "access", "secret",
]);

/** Common "leetspeak" swaps, undone before checking the list, so "P@ssw0rd" is caught too. */
const LEET: Readonly<Record<string, string>> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };

/** Keyboard rows, checked forwards and backwards for runs like "qwe" or "lkj". */
const KEYBOARD_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890"];

/**
 * Strips the usual "make it pass the policy" tweaks from a password: trailing digits and
 * symbols ("Password123!" -> "password") and leetspeak ("p@ssw0rd" -> "password"). O(n).
 */
export function baseWord(pw: string): string {
  const trimmed = pw.toLowerCase().replace(/[^a-z]+$/, "");
  return [...trimmed].map((ch) => LEET[ch] ?? ch).join("");
}

/**
 * True if the password holds a run of three characters that step up or down by one
 * ("abc", "cba", "123", "987") or that sit next to each other on a keyboard row
 * ("qwe", "ewq", "asd"). One O(n) pass, case-insensitive.
 */
export function hasSequence(pw: string): boolean {
  const s = pw.toLowerCase();
  // Char codes 97..122 are a..z and 48..57 are 0..9.
  const alnum = (x: number) => (x >= 97 && x <= 122) || (x >= 48 && x <= 57);
  for (let i = 0; i + 2 < s.length; i++) {
    const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2);
    // Alphabet or number runs: each step is +1 (ascending) or -1 (descending).
    if (alnum(a) && alnum(b) && alnum(c) && b - a === c - b && Math.abs(b - a) === 1) return true;
    // Keyboard runs: the three characters appear in order (or reversed) in one row.
    const tri = s.slice(i, i + 3);
    const rev = tri[2]! + tri[1]! + tri[0]!;
    if (KEYBOARD_ROWS.some((row) => row.includes(tri) || row.includes(rev))) return true;
  }
  return false;
}

export interface PasswordReport {
  /** Estimated entropy in bits, after penalties. */
  entropy: number;
  /** 0 (very weak) to 4 (excellent). Drives the strength meter. */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  /** Human readable brute force estimate. */
  crackTime: string;
  /** Actionable tips, most important first. */
  feedback: string[];
}

/**
 * Size of the character pool a password draws from. O(n) single pass.
 *
 * Pseudocode:
 *   for each character: mark which class it belongs to (lower, upper, digit, symbol, other)
 *   pool = sum of the sizes of every class that appeared at least once
 * Example: "Hello1" uses lower + upper + digit, so the pool is 26 + 26 + 10 = 62.
 */
export function poolSize(pw: string): number {
  let lower = false, upper = false, digit = false, symbol = false, other = false;
  // for...of walks code points, so an emoji is one character, not two UTF-16 halves.
  for (const ch of pw) {
    if (ch >= "a" && ch <= "z") lower = true;
    else if (ch >= "A" && ch <= "Z") upper = true;
    else if (ch >= "0" && ch <= "9") digit = true;
    else if (isAsciiSymbol(ch)) symbol = true;
    else other = true;
  }
  // Pool sizes: 26 letters per case, 10 digits, 33 printable ASCII symbols (including
  // space), and a rough 100 for anything else (accents, emoji), which attackers rarely
  // enumerate. An attacker who knows you used digits must try all 10 at every position.
  return (lower ? 26 : 0) + (upper ? 26 : 0) + (digit ? 10 : 0) + (symbol ? 33 : 0) + (other ? 100 : 0);
}

/**
 * Human readable time to brute force, assuming 10 billion guesses per second (offline GPU attack).
 *
 * Pseudocode:
 *   seconds = (2^bits / 2) / guessesPerSecond     (on average, half the keyspace)
 *   if under a second: "instantly"
 *   else climb the unit ladder (seconds, minutes, hours, ...) until the number is small,
 *   then print it, like "3 days" or "12 million years".
 */
export function formatCrackTime(entropyBits: number): string {
  const guessesPerSecond = 1e10;
  // Average case is half the keyspace.
  const seconds = Math.pow(2, entropyBits - 1) / guessesPerSecond;
  if (seconds < 1) return "instantly";
  const units: [string, number][] = [
    ["second", 60],
    ["minute", 60],
    ["hour", 24],
    ["day", 365],
    ["year", 1000],
    ["thousand years", 1000],
    ["million years", 1000],
    // The universe is about 13.8 billion years old. Past a trillion years the exact
    // number stops meaning anything, so the fallback message below takes over.
    ["billion years", 1000],
  ];
  // Walk up the units, dividing as we go: seconds to minutes (/60), to hours (/60),
  // to days (/24) and so on, stopping at the first unit where the number is small.
  let value = seconds;
  for (const [unit, next] of units) {
    // Compare the ROUNDED value, so 59.6 seconds shows as "1 minute", not "60 seconds".
    const n = Math.round(value);
    if (n < next) {
      return `${n.toLocaleString()} ${unit}${n === 1 || unit.includes(" ") ? "" : "s"}`;
    }
    value /= next;
  }
  return "longer than the universe has existed";
}

/**
 * Scores a password and explains how to improve it. O(n) in the password length.
 * Runs entirely in the browser. The password is never stored or sent anywhere.
 *
 * Pseudocode:
 *   if empty: return a "type something" report
 *   entropy = length * log2(pool size)               (the ideal, fully random estimate)
 *   apply penalties for what real attackers try first:
 *     on the common password list  -> cap at 5 bits (it falls in the first guesses)
 *     a listed word plus tweaks     -> cap at 20 bits ("P@ssw0rd1!" is still "password")
 *     three or more repeats ("aaa") -> lose 20%
 *     keyboard or number runs       -> lose 15%
 *   add tips for anything missing (length, uppercase, digits, symbols)
 *   map the final bits to a 0 to 4 score and a label, and estimate the crack time
 */
export function analyzePassword(pw: string): PasswordReport {
  const feedback: string[] = [];
  if (!pw) {
    return { entropy: 0, score: 0, label: "Empty", crackTime: "instantly", feedback: ["Type a password to analyze it. Nothing leaves your browser."] };
  }

  // Length in code points, not UTF-16 units, so "🔥" counts as one character, not two.
  const length = [...pw].length;
  // Starting estimate. Math.max(..., 1) avoids log2(0) = -Infinity for odd inputs.
  let entropy = length * Math.log2(Math.max(poolSize(pw), 1));

  const base = baseWord(pw);
  if (COMMON.has(pw.toLowerCase())) {
    // A listed password falls in the first few guesses, whatever its length or symbols.
    entropy = Math.min(entropy, 5);
    feedback.push("This is on common password lists. Attackers try these first.");
  } else if (base.length >= 4 && COMMON.has(base)) {
    // "P@ssw0rd123!" is "password" with the tweaks every cracking rule set tries early.
    entropy = Math.min(entropy, 20);
    feedback.push("This is a common password with small tweaks. Cracking tools try those early.");
  }
  // (.)\1{2,} matches any character followed by two or more copies of itself.
  if (/(.)\1{2,}/.test(pw)) {
    entropy *= 0.8;
    feedback.push("Avoid repeated characters like 'aaa'.");
  }
  // Alphabet, number, and keyboard runs, forwards or backwards ("abc", "321", "qwe").
  if (hasSequence(pw)) {
    entropy *= 0.85;
    feedback.push("Avoid predictable sequences like '123' or 'qwe'.");
  }
  // Missing ingredients only add tips. They already lowered the pool size, so no extra penalty.
  if (length < 12) feedback.push("Length is king. Aim for 14 or more characters.");
  if (!/[A-Z]/.test(pw)) feedback.push("Add uppercase letters to widen the character pool.");
  if (!/\d/.test(pw)) feedback.push("Add some digits.");
  if (!/[^A-Za-z0-9]/.test(pw)) feedback.push("Add symbols for a big entropy boost.");

  // Score bands in bits. Under 28 falls fast to an offline attack. 80 and up is far
  // beyond any realistic brute force at the assumed 10 billion guesses per second.
  const score: PasswordReport["score"] = entropy < 28 ? 0 : entropy < 40 ? 1 : entropy < 60 ? 2 : entropy < 80 ? 3 : 4;
  const label = ["Very weak", "Weak", "Fair", "Strong", "Fortress"][score]!;
  if (score === 4) feedback.unshift("Excellent. This would take serious hardware a very long time.");

  return { entropy: Math.round(entropy), score, label, crackTime: formatCrackTime(entropy), feedback };
}

/**
 * Unbiased random integer in [0, max) from the cryptographic RNG.
 *
 * `random % max` is slightly biased toward small numbers whenever 2^32 is not a
 * multiple of `max`. Rejection sampling fixes that by discarding the few values that
 * fall in the uneven tail. Expected iterations: fewer than 2.
 */
function secureRandomInt(max: number): number {
  // Example with max = 10: 2^32 = 4,294,967,296 is not divisible by 10, so the top
  // 6 values would make digits 0 to 5 slightly more likely. `limit` is the largest
  // multiple of max (4,294,967,290). Values at or above it are thrown away and redrawn.
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  let x: number;
  do {
    crypto.getRandomValues(buf);
    x = buf[0]!;
  } while (x >= limit);
  return x % max;
}

/**
 * Generates a random password of `length` characters drawn from the chosen sets,
 * guaranteeing at least one character from each set. O(n).
 *
 * Pseudocode:
 *   sets = the chosen sets, or lowercase if none were chosen
 *   chars = one random character from EACH chosen set      (the guarantee)
 *   while chars is shorter than length: add a random character from all sets combined
 *   shuffle chars (Fisher-Yates), so the guaranteed ones are not always at the front
 *   return the first `length` characters as a string
 * Every random pick uses secureRandomInt, never Math.random, which is not secure.
 */
export function generatePassword(length: number, sets: CharsetKey[]): string {
  const active = sets.length ? sets : (["lower"] as CharsetKey[]);
  const pool = active.map((k) => CHARSETS[k]).join("");
  // Guarantee at least one character from each chosen set.
  const chars = active.map((k) => CHARSETS[k][secureRandomInt(CHARSETS[k].length)]!);
  while (chars.length < length) chars.push(pool[secureRandomInt(pool.length)]!);
  // Fisher-Yates shuffle so the guaranteed characters are not always first. O(n).
  for (let i = chars.length - 1; i > 0; i--) {
    // Swap position i with a random position from 0 to i (inclusive). Every order is equally likely.
    const j = secureRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.slice(0, length).join("");
}
