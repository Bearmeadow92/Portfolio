/**
 * @file SIGNAL HUNT
 *
 * A SOC analyst game. Server logs stream past during a night shift; most of it is
 * routine, but real attacks are hidden inside, unfolding one stage at a time. Flag the
 * suspicious lines, connect them into an incident, and contain it before the final
 * stage (the breach) is logged.
 *
 * Files:
 * - signalhunt/rules.ts  Scenarios, noise, decoys, shift scaling, upgrades. Pure data.
 * - signalhunt/sim.ts    The World and step(). No React, no DOM, unit tested.
 * - this file            React: the feed, incident cards, phases, keyboard, and sound.
 *
 * Unlike the canvas games, the feed is plain DOM: every log line is a real <button>,
 * so the whole game works with a keyboard and the text is crisp at any size. The
 * simulation still runs in a requestAnimationFrame loop, but React only re-renders when
 * `world.version` changes (a new line, a flag), not on every frame.
 */
import { useReducer, useRef, useState, useEffect } from "react";
import { sfx } from "../lib/sound";
import { useHighScore } from "../hooks/useHighScore";
import { GameOverlay, type Phase } from "./GameOverlay";
import { useGameLoop, usePauseOnHide } from "./engine";
import { MAX_INTEGRITY, evidenceNeeded, logClock, newThreats, offerUpgrades, type UpgradeDef } from "./signalhunt/rules";
import { applyUpgrade, canContain, containIncident, evidenceOf, flagLine, freezeFeed, newWorld, startShift, step, type GameEvent, type Incident, type Line, type World } from "./signalhunt/sim";

/** Seconds a resolved incident card stays on screen before it clears away. */
const CARD_LINGER = 6;

/** Tailwind classes for each kind of status message. */
const TONE: Record<GameEvent["kind"], string> = {
  hit: "text-good", contain: "text-good", shift: "text-good",
  miss: "text-warn", freeze: "text-accent-2",
  breach: "text-bad", trust: "text-bad", over: "text-bad",
};

/** Sound for each event. */
const SOUND: Record<GameEvent["kind"], () => void> = {
  hit: sfx.hit, miss: sfx.zap, contain: sfx.power, breach: sfx.bad,
  trust: sfx.bad, freeze: sfx.click, shift: sfx.win, over: sfx.lose,
};

/**
 * Pseudocode:
 *   menu     -> how to play, Start
 *   playing  -> every frame: step(world, dt)
 *               new events? play their sounds and show the latest in the status line
 *               world changed? re-render the feed and cards
 *               shift over -> intermission; out of integrity -> game over
 *   input    -> click a line: flag it; click Contain on a card: contain that incident
 *               F: freeze the feed; 1 to 3: contain a card; P: pause
 *   between  -> debrief of the shift, what is new next shift, pick 1 of 3 upgrades
 *   over     -> save the high score and show the run's stats
 */
export default function SignalHunt() {
  const world = useRef<World>(newWorld());
  const [phase, setPhase] = useState<Phase>("menu");
  const [status, setStatus] = useState<GameEvent | null>(null);
  const [offers, setOffers] = useState<UpgradeDef[]>([]);
  const [record, setRecord] = useState(false);
  /** The source the pointer is over, so lines from the same source light up together. */
  const [hoverSrc, setHoverSrc] = useState<string | null>(null);
  // A render trigger: the world lives in a ref, so React needs a nudge when it changes.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const seenVersion = useRef(-1);
  const { best, submit } = useHighScore("signalhunt");

  const w = world.current;

  const start = () => {
    world.current = newWorld();
    seenVersion.current = -1;
    setStatus({ kind: "freeze", text: "Shift 1 started. Watch the feed." });
    setRecord(false);
    setPhase("playing");
    sfx.click();
  };

  useGameLoop((dt) => {
    const cur = world.current;
    step(cur, dt);
    // Drain this frame's events: a sound for each, and the newest goes in the status line.
    if (cur.events.length) {
      const events = cur.events.splice(0);
      events.forEach((e) => SOUND[e.kind]());
      setStatus(events[events.length - 1]!);
    }
    if (cur.version !== seenVersion.current) {
      seenVersion.current = cur.version;
      rerender();
    }
    if (cur.gameOver) {
      setRecord(submit(cur.score));
      setPhase("over");
    } else if (cur.shiftOver) {
      setOffers(offerUpgrades(Math.random, cur.mods, cur.integrity));
      setPhase("intermission");
    }
  }, phase === "playing");

  usePauseOnHide(() => setPhase((ph) => (ph === "playing" ? "paused" : ph)));

  /** Takes an upgrade and starts the next shift. */
  const choose = (upgrade: UpgradeDef) => {
    applyUpgrade(w, upgrade.id);
    startShift(w, w.shift + 1);
    setStatus({ kind: "freeze", text: `${upgrade.name} added. Shift ${w.shift} started.` });
    setPhase("playing");
    sfx.click();
  };

  const flag = (line: Line) => phase === "playing" && flagLine(w, line.id);
  const contain = (inc: Incident) => phase === "playing" && containIncident(w, inc.id);

  const cards = visibleCards(w);

  // Keyboard: F freezes, 1 to 3 contain the matching card, P pauses. Escape is left
  // alone because it closes the game window.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toUpperCase();
      if (key === "P") {
        setPhase((ph) => (ph === "playing" ? "paused" : ph === "paused" ? "playing" : ph));
        return;
      }
      if (phase !== "playing") return;
      if (key === "F") freezeFeed(world.current);
      else if (key >= "1" && key <= "3") {
        // Read the cards fresh from the world, so this listener never holds a stale list.
        const inc = visibleCards(world.current)[Number(key) - 1];
        if (inc) containIncident(world.current, inc.id);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  const accuracy = w.stats.hits + w.stats.falsePositives === 0 ? 100 : Math.round((100 * w.stats.hits) / (w.stats.hits + w.stats.falsePositives));
  const resolved = w.incidents.filter((i) => i.state !== "active").length;

  return (
    <div className="relative mx-auto w-full max-w-[900px] font-mono text-xs">
      {/* ------------------------------ HUD ------------------------------ */}
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-muted">
        <span>
          Shift <b className="text-text">{w.shift}</b> <span className="opacity-60">{logClock(w.time)}</span>
        </span>
        <span>Score <b className="text-accent">{w.score.toLocaleString()}</b></span>
        <span>Combo <b className="text-text">×{w.combo}</b></span>
        <span className="flex items-center gap-1" aria-label={`Integrity ${w.integrity} of ${MAX_INTEGRITY}`}>
          Integrity
          {Array.from({ length: MAX_INTEGRITY }, (_, i) => (
            <span key={i} className={`h-2.5 w-2.5 ${i < w.integrity ? "bg-good" : "border border-border"}`} />
          ))}
        </span>
        <span>
          Incidents <b className="text-text">{resolved}/{w.cfg.incidents}</b>
        </span>
        <span className="ml-auto flex gap-2">
          <button className="chip hover:border-accent-2 hover:text-accent-2 disabled:opacity-40" onClick={() => freezeFeed(w)} disabled={phase !== "playing" || w.freezes === 0 || w.frozen > 0} title="Hold the feed for 5 seconds (F)">
            Freeze ×{w.freezes}
          </button>
          <button className="chip" onClick={() => setPhase((ph) => (ph === "playing" ? "paused" : ph))} disabled={phase !== "playing"}>
            Pause
          </button>
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-[1fr_16rem]">
        {/* ------------------------------ Feed ------------------------------ */}
        <div className={`relative flex h-[22rem] flex-col justify-end overflow-hidden border bg-surface sm:h-[26rem] ${w.frozen > 0 ? "border-accent-2" : "border-border"}`}>
          {w.frozen > 0 && <span className="absolute right-2 top-2 z-10 bg-accent-2 px-2 py-0.5 text-bg">FROZEN</span>}
          <ol aria-label="Log feed">
            {w.lines.map((line) => (
              <li key={line.id} className="animate-[feed-in_0.25s_ease-out]">
                <button
                  onClick={() => flag(line)}
                  onPointerEnter={() => setHoverSrc(line.src)}
                  onPointerLeave={() => setHoverSrc(null)}
                  onFocus={() => setHoverSrc(line.src)}
                  onBlur={() => setHoverSrc(null)}
                  disabled={!!line.mark}
                  aria-label={`${line.clock} ${line.src} ${line.svc}: ${line.msg}${line.mark ? ` (${line.mark})` : ""}`}
                  className={`grid w-full grid-cols-[4.2rem_1fr] gap-x-2 border-l-2 px-2 py-[3px] text-left leading-snug sm:grid-cols-[4.2rem_8rem_3.2rem_1fr] ${rowClass(line, hoverSrc)}`}
                >
                  <span className="opacity-50">{line.clock}</span>
                  <span className="truncate">
                    {line.intel && <span className="text-accent-2" title="Known bad address (threat intel)">◆ </span>}
                    {line.src}
                  </span>
                  <span className="hidden opacity-60 sm:block">{line.svc}</span>
                  {/* On phones the message drops to its own full width row under the time and source. */}
                  <span className="col-span-2 sm:col-span-1">
                    {line.msg}
                    {line.mark && <span className="ml-2 text-[10px] font-bold">{MARK_TAG[line.mark]}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        {/* ---------------------------- Incidents ---------------------------- */}
        <div className="flex flex-col gap-2" aria-label="Incidents">
          <p className="label opacity-60">Incidents</p>
          {cards.length === 0 && <p className="border border-dashed border-border p-3 leading-relaxed text-muted">Flag a suspicious line and its incident opens here.</p>}
          {cards.map((inc, i) => (
            <IncidentCard key={inc.id} inc={inc} hotkey={i + 1} need={evidenceNeeded(w.mods)} ready={canContain(w, inc)} onContain={() => contain(inc)} />
          ))}
        </div>
      </div>

      <p className={`mt-3 min-h-[2.5em] leading-snug ${status ? TONE[status.kind] : "text-muted"}`} role="status" aria-live="polite">
        {status?.text}
      </p>

      {/* --------------------------- Between shifts --------------------------- */}
      {phase === "intermission" && <Debrief world={w} offers={offers} onChoose={choose} />}

      <GameOverlay
        phase={phase}
        title="Signal Hunt"
        tagline="Night shift in the security operations center. Find the attacks hiding in the logs before they land."
        controls={[
          "Click a log line to flag it as suspicious",
          "Flag two stages of an attack, then contain it",
          "Hover a line to light up its source everywhere",
          "Wrong flags cost points (and trust)",
          "F freezes the feed · 1-3 contain · P pauses",
        ]}
        score={w.score}
        best={best}
        isRecord={record}
        onStart={start}
        onResume={() => setPhase("playing")}
      >
        <dl className="mx-auto mt-4 grid max-w-xs grid-cols-2 gap-x-4 gap-y-1 text-left font-mono text-sm">
          <dt className="text-muted">Shift reached</dt>
          <dd>{w.shift}</dd>
          <dt className="text-muted">Contained</dt>
          <dd className="text-good">{w.stats.contained}</dd>
          <dt className="text-muted">Breaches</dt>
          <dd className="text-bad">{w.stats.breached}</dd>
          <dt className="text-muted">Accuracy</dt>
          <dd>{accuracy}%</dd>
          <dt className="text-muted">Best combo</dt>
          <dd>×{w.stats.bestCombo}</dd>
        </dl>
      </GameOverlay>
    </div>
  );
}

/**
 * Incident cards to show: ones the player has found (flagged at least once) plus anything
 * just resolved, so a breach you never noticed still shows what it was.
 */
function visibleCards(w: World): Incident[] {
  return w.incidents.filter(
    (i) => (i.state === "active" && i.flagged.some(Boolean)) || (i.state !== "active" && w.time - i.resolvedAt < CARD_LINGER),
  );
}

/** Short tags shown after a line once something has happened to it. */
const MARK_TAG: Record<NonNullable<Line["mark"]>, string> = { hit: "FLAGGED", miss: "FALSE POSITIVE", breach: "BREACH" };

/**
 * Row styling. Priority: what happened to the line, then the hover highlight.
 * Pseudocode: breach -> red; flagged -> yellow bar; false positive -> struck through;
 * same source as the hovered line -> lifted background; otherwise plain.
 */
function rowClass(line: Line, hoverSrc: string | null): string {
  if (line.mark === "breach") return "border-bad bg-bad/15 text-bad";
  if (line.mark === "hit") return "border-accent bg-accent/10 text-accent";
  if (line.mark === "miss") return "border-warn text-muted line-through decoration-warn/60";
  if (hoverSrc === line.src) return "border-accent-2 bg-surface-2 text-text";
  return "border-transparent text-text/85 hover:bg-surface-2";
}

/**
 * One incident: what to do about it, the kill chain so far, and the Contain button.
 * Stage chips: flagged = its label, logged but not found yet = "?", not reached = ".".
 */
function IncidentCard({ inc, hotkey, need, ready, onContain }: { inc: Incident; hotkey: number; need: number; ready: boolean; onContain: () => void }) {
  const target = inc.ctx[inc.scenario.source];
  const evidence = evidenceOf(inc);
  return (
    <div className={`border p-3 ${inc.state === "breached" ? "border-bad bg-bad/10" : inc.state === "contained" ? "border-good bg-good/10" : "border-accent"}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-bold text-text">Incident #{inc.number}</span>
        <span className="truncate text-muted">{target}</span>
      </div>
      {inc.state !== "active" && <p className={`mt-1 ${inc.state === "breached" ? "text-bad" : "text-good"}`}>{inc.state === "breached" ? "Breached" : "Contained"}: {inc.scenario.name}</p>}
      <ol className="mt-2 flex flex-wrap gap-1" aria-label="Kill chain">
        {inc.scenario.stages.map((s, i) => (
          <li key={s.label} className={`border px-1.5 py-0.5 text-[10px] ${inc.flagged[i] ? "border-accent text-accent" : i < inc.started ? "border-border text-muted" : "border-border/50 text-muted/40"}`}>
            {inc.flagged[i] ? s.label : i < inc.started ? "?" : "·"}
          </li>
        ))}
      </ol>
      {inc.state === "active" && (
        <button className="btn btn-primary mt-3 h-9 w-full px-2 text-[10px] disabled:opacity-40" onClick={onContain} disabled={!ready} title={ready ? `Shortcut: ${hotkey}` : `Flag ${need} different stages first`}>
          {ready ? `${inc.scenario.contain} [${hotkey}]` : `Evidence ${evidence}/${need}`}
        </button>
      )}
    </div>
  );
}

/** Between shifts: how it went, what is coming, and one upgrade to take with you. */
function Debrief({ world: w, offers, onChoose }: { world: World; offers: UpgradeDef[]; onChoose: (u: UpgradeDef) => void }) {
  const coming = newThreats(w.shift + 1);
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto bg-bg/95 p-4 font-sans text-sm">
      <div className="mx-auto max-w-xl">
        <h3 className="display text-3xl text-accent sm:text-4xl">Shift {w.shift} report</h3>
        <ul className="mt-4 space-y-2">
          {w.incidents.map((inc) => (
            <li key={inc.id} className="border-l-2 pl-3" style={{ borderColor: inc.state === "contained" ? "var(--good)" : "var(--bad)" }}>
              <p className={inc.state === "contained" ? "text-good" : "text-bad"}>
                {inc.state === "contained" ? "Contained" : "Breached"}: {inc.scenario.name}
              </p>
              <p className="text-muted">{inc.scenario.defense}</p>
            </li>
          ))}
        </ul>
        {coming.length > 0 && (
          <div className="mt-5">
            <p className="label text-accent-2">New on shift {w.shift + 1}</p>
            {coming.map((s) => (
              <p key={s.id} className="mt-1">
                <b>{s.name}.</b> <span className="text-muted">{s.tell}</span>
              </p>
            ))}
          </div>
        )}
        <p className="label mt-5 text-accent">Pick one upgrade</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {offers.map((u, i) => (
            <button key={u.id} className="panel panel-hover p-3 text-left" onClick={() => onChoose(u)} autoFocus={i === 0}>
              <b className="block text-text">{u.name}</b>
              <span className="text-muted">{u.text}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
