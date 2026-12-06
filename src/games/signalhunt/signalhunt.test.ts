/**
 * @file Unit tests for Signal Hunt (rules.ts and sim.ts).
 *
 * What is covered:
 *   - The data is well formed: every scenario ends in an impact stage and only uses
 *     placeholders that fill() knows, and every outside address is a documentation IP.
 *   - Difficulty ramps up and respects its caps.
 *   - The simulation as a whole, driven by two bots:
 *       a perfect analyst (flags incident lines, contains as soon as allowed) must clear
 *       shift after shift without a single breach, which proves the game is winnable;
 *       an idle player must get breached, which proves the attacks are real.
 *   - Flags, false positives, the trust limit, freeze, and upgrades.
 *   - Responses: the right one contains, a wrong one costs points and hurries the attacker.
 *   - The search language and the searchable history.
 *
 * A seeded random generator (mulberry32) makes every run repeatable, so a failure can be
 * replayed exactly.
 */
import { describe, expect, it } from "vitest";
import { ACTIONS, DECOYS, NOISE, NO_MODS, SCENARIOS, WRONG_RESPONSE_COST, fill, logClock, matchesQuery, offerUpgrades, rollContext, shiftConfig, threatLabel, trustLimit } from "./rules";
import { FREEZE_SECONDS, HISTORY_LIMIT, applyUpgrade, canContain, flagLine, freezeFeed, maxLines, meanTimeToContain, newWorld, respond, startShift, step, type World } from "./sim";

/** A small, fast, seeded PRNG. Same seed, same sequence, every time. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Runs the world for `seconds` in 1/60 s frames, calling `act` after each frame. */
function run(w: World, seconds: number, rng: () => number, act?: (w: World) => void) {
  for (let t = 0; t < seconds && !w.shiftOver && !w.gameOver; t += 1 / 60) {
    step(w, 1 / 60, rng);
    act?.(w);
  }
}

/** The perfect analyst: flags every attack line it sees and contains the moment it can. */
function perfect(w: World) {
  for (const line of w.lines) if (line.incident >= 0 && !line.mark) flagLine(w, line.id);
  for (const inc of w.incidents) if (canContain(w, inc)) respond(w, inc.id, inc.scenario.stops[0]!);
}

describe("rules data", () => {
  it("every scenario is well formed and only uses known placeholders", () => {
    const ctx = rollContext(mulberry32(1));
    // Suricata writes the protocol as a literal {TCP}, so that one is allowed to stay.
    const leftover = (text: string) => fill(text, ctx).replace("{TCP}", "");
    for (const s of SCENARIOS) {
      expect(s.stages.length).toBe(4);
      expect(s.stops.length).toBeGreaterThan(0);
      expect(s.stops.length).toBeLessThan(ACTIONS.length); // Some response must be wrong.
      for (const st of s.stages) {
        expect(st.mitre.id).toMatch(/^T\d{4}(\.\d{3})?$/);
        for (const text of [st.host, st.proc, st.msg]) expect(leftover(text)).not.toMatch(/\{\w+\}/);
      }
    }
    for (const d of [...DECOYS, ...NOISE]) {
      for (const text of [d.host, d.proc, d.msg, d.src]) expect(leftover(text)).not.toMatch(/\{\w+\}/);
    }
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
  });

  it("search terms are ANDed, case-insensitive, and understand host:, sev:, and src:", () => {
    const line = { host: "bastion-01", proc: "sshd[4120]", sev: "warn" as const, src: "203.0.113.7", msg: "Failed password for root from 203.0.113.7" };
    expect(matchesQuery(line, "")).toBe(true);
    expect(matchesQuery(line, "FAILED root")).toBe(true);
    expect(matchesQuery(line, "failed admin")).toBe(false);
    expect(matchesQuery(line, "host:bastion sev:warn")).toBe(true);
    expect(matchesQuery(line, "sev:crit")).toBe(false);
    expect(matchesQuery(line, "src:203.0.113.7")).toBe(true);
    expect(matchesQuery(line, "src:198.51")).toBe(false);
  });

  it("the threat gauge reads from low to severe", () => {
    expect(threatLabel(0)).toBe("Low");
    expect(threatLabel(0.5)).toBe("Elevated");
    expect(threatLabel(1)).toBe("Severe");
  });

  it("outside addresses always come from the documentation ranges (RFC 5737)", () => {
    const rng = mulberry32(2);
    for (let i = 0; i < 200; i++) expect(rollContext(rng).ip).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$/);
  });

  it("difficulty ramps up and respects its caps", () => {
    const first = shiftConfig(1);
    const late = shiftConfig(30);
    expect(first.decoyChance).toBe(0);
    expect(late.rate).toBeGreaterThan(first.rate);
    expect(late.rate).toBeLessThanOrEqual(3.2);
    expect(late.concurrent).toBe(3);
    expect(late.incidents).toBe(9);
    expect(late.stageGap).toBeGreaterThanOrEqual(6.5 * 0.55);
    expect(late.pool.length).toBe(SCENARIOS.length);
    expect(shiftConfig(1, { ...NO_MODS, coffee: 1 }).rate).toBeLessThan(first.rate);
  });

  it("upgrade offers are distinct and skip one time picks already owned", () => {
    const offer = offerUpgrades(mulberry32(3), { ...NO_MODS, playbook: true, intel: true }, 5);
    expect(new Set(offer.map((u) => u.id)).size).toBe(offer.length);
    expect(offer.map((u) => u.id)).not.toContain("playbook");
    expect(offer.map((u) => u.id)).not.toContain("analyst"); // Already at max integrity.
  });

  it("the log clock starts at 22:00 and rolls past midnight", () => {
    expect(logClock(0)).toBe("22:00:00");
    expect(logClock((2 * 3600) / 7)).toBe("00:00:00");
  });
});

describe("simulation", () => {
  it("a perfect analyst clears five shifts without a breach", () => {
    for (const seed of [11, 22, 33]) {
      const rng = mulberry32(seed);
      const w = newWorld(rng);
      for (let shift = 1; shift <= 5; shift++) {
        run(w, 400, rng, perfect);
        expect(w.shiftOver).toBe(true);
        expect(w.stats.breached).toBe(0);
        startShift(w, shift + 1, rng);
      }
      expect(w.stats.contained).toBe(3 + 4 + 5 + 6 + 7);
      expect(w.stats.wrongResponses).toBe(0);
      expect(meanTimeToContain(w)).toMatch(/\d+s$/);
    }
  });

  it("an idle player gets breached and eventually loses", () => {
    const rng = mulberry32(5);
    const w = newWorld(rng);
    let shift = 1;
    while (!w.gameOver && shift < 10) {
      run(w, 400, rng);
      if (w.shiftOver) startShift(w, ++shift, rng);
    }
    expect(w.gameOver).toBe(true);
    expect(w.stats.breached).toBeGreaterThanOrEqual(3);
  });

  it("the feed never grows past its limit", () => {
    const rng = mulberry32(6);
    const w = newWorld(rng);
    run(w, 120, rng, (world) => expect(world.lines.length).toBeLessThanOrEqual(maxLines(world.mods)));
  });

  it("flagging normal traffic costs points, resets the combo, and erodes trust", () => {
    const rng = mulberry32(7);
    const w = newWorld(rng);
    w.score = 1000;
    w.combo = 3;
    const normal = w.lines.filter((l) => l.incident < 0).slice(0, trustLimit(w.mods));
    flagLine(w, normal[0]!.id);
    expect(w.score).toBe(920);
    expect(w.combo).toBe(0);
    for (const l of normal.slice(1)) flagLine(w, l.id);
    expect(w.integrity).toBe(2);
    // Flagging the same line twice does nothing.
    const before = w.score;
    flagLine(w, normal[0]!.id);
    expect(w.score).toBe(before);
  });

  it("containment needs evidence, and the playbook lowers the bar", () => {
    const rng = mulberry32(8);
    const w = newWorld(rng);
    run(w, 60, rng, (world) => {
      const inc = world.incidents[0];
      if (!inc) return;
      const line = world.lines.find((l) => l.incident === inc.id && !l.mark);
      if (line && !inc.flagged.some(Boolean)) flagLine(world, line.id);
    });
    const inc = w.incidents[0]!;
    expect(canContain(w, inc)).toBe(false);
    applyUpgrade(w, "playbook");
    if (inc.state === "active") expect(canContain(w, inc)).toBe(true);
  });

  it("freeze stops the clock for its duration and uses a charge", () => {
    const rng = mulberry32(9);
    const w = newWorld(rng);
    run(w, 2, rng);
    const t = w.time;
    freezeFeed(w);
    expect(w.freezes).toBe(1);
    run(w, FREEZE_SECONDS - 0.1, rng);
    expect(w.time).toBe(t);
    run(w, 0.5, rng);
    expect(w.time).toBeGreaterThan(t);
  });

  it("a wrong response costs points and hurries the attacker; the right one contains", () => {
    const rng = mulberry32(12);
    const w = newWorld(rng);
    applyUpgrade(w, "playbook");
    // Step until the first incident has its evidence, flagging its lines as they appear.
    while (!(w.incidents[0] && canContain(w, w.incidents[0]))) {
      step(w, 1 / 60, rng);
      const first = w.incidents[0];
      if (first) for (const l of w.lines) if (l.incident === first.id) flagLine(w, l.id);
    }
    const inc = w.incidents[0]!;
    expect(canContain(w, inc)).toBe(true);
    const wrong = ACTIONS.find((a) => !inc.scenario.stops.includes(a))!;
    w.score = 1000;
    inc.due = w.time + 30;
    respond(w, inc.id, wrong);
    expect(w.score).toBe(1000 - WRONG_RESPONSE_COST);
    expect(inc.state).toBe("active");
    expect(inc.due).toBeLessThanOrEqual(w.time + 1);
    respond(w, inc.id, wrong); // Trying the same thing twice does nothing.
    expect(w.score).toBe(1000 - WRONG_RESPONSE_COST);
    respond(w, inc.id, inc.scenario.stops[0]!);
    expect(inc.state).toBe("contained");
    expect(w.stats.wrongResponses).toBe(1);
  });

  it("history keeps lines that scrolled off the feed, up to its limit", () => {
    const rng = mulberry32(13);
    const w = newWorld(rng);
    run(w, 400, rng, perfect);
    expect(w.history.length).toBeGreaterThan(w.lines.length);
    expect(w.history.length).toBeLessThanOrEqual(HISTORY_LIMIT + 50);
    expect(w.eps.some((n) => n > 0)).toBe(true);
    // A line that left the live feed can still be flagged from a search result.
    const old = w.history.find((l) => !w.lines.includes(l) && !l.mark)!;
    const before = w.stats.falsePositives + w.stats.hits;
    w.shiftOver = false;
    flagLine(w, old.id);
    expect(w.stats.falsePositives + w.stats.hits).toBe(before + 1);
  });
});
