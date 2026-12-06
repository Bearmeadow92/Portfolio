/**
 * @file Signal Hunt simulation: the World, the per-frame step, and the player's actions.
 *
 * No React and no DOM in here, so the whole game can run inside a unit test. The
 * component calls `step(world, dt)` every animation frame and re-renders the feed when
 * `world.version` changes.
 *
 * The life of one incident:
 *   1. spawnIncident picks a scenario that is unlocked and rolls its context (an
 *      address, a workstation, a user).
 *   2. Its stages are queued with a due time. Whenever the feed is ready for a new line
 *      and an incident line is due, that line goes out instead of noise.
 *   3. The player flags lines. Each correct flag marks that stage as evidence.
 *   4. With enough evidence the player can contain it: big points, more if it is early.
 *   5. If the last stage (the impact) is ever logged, the attack succeeded: a breach.
 *
 * Complexity: each frame is O(active incidents + lines emitted), and the feed never
 * holds more than 18 lines, so every operation here is effectively constant time.
 */
import {
  MAX_INTEGRITY, NO_MODS, cleanShiftBonus, containPoints, evidenceNeeded, falsePositiveCost, fill, flagPoints,
  logClock, pickWith, rollContext, shiftConfig, trustLimit, DECOYS, NOISE,
  type Context, type Mods, type Rng, type ScenarioDef, type ShiftConfig, type UpgradeId,
} from "./rules";

/** One log line in the feed. */
export interface Line {
  id: number;
  clock: string;
  src: string;
  svc: string;
  msg: string;
  /** Id of the incident that wrote it, or -1 for normal traffic. */
  incident: number;
  /** Which stage of that incident, or -1. */
  stage: number;
  /** True for an incident's final stage: logging it means the attack succeeded. */
  impact: boolean;
  /** For decoys: why the line is actually fine. Null for everything else. */
  decoyWhy: string | null;
  /** Marked by the Threat intel upgrade. */
  intel: boolean;
  /** What happened to the line: flagged correctly, flagged wrongly, or a breach. */
  mark: "hit" | "miss" | "breach" | null;
}

export interface Incident {
  id: number;
  /** 1, 2, 3... within the run, for the card title. */
  number: number;
  scenario: ScenarioDef;
  ctx: Context;
  /** The stage currently being logged. */
  stage: number;
  /** Lines still to come for the current stage. */
  repeatLeft: number;
  /** Stages that have logged at least one line. */
  started: number;
  /** Simulation time when the next line is due. */
  due: number;
  /** One entry per stage: has the player flagged a line from it? */
  flagged: boolean[];
  state: "active" | "contained" | "breached";
  /** When it was resolved, so the card can linger for a moment. */
  resolvedAt: number;
  intel: boolean;
}

export type GameEventKind = "hit" | "miss" | "contain" | "breach" | "trust" | "freeze" | "shift" | "over";

export interface GameEvent {
  kind: GameEventKind;
  text: string;
}

export interface World {
  /** Simulation seconds. Stops while the feed is frozen. */
  time: number;
  shift: number;
  cfg: ShiftConfig;
  mods: Mods;
  lines: Line[];
  incidents: Incident[];
  nextId: number;
  incidentCount: number;
  spawned: number;
  nextSpawnAt: number;
  nextLineAt: number;
  /** Time the shift wraps up, once its last incident is resolved. */
  endAt: number | null;
  score: number;
  combo: number;
  integrity: number;
  freezes: number;
  /** Seconds of freeze left. */
  frozen: number;
  falsePositivesThisShift: number;
  breachesThisShift: number;
  shiftOver: boolean;
  gameOver: boolean;
  stats: { hits: number; falsePositives: number; contained: number; breached: number; bestCombo: number };
  /** Things that just happened, drained by the component for sounds and the status line. */
  events: GameEvent[];
  /** Bumped whenever something visible changes, so React re-renders only then. */
  version: number;
}

/** Most lines the feed keeps on screen. */
export const maxLines = (mods: Mods) => (mods.retention ? 18 : 14);

/** How long Freeze holds the feed, in seconds. */
export const FREEZE_SECONDS = 5;

/** A brand new run: shift 1, three integrity, two freezes. */
export function newWorld(rng: Rng = Math.random): World {
  const w: World = {
    time: 0, shift: 0, cfg: shiftConfig(1), mods: { ...NO_MODS }, lines: [], incidents: [],
    nextId: 1, incidentCount: 0, spawned: 0, nextSpawnAt: 0, nextLineAt: 0, endAt: null,
    score: 0, combo: 0, integrity: 3, freezes: 2, frozen: 0,
    falsePositivesThisShift: 0, breachesThisShift: 0, shiftOver: false, gameOver: false,
    stats: { hits: 0, falsePositives: 0, contained: 0, breached: 0, bestCombo: 0 },
    events: [], version: 0,
  };
  startShift(w, 1, rng);
  return w;
}

/**
 * Sets up the next shift: new difficulty, empty incident list, a fresh feed.
 * The score, integrity, freezes, and upgrades carry over.
 */
export function startShift(w: World, shift: number, rng: Rng = Math.random) {
  w.shift = shift;
  w.cfg = shiftConfig(shift, w.mods);
  w.incidents = [];
  w.lines = [];
  w.spawned = 0;
  w.nextSpawnAt = w.time + 3; // A few seconds of calm traffic to read before the first attack.
  w.nextLineAt = w.time;
  w.endAt = null;
  w.falsePositivesThisShift = 0;
  w.breachesThisShift = 0;
  w.shiftOver = false;
  // Pre-fill the feed with calm traffic so the screen is never empty.
  // Their timestamps are backdated a little each, as if the feed was already running.
  for (let i = 0; i < 6; i++) {
    const line = backgroundLine(w, rng);
    line.clock = logClock(w.time - (6 - i) * 0.8);
    pushLine(w, line);
  }
  w.version++;
}

/** Applies an upgrade picked between shifts. */
export function applyUpgrade(w: World, id: UpgradeId) {
  if (id === "coffee") w.mods.coffee++;
  else if (id === "freeze") w.freezes += 2;
  else if (id === "analyst") w.integrity = Math.min(MAX_INTEGRITY, w.integrity + 1);
  else w.mods[id] = true;
  w.version++;
}

/* -------------------------------------------------------------------------- */
/*                                  The step                                  */
/* -------------------------------------------------------------------------- */

/**
 * Advances the game by dt seconds.
 *
 * Pseudocode:
 *   over, or between shifts?  -> do nothing
 *   frozen?                   -> count the freeze down; time itself does not move
 *   time += dt
 *   room for another incident and its spawn time has come? -> spawn one
 *   while the next feed line is due:
 *     an incident line is due?  -> log it (and if it was the impact, that is a breach)
 *     otherwise                 -> log a decoy (sometimes) or routine noise
 *   every incident spawned and none still active? -> end the shift after a short pause
 */
export function step(w: World, dt: number, rng: Rng = Math.random) {
  if (w.gameOver || w.shiftOver) return;
  if (w.frozen > 0) {
    w.frozen = Math.max(0, w.frozen - dt);
    if (w.frozen === 0) w.version++;
    return;
  }
  w.time += dt;

  const active = w.incidents.filter((i) => i.state === "active").length;
  if (w.spawned < w.cfg.incidents && active < w.cfg.concurrent && w.time >= w.nextSpawnAt) {
    spawnIncident(w, rng);
    w.nextSpawnAt = w.time + 4 + rng() * 4;
  }

  // The feed. A while loop, so a slow frame catches up instead of falling behind.
  while (w.time >= w.nextLineAt && !w.gameOver) {
    const due = nextDueIncident(w);
    pushLine(w, due ? incidentLine(w, due, rng) : backgroundLine(w, rng));
    // Jitter the gap between lines so the feed feels organic, not metronomic.
    w.nextLineAt += (0.7 + rng() * 0.6) / w.cfg.rate;
  }

  if (w.spawned === w.cfg.incidents && !w.incidents.some((i) => i.state === "active")) {
    w.endAt ??= w.time + 2.5;
    if (w.time >= w.endAt) endShift(w);
  }
}

/** The active incident whose next line is overdue the longest, if any. */
function nextDueIncident(w: World): Incident | undefined {
  let best: Incident | undefined;
  for (const inc of w.incidents) {
    if (inc.state === "active" && inc.due <= w.time && (!best || inc.due < best.due)) best = inc;
  }
  return best;
}

/**
 * Starts a new incident. Prefers a scenario that is not already running, so two
 * identical attacks rarely overlap and confuse each other.
 */
function spawnIncident(w: World, rng: Rng) {
  const running = new Set(w.incidents.filter((i) => i.state === "active").map((i) => i.scenario.id));
  const fresh = w.cfg.pool.filter((s) => !running.has(s.id));
  const scenario = pickWith(rng, fresh.length ? fresh : w.cfg.pool);
  w.spawned++;
  w.incidents.push({
    id: w.nextId++,
    number: ++w.incidentCount,
    scenario,
    ctx: rollContext(rng),
    stage: 0,
    repeatLeft: scenario.stages[0]!.repeat ?? 1,
    started: 0,
    due: w.time + 0.5,
    flagged: scenario.stages.map(() => false),
    state: "active",
    resolvedAt: 0,
    intel: w.mods.intel && scenario.source === "ip" && rng() < 0.75,
  });
}

/**
 * Writes the incident's next line and schedules the one after.
 * Pseudocode:
 *   build the line from the current stage's template
 *   first line of this stage? count the stage as started
 *   more lines left in this stage? -> next one in about a second
 *   otherwise move to the next stage -> due one stage gap from now
 *   was this the impact stage? -> breach
 */
function incidentLine(w: World, inc: Incident, rng: Rng): Line {
  const def = inc.scenario.stages[inc.stage]!;
  const impact = inc.stage === inc.scenario.stages.length - 1;
  const line = makeLine(w, inc.ctx[inc.scenario.source], def.svc, fill(def.msg, inc.ctx, rng), inc.id, inc.stage, impact, null, inc.intel);
  if (inc.repeatLeft === (def.repeat ?? 1)) inc.started++;
  inc.repeatLeft--;
  if (inc.repeatLeft > 0) {
    inc.due = w.time + 0.9 + rng() * 0.6;
  } else if (!impact) {
    inc.stage++;
    inc.repeatLeft = inc.scenario.stages[inc.stage]!.repeat ?? 1;
    inc.due = w.time + w.cfg.stageGap * (0.85 + rng() * 0.3);
  }
  if (impact) {
    line.mark = "breach";
    breach(w, inc);
  }
  return line;
}

/** A decoy or a routine line, with a throwaway context for its placeholders. */
function backgroundLine(w: World, rng: Rng): Line {
  const ctx = rollContext(rng);
  if (rng() < w.cfg.decoyChance) {
    const d = pickWith(rng, DECOYS);
    return makeLine(w, fill(d.src, ctx, rng), d.svc, fill(d.msg, ctx, rng), -1, -1, false, d.why, false);
  }
  const n = pickWith(rng, NOISE);
  return makeLine(w, fill(n.src, ctx, rng), n.svc, fill(n.msg, ctx, rng), -1, -1, false, null, false);
}

function makeLine(w: World, src: string, svc: string, msg: string, incident: number, stage: number, impact: boolean, decoyWhy: string | null, intel: boolean): Line {
  return { id: w.nextId++, clock: logClock(w.time), src, svc, msg, incident, stage, impact, decoyWhy, intel, mark: null };
}

/** Adds a line at the bottom and drops the oldest off the top (like `tail -f`). */
function pushLine(w: World, line: Line) {
  w.lines.push(line);
  // shift() is O(n), but n is at most 18, so this is cheaper than a ring buffer's bookkeeping.
  while (w.lines.length > maxLines(w.mods)) w.lines.shift();
  w.version++;
}

/** The attack reached its final stage. */
function breach(w: World, inc: Incident) {
  inc.state = "breached";
  inc.resolvedAt = w.time;
  w.integrity--;
  w.combo = 0;
  w.breachesThisShift++;
  w.stats.breached++;
  w.events.push({ kind: "breach", text: `Breach: ${inc.scenario.name}. ${inc.scenario.defense}` });
  if (w.integrity <= 0) gameOver(w);
}

function endShift(w: World) {
  w.shiftOver = true;
  if (w.breachesThisShift === 0) {
    w.score += cleanShiftBonus(w.shift);
    w.events.push({ kind: "shift", text: `Clean shift! +${cleanShiftBonus(w.shift)}` });
  } else {
    w.events.push({ kind: "shift", text: `Shift ${w.shift} complete.` });
  }
  w.version++;
}

function gameOver(w: World) {
  w.gameOver = true;
  w.events.push({ kind: "over", text: "The network is compromised. Shift over." });
  w.version++;
}

/* -------------------------------------------------------------------------- */
/*                               Player actions                               */
/* -------------------------------------------------------------------------- */

/** How many different stages of an incident the player has flagged. */
export const evidenceOf = (inc: Incident) => inc.flagged.filter(Boolean).length;

/** True when the incident has enough evidence to be contained. */
export const canContain = (w: World, inc: Incident) => inc.state === "active" && evidenceOf(inc) >= evidenceNeeded(w.mods);

/**
 * The player flags a line as suspicious.
 *
 * Pseudocode:
 *   already marked, or the game is not running? -> ignore
 *   the line belongs to an attack -> correct: points (bigger with a combo), combo + 1,
 *                                    and that stage now counts as evidence
 *   the line is normal            -> false positive: lose points, combo resets, and too
 *                                    many in one shift costs a point of integrity
 */
export function flagLine(w: World, lineId: number) {
  if (w.gameOver || w.shiftOver) return;
  const line = w.lines.find((l) => l.id === lineId);
  if (!line || line.mark) return;

  if (line.incident >= 0) {
    const inc = w.incidents.find((i) => i.id === line.incident);
    line.mark = "hit";
    w.stats.hits++;
    if (inc?.state === "active") {
      const gained = flagPoints(w.combo);
      w.score += gained;
      w.combo++;
      w.stats.bestCombo = Math.max(w.stats.bestCombo, w.combo);
      const fresh = !inc.flagged[line.stage];
      inc.flagged[line.stage] = true;
      const label = inc.scenario.stages[line.stage]!.label;
      const ready = canContain(w, inc) ? " Ready to contain." : "";
      w.events.push({ kind: "hit", text: `+${gained} ${fresh ? `Evidence: ${label} (incident #${inc.number}).` : "Good catch."}${ready}` });
    }
  } else {
    line.mark = "miss";
    const cost = falsePositiveCost(w.mods);
    w.score = Math.max(0, w.score - cost);
    w.combo = 0;
    w.stats.falsePositives++;
    w.falsePositivesThisShift++;
    w.events.push({ kind: "miss", text: `-${cost} False positive. ${line.decoyWhy ?? "That was routine traffic."}` });
    if (w.falsePositivesThisShift >= trustLimit(w.mods)) {
      w.falsePositivesThisShift = 0;
      w.integrity--;
      w.events.push({ kind: "trust", text: "Too many false alarms. The team stops trusting the alerts (-1 integrity)." });
      if (w.integrity <= 0) gameOver(w);
    }
  }
  w.version++;
}

/**
 * The player contains an incident (blocks the IP, isolates the host, or disables the
 * account). Only allowed with enough evidence. Earlier containment scores more.
 */
export function containIncident(w: World, incidentId: number) {
  const inc = w.incidents.find((i) => i.id === incidentId);
  if (!inc || !canContain(w, inc) || w.gameOver || w.shiftOver) return;
  inc.state = "contained";
  inc.resolvedAt = w.time;
  const stagesLeft = inc.scenario.stages.length - inc.started;
  const gained = containPoints(stagesLeft, w.shift);
  w.score += gained;
  w.stats.contained++;
  w.events.push({ kind: "contain", text: `+${gained} Contained: ${inc.scenario.name}. ${inc.scenario.defense}` });
  w.version++;
}

/** Spends a freeze charge to hold the feed for a few seconds. */
export function freezeFeed(w: World) {
  if (w.freezes <= 0 || w.frozen > 0 || w.gameOver || w.shiftOver) return;
  w.freezes--;
  w.frozen = FREEZE_SECONDS;
  w.events.push({ kind: "freeze", text: `Feed frozen for ${FREEZE_SECONDS} seconds. Read carefully.` });
  w.version++;
}

