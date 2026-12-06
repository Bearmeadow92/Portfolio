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
 * Responding: once there is enough evidence the player picks one of four responses.
 * Only some responses stop a given attack (you cannot block the IP of an insider). A
 * wrong pick costs points and time: the attacker's next move comes sooner.
 *
 * Complexity: each frame is O(active incidents + lines emitted). The live feed holds at
 * most 18 lines and the searchable history at most 500, so a search is a single O(500)
 * pass, which is nothing at 60 frames a second (and React only searches when it renders).
 */
import {
  MAX_INTEGRITY, NO_MODS, WRONG_RESPONSE_COST, cleanShiftBonus, containPoints, evidenceNeeded, falsePositiveCost, fill,
  flagPoints, lineValues, logClock, logDuration, pickWith, rollContext, shiftConfig, trustLimit, DECOYS, NOISE,
  type Action, type Context, type LogTemplate, type Mods, type Rng, type ScenarioDef, type Severity, type ShiftConfig,
  type UpgradeId,
} from "./rules";

/** One log line in the feed. */
export interface Line {
  id: number;
  clock: string;
  /** The machine that wrote the line, like web-01. */
  host: string;
  /** The process or log channel, like sshd[4120] or Security[4625]. */
  proc: string;
  sev: Severity;
  /** The entity the line is about (an address, a machine, or a user). Pivots search this. */
  src: string;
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
  /** Responses already tried that did not work. */
  tried: Action[];
  /** When its first line was logged, for mean time to contain. -1 until then. */
  firstSeen: number;
}

export type GameEventKind = "hit" | "miss" | "wrong" | "contain" | "breach" | "trust" | "freeze" | "shift" | "over";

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
  /** The live feed: the newest lines, like `tail -f`. */
  lines: Line[];
  /** Every line of this shift (newest last, capped), for the search bar. */
  history: Line[];
  /** Lines logged per 2 second bucket, oldest first, for the dashboard graph. */
  eps: number[];
  /** When the current eps bucket started. */
  epsAt: number;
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
  stats: {
    hits: number; falsePositives: number; contained: number; breached: number; bestCombo: number;
    wrongResponses: number;
    /** Sum of first sighting to containment, in sim seconds. Mean = this / contained. */
    containTime: number;
  };
  /** Things that just happened, drained by the component for sounds and the status line. */
  events: GameEvent[];
  /** Bumped whenever something visible changes, so React re-renders only then. */
  version: number;
}

/** Most lines the feed keeps on screen. */
export const maxLines = (mods: Mods) => (mods.retention ? 18 : 14);

/** How long Freeze holds the feed, in seconds. */
export const FREEZE_SECONDS = 5;

/** Most lines the search history keeps. */
export const HISTORY_LIMIT = 500;

/** Width of one bar on the events graph, in sim seconds, and how many bars it shows. */
export const EPS_BUCKET = 2;
export const EPS_BARS = 30;

/** Mean time to contain in log time ("1m 12s"), or a dash before the first containment. */
export const meanTimeToContain = (w: World) => (w.stats.contained ? logDuration(w.stats.containTime / w.stats.contained) : "-");

/** A brand new run: shift 1, three integrity, two freezes. */
export function newWorld(rng: Rng = Math.random): World {
  const w: World = {
    time: 0, shift: 0, cfg: shiftConfig(1), mods: { ...NO_MODS }, lines: [], history: [], eps: [], epsAt: 0, incidents: [],
    nextId: 1, incidentCount: 0, spawned: 0, nextSpawnAt: 0, nextLineAt: 0, endAt: null,
    score: 0, combo: 0, integrity: 3, freezes: 2, frozen: 0,
    falsePositivesThisShift: 0, breachesThisShift: 0, shiftOver: false, gameOver: false,
    stats: { hits: 0, falsePositives: 0, contained: 0, breached: 0, bestCombo: 0, wrongResponses: 0, containTime: 0 },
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
  w.history = [];
  w.eps = [];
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
  // Start the events graph after the pre-fill, so those backdated lines do not spike it.
  w.eps = new Array(EPS_BARS).fill(0);
  w.epsAt = w.time;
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

  // Roll the events graph forward one bar every EPS_BUCKET seconds.
  while (w.time >= w.epsAt + EPS_BUCKET) {
    w.epsAt += EPS_BUCKET;
    w.eps.push(0);
    if (w.eps.length > EPS_BARS) w.eps.shift();
  }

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
 * Starts a new incident. Prefers a scenario the shift has not shown yet, so every
 * shift mixes its attacks, and never doubles up one that is already running if it can help it.
 */
function spawnIncident(w: World, rng: Rng) {
  // Variety first: an attack not yet seen this shift, then one not running right now,
  // then anything. O(pool + incidents), both tiny.
  const running = new Set(w.incidents.filter((i) => i.state === "active").map((i) => i.scenario.id));
  const seen = new Set(w.incidents.map((i) => i.scenario.id));
  const unseen = w.cfg.pool.filter((s) => !seen.has(s.id));
  const idle = w.cfg.pool.filter((s) => !running.has(s.id));
  const scenario = pickWith(rng, unseen.length ? unseen : idle.length ? idle : w.cfg.pool);
  // A context of its own, with the scenario's fixed values (bastion-01, root) on top.
  const ctx: Context = { ...rollContext(rng), ...scenario.fixed };
  w.spawned++;
  w.incidents.push({
    id: w.nextId++,
    number: ++w.incidentCount,
    scenario,
    ctx,
    stage: 0,
    repeatLeft: scenario.stages[0]!.repeat ?? 1,
    started: 0,
    due: w.time + 0.5,
    flagged: scenario.stages.map(() => false),
    state: "active",
    resolvedAt: 0,
    intel: w.mods.intel && scenario.source === "ip" && rng() < 0.75,
    tried: [],
    firstSeen: -1,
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
  // Fresh texture (port, pid) for every line, but the same attacker, host, and user.
  const ctx = { ...inc.ctx, ...lineValues(rng) };
  const line = makeLine(w, def, ctx, inc.ctx[inc.scenario.source], inc.id, inc.stage, impact, null, inc.intel);
  if (inc.firstSeen < 0) inc.firstSeen = w.time;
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
    return makeLine(w, d, ctx, fill(d.src, ctx), -1, -1, false, d.why, false);
  }
  const n = pickWith(rng, NOISE);
  return makeLine(w, n, ctx, fill(n.src, ctx), -1, -1, false, null, false);
}

/** Builds a line from a template. Every field is filled from the same context, so they agree. */
function makeLine(w: World, t: LogTemplate, ctx: Context, src: string, incident: number, stage: number, impact: boolean, decoyWhy: string | null, intel: boolean): Line {
  return {
    id: w.nextId++, clock: logClock(w.time), host: fill(t.host, ctx), proc: fill(t.proc, ctx), sev: t.sev, src,
    msg: fill(t.msg, ctx), incident, stage, impact, decoyWhy, intel, mark: null,
  };
}

/**
 * Adds a line at the bottom of the live feed and drops the oldest off the top (like
 * `tail -f`). The line is also kept in the shift's history so search can still find it.
 */
function pushLine(w: World, line: Line) {
  w.lines.push(line);
  w.history.push(line);
  // shift() is O(n), but n is at most 18 here, so it beats a ring buffer's bookkeeping.
  while (w.lines.length > maxLines(w.mods)) w.lines.shift();
  // History trims in one splice once it overflows by 50, so the O(n) copy is rare.
  if (w.history.length > HISTORY_LIMIT + 50) w.history.splice(0, w.history.length - HISTORY_LIMIT);
  if (w.eps.length) w.eps[w.eps.length - 1]!++;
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
  // Search results can be flagged too, so look in the whole history, newest first.
  const line = findLine(w, lineId);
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
      const ready = canContain(w, inc) ? " Ready to respond." : "";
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

/** Finds a line by id, searching from the newest (the likeliest to be clicked). */
function findLine(w: World, id: number): Line | undefined {
  for (let i = w.history.length - 1; i >= 0; i--) if (w.history[i]!.id === id) return w.history[i];
  return undefined;
}

/**
 * The player responds to an incident. Needs enough evidence first.
 *
 * Pseudocode:
 *   not enough evidence, already tried, or not running? -> ignore
 *   the response stops this attack -> contained: points (more if early), and the time it
 *                                     took counts toward mean time to contain
 *   it does not                    -> points lost, combo reset, and the attacker's next
 *                                     move arrives within a second
 */
export function respond(w: World, incidentId: number, action: Action) {
  const inc = w.incidents.find((i) => i.id === incidentId);
  if (!inc || !canContain(w, inc) || inc.tried.includes(action) || w.gameOver || w.shiftOver) return;
  if (inc.scenario.stops.includes(action)) {
    inc.state = "contained";
    inc.resolvedAt = w.time;
    const stagesLeft = inc.scenario.stages.length - inc.started;
    const gained = containPoints(stagesLeft, w.shift);
    w.score += gained;
    w.stats.contained++;
    w.stats.containTime += w.time - Math.max(0, inc.firstSeen);
    w.events.push({ kind: "contain", text: `+${gained} ${action}: contained ${inc.scenario.name}. ${inc.scenario.defense}` });
  } else {
    inc.tried.push(action);
    w.score = Math.max(0, w.score - WRONG_RESPONSE_COST);
    w.combo = 0;
    w.stats.wrongResponses++;
    inc.due = Math.min(inc.due, w.time + 1);
    w.events.push({ kind: "wrong", text: `-${WRONG_RESPONSE_COST} ${action} did not stop it. ${inc.scenario.wrongWhy}` });
  }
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

