/**
 * @file Unit tests for password.ts.
 *
 * The generator test runs 50 times because it is random: one pass could get lucky, while
 * 50 passes would almost certainly catch a missing character set.
 */
import { describe, expect, it } from "vitest";
import { analyzePassword, baseWord, CHARSETS, formatCrackTime, generatePassword, hasSequence, poolSize } from "./password";

describe("poolSize", () => {
  it("adds up character classes", () => {
    expect(poolSize("abc")).toBe(26);
    expect(poolSize("aB")).toBe(52);
    expect(poolSize("aB3")).toBe(62);
    // 26 lower + 26 upper + 10 digits + 33 symbols = 95, the printable ASCII set.
    expect(poolSize("aB3!")).toBe(95);
  });

  it("treats every printable ASCII symbol as a symbol, not an exotic character", () => {
    for (const ch of ` "'\`\\|`) expect(poolSize(ch)).toBe(33);
    expect(poolSize("é")).toBe(100);
  });
});

describe("formatCrackTime", () => {
  it("rolls up to the next unit after rounding", () => {
    // 59.6 seconds on average: 2^(bits - 1) / 1e10 = 59.6.
    expect(formatCrackTime(Math.log2(59.6 * 1e10) + 1)).toBe("1 minute");
  });

  it("stops printing giant numbers past a trillion years", () => {
    expect(formatCrackTime(200)).toBe("longer than the universe has existed");
  });
});

describe("hasSequence / baseWord", () => {
  it("catches runs forwards, backwards, and on the keyboard", () => {
    for (const s of ["abc", "CBA", "xyz", "987", "qwe", "ewq", "zxc", "lkj"]) expect(hasSequence(`P${s}!`)).toBe(true);
    for (const s of ["acb", "Zxq825lr", "a1b2"]) expect(hasSequence(s)).toBe(false);
  });

  it("undoes the usual policy tweaks", () => {
    expect(baseWord("P@ssw0rd123!")).toBe("password");
    expect(baseWord("Dr4g0n!")).toBe("dragon");
  });
});

describe("analyzePassword", () => {
  it("flags common passwords as very weak", () => {
    const r = analyzePassword("password");
    expect(r.score).toBe(0);
    expect(r.crackTime).toBe("instantly");
  });

  it("rates long mixed passwords highly", () => {
    expect(analyzePassword("v9#Lq!2xR@7mTz$Wp4").score).toBe(4);
  });

  it("catches common passwords dressed up with tweaks", () => {
    const r = analyzePassword("P@ssw0rd123!");
    expect(r.score).toBe(0);
    expect(r.feedback.some((f) => f.includes("small tweaks"))).toBe(true);
  });

  it("counts an emoji as one character, not two", () => {
    // 2 characters from the 100-symbol "other" pool: 2 * log2(100) = 13.3 bits.
    expect(analyzePassword("🔥🔥").entropy).toBe(13);
  });

  it("penalizes sequences", () => {
    const random = analyzePassword("Zxq825lr");
    const seq = analyzePassword("Zxq123lr");
    expect(seq.feedback.some((f) => f.includes("sequences"))).toBe(true);
    expect(seq.entropy).toBeLessThan(random.entropy);
  });
});

describe("generatePassword", () => {
  it("respects length and includes every chosen set", () => {
    for (let i = 0; i < 50; i++) {
      const pw = generatePassword(16, ["lower", "upper", "digits", "symbols"]);
      expect(pw).toHaveLength(16);
      for (const set of Object.values(CHARSETS)) {
        expect([...pw].some((c) => set.includes(c))).toBe(true);
      }
    }
  });

  it("only uses characters from the chosen sets", () => {
    const pw = generatePassword(64, ["digits"]);
    expect(pw).toMatch(/^\d{64}$/);
  });
});
