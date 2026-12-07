/**
 * @file Tests for the localStorage validators. Each case is a tampered save someone
 * could plant in DevTools; none of them may crash the page or get through unchecked.
 */
import { describe, expect, it } from "vitest";
import { MAX_TASKS, MAX_TASK_TEXT, sanitizeScore, sanitizeTasks } from "./sanitize";

describe("sanitizeScore", () => {
  it("keeps real scores and rejects everything else", () => {
    expect(sanitizeScore(1250)).toBe(1250);
    expect(sanitizeScore(0)).toBe(0);
    for (const junk of [null, "9999", -5, NaN, Infinity, 1e12, {}, [], true]) expect(sanitizeScore(junk)).toBeNull();
  });
});

describe("sanitizeTasks", () => {
  const good = { id: "a", text: "Ship it", column: "todo", priority: "med" };

  it("returns null when the save is not a list", () => {
    for (const junk of [null, "tasks", 42, { 0: good }]) expect(sanitizeTasks(junk)).toBeNull();
  });

  it("keeps valid cards and drops malformed ones", () => {
    const out = sanitizeTasks([
      good,
      { ...good, id: "b", column: "admin" }, // unknown column
      { ...good, id: "c", priority: 9 }, // wrong type
      { ...good, id: "d", text: { toString: "x" } }, // object instead of text
      { ...good, id: "a" }, // duplicate id
      { ...good, id: "e", text: "   " }, // nothing left after trimming
      null,
      "card",
    ]);
    expect(out).toEqual([good]);
  });

  it("caps text length and the number of cards", () => {
    const long = sanitizeTasks([{ ...good, text: "x".repeat(10_000) }])!;
    expect(long[0]!.text.length).toBe(MAX_TASK_TEXT);
    const many = sanitizeTasks(Array.from({ length: 5000 }, (_, i) => ({ ...good, id: String(i) })))!;
    expect(many.length).toBe(MAX_TASKS);
  });

  it("leaves HTML as plain text (React escapes it when rendering)", () => {
    const out = sanitizeTasks([{ ...good, text: "<img src=x onerror=alert(1)>" }])!;
    expect(out[0]!.text).toBe("<img src=x onerror=alert(1)>");
  });
});
