/**
 * @file SIGNAL HUNT
 *
 * A SOC analyst game. Server logs stream past during a night shift, written in real
 * formats (syslog, nginx, Windows Security events, Sysmon, Suricata). Most of it is
 * routine, but real attacks are hidden inside, unfolding one MITRE ATT&CK technique at
 * a time. Flag the suspicious lines, search the history to connect them, then pick the
 * response that actually stops that attack before its final stage lands.
 *
 * Files:
 * - signalhunt/rules.ts      Scenarios, noise, decoys, search, scaling, upgrades. Pure data.
 * - signalhunt/sim.ts        The World, step(), and the player's actions. Unit tested.
 * - signalhunt/LogRow.tsx    One log line: flag button, pivot button, token colors.
 * - signalhunt/Dashboard.tsx Network map, threat gauge, and events graph (plain SVG).
 * - this file                React: layout, search, incident cards, phases, keys, sound.
 *
 * Unlike the canvas games, everything here is plain DOM: every log line is a real
 * <button>, so the whole game works with a keyboard and the text is crisp at any size.
 * The simulation still runs in a requestAnimationFrame loop, but React only re-renders
 * when `world.version` changes (a new line, a flag), not on every frame.
 */
import { useEffect, useReducer, useRef, useState } from "react";
import { sfx } from "../lib/sound";
import { useHighScore } from "../hooks/useHighScore";
import { GameOverlay, type Phase } from "./GameOverlay";
import { useGameLoop, usePauseOnHide } from "./engine";
import { ACTIONS, MAX_INTEGRITY, evidenceNeeded, logClock, matchesQuery, newThreats, offerUpgrades, type Action, type UpgradeDef } from "./signalhunt/rules";
import {
  applyUpgrade, canContain, evidenceOf, flagLine, freezeFeed, meanTimeToContain, newWorld, respond, startShift, step,
  type GameEvent, type Incident, type Line, type World,
} from "./signalhunt/sim";
import { LogRow } from "./signalhunt/LogRow";
import { EventsGraph, NetworkMap, ThreatGauge } from "./signalhunt/Dashboard";

/** Seconds a resolved incident card stays on screen before it clears away. */
const CARD_LINGER = 6;

/** Most search results shown at once (the newest ones). */
const MAX_RESULTS = 60;

/** Tailwind classes for each kind of status message. */
const TONE: Record<GameEvent["kind"], string> = {
  hit: "text-good", contain: "text-good", shift: "text-good",
  miss: "text-warn", wrong: "text-bad", freeze: "text-accent-2",
  breach: "text-bad", trust: "text-bad", over: "text-bad",
};

/** Sound for each event. */
const SOUND: Record<GameEvent["kind"], () => void> = {
  hit: sfx.hit, miss: sfx.zap, wrong: sfx.bad, contain: sfx.power, breach: sfx.bad,
  trust: sfx.bad, freeze: sfx.click, shift: sfx.win, over: sfx.lose,
};

/**
 * Pseudocode:
 *   menu     -> how to play, Start
 *   playing  -> every frame: step(world, dt)
 *               new events? play their sounds and show the latest in the status line
 *               world changed? re-render the dashboard, feed, and cards
 *               shift over -> intermission; out of integrity -> game over
 *   input    -> click a line: flag it; click its pivot: search that source
 *               type in the search bar: the feed panel shows matching history instead
 *               click a response on a card: respond to that incident
 *               F: freeze the feed; /: search; P: pause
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
  const [query, setQuery] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  // A render trigger: the world lives in a ref, so React needs a nudge when it changes.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const seenVersion = useRef(-1);
  const { best, submit } = useHighScore("signalhunt");

  const w = world.current;

  const start = () => {
    world.current = newWorld();
    seenVersion.current = -1;
    setQuery("");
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
    setQuery("");
    setStatus({ kind: "freeze", text: `${upgrade.name} added. Shift ${w.shift} started.` });
    setPhase("playing");
    sfx.click();
  };

  const flag = (line: Line) => phase === "playing" && flagLine(w, line.id);
  const pivot = (src: string) => {
    setQuery(`src:${src}`);
    sfx.click();
  };

  // Keyboard: F freezes, / jumps to search, P pauses. Escape is left alone because it
  // closes the game window (inside the search box it clears the search instead).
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
      else if (key === "/") searchBox.current?.focus();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  const cards = visibleCards(w);
  // Search runs over the shift's whole history: one O(n) pass, n at most 550.
  const results = query.trim() ? w.history.filter((l) => matchesQuery(l, query)) : null;
  const accuracy = w.stats.hits + w.stats.falsePositives === 0 ? 100 : Math.round((100 * w.stats.hits) / (w.stats.hits + w.stats.falsePositives));
  const resolved = w.incidents.filter((i) => i.state !== "active").length;
  const rowProps = { hoverSrc, onFlag: flag, onPivot: pivot, onHover: setHoverSrc };

  return (
    <div className="relative mx-auto w-full max-w-[980px] font-mono text-xs">
      {/* ------------------------------ HUD ------------------------------ */}
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-muted">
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
        <span title="Mean time to contain, in log time">MTTC <b className="text-text">{meanTimeToContain(w)}</b></span>
        <span className="ml-auto flex gap-2">
          <button className="chip hover:border-accent-2 hover:text-accent-2 disabled:opacity-40" onClick={() => freezeFeed(w)} disabled={phase !== "playing" || w.freezes === 0 || w.frozen > 0} title="Hold the feed for 5 seconds (F)">
            Freeze ×{w.freezes}
          </button>
          <button className="chip" onClick={() => setPhase((ph) => (ph === "playing" ? "paused" : ph))} disabled={phase !== "playing"}>
            Pause
          </button>
        </span>
      </div>

      {/* ---------------------------- Dashboard ---------------------------- */}
      <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_8.5rem_11rem]">
        <div className="col-span-2 h-24 border border-border bg-surface p-1 sm:col-span-1 sm:h-28">
          <NetworkMap incidents={cards} />
        </div>
        <div className="h-24 border border-border bg-surface p-1 sm:h-28">
          <ThreatGauge world={w} />
        </div>
        <div className="h-24 border border-border bg-surface p-2 sm:h-28">
          <EventsGraph world={w} />
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-[1fr_17rem]">
        <div className="flex min-w-0 flex-col">
          {/* ------------------------------ Search ------------------------------ */}
          <form className="mb-1 flex items-center gap-2 border border-border bg-surface px-2" role="search" onSubmit={(e) => e.preventDefault()}>
            <span className="text-accent-2" aria-hidden>⌕</span>
            <input
              ref={searchBox}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) {
                  // Clear the search without letting Escape close the whole game window
                  // (a native <dialog> closes as Escape's default action).
                  e.preventDefault();
                  e.stopPropagation();
                  setQuery("");
                }
              }}
              placeholder="Search history: src:203.0.113.7  host:web-01  sev:warn  failed"
              aria-label="Search the log history"
              spellCheck={false}
              className="h-8 min-w-0 flex-1 bg-transparent text-text placeholder:text-muted/60 focus:outline-none"
            />
            {query && (
              <button type="button" className="text-muted hover:text-text" onClick={() => setQuery("")} aria-label="Clear search">
                ✕
              </button>
            )}
          </form>

          {/* ------------------------------ Feed ------------------------------ */}
          <div className={`relative flex h-[20rem] flex-col overflow-hidden border bg-surface sm:h-[22rem] ${w.frozen > 0 ? "border-accent-2" : "border-border"} ${results ? "justify-start" : "justify-end"}`}>
            {w.frozen > 0 && <span className="absolute right-2 top-2 z-10 bg-accent-2 px-2 py-0.5 text-bg">FROZEN</span>}
            {results ? (
              <>
                <p className="flex justify-between border-b border-border px-2 py-1 text-muted">
                  <span>
                    {results.length} match{results.length === 1 ? "" : "es"} this shift
                    {results.length > MAX_RESULTS && `, newest ${MAX_RESULTS} shown`}
                  </span>
                  <span className="text-accent-2">live feed still running</span>
                </p>
                <ol aria-label="Search results" className="overflow-y-auto">
                  {results.slice(-MAX_RESULTS).map((line) => (
                    <LogRow key={line.id} line={line} {...rowProps} />
                  ))}
                </ol>
              </>
            ) : (
              <ol aria-label="Log feed">
                {w.lines.map((line) => (
                  <LogRow key={line.id} line={line} animate {...rowProps} />
                ))}
              </ol>
            )}
          </div>
        </div>

        {/* ---------------------------- Incidents ---------------------------- */}
        <div className="flex flex-col gap-2" aria-label="Incidents">
          <p className="label opacity-60">Incidents</p>
          {cards.length === 0 && (
            <p className="border border-dashed border-border p-3 leading-relaxed text-muted">
              Flag a suspicious line and its incident opens here. Use ⌕ on any line to pivot to everything from that source.
            </p>
          )}
          {cards.map((inc) => (
            <IncidentCard key={inc.id} inc={inc} need={evidenceNeeded(w.mods)} ready={canContain(w, inc)} onRespond={(a) => phase === "playing" && respond(w, inc.id, a)} />
          ))}
        </div>
      </div>

      <p className={`mt-2 min-h-[2.5em] leading-snug ${status ? TONE[status.kind] : "text-muted"}`} role="status" aria-live="polite">
        {status?.text}
      </p>

      {/* --------------------------- Between shifts --------------------------- */}
      {phase === "intermission" && <Debrief world={w} offers={offers} onChoose={choose} />}

      <GameOverlay
        phase={phase}
        title="Signal Hunt"
        tagline="Night shift in the security operations center. Find the attacks hiding in real log formats and stop them before they land."
        controls={[
          "Click a log line to flag it as suspicious",
          "⌕ pivots: search everything from that source",
          "Two stages of evidence unlock the responses",
          "Pick the response that fits. Wrong ones cost time",
          "False flags cost points (and trust)",
          "F freezes the feed · / searches · P pauses",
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
          <dt className="text-muted">Mean time to contain</dt>
          <dd>{meanTimeToContain(w)}</dd>
          <dt className="text-muted">Flag accuracy</dt>
          <dd>{accuracy}%</dd>
          <dt className="text-muted">Wrong responses</dt>
          <dd>{w.stats.wrongResponses}</dd>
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

/**
 * What a response would act on, using what the logs actually showed.
 * Pseudocode: Block IP -> the outside address, if this attack ever logged one;
 * Isolate host -> the workstation it ran on, or else the machine its first stage hit;
 * Disable account / Reset password -> the user involved.
 */
function targetFor(inc: Incident, action: Action): string {
  const uses = (key: string) => inc.scenario.stages.some((s) => `${s.host}${s.proc}${s.msg}`.includes(`{${key}}`));
  if (action === "Block IP") return uses("ip") ? inc.ctx.ip : "no outside IP";
  if (action === "Isolate host") return uses("host") ? inc.ctx.host : inc.scenario.stages[0]!.host;
  return inc.ctx.user;
}

/**
 * One incident: the kill chain found so far (with MITRE technique IDs) and the four
 * responses. Stage chips: flagged = label + ID, logged but not found yet = "?", not
 * reached = ".".
 */
function IncidentCard({ inc, need, ready, onRespond }: { inc: Incident; need: number; ready: boolean; onRespond: (a: Action) => void }) {
  const evidence = evidenceOf(inc);
  return (
    <div className={`border p-2.5 ${inc.state === "breached" ? "border-bad bg-bad/10" : inc.state === "contained" ? "border-good bg-good/10" : "border-accent"}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-bold text-text">Incident #{inc.number}</span>
        <span className="truncate text-muted">{inc.ctx[inc.scenario.source]}</span>
      </div>
      {inc.state !== "active" && <p className={`mt-1 ${inc.state === "breached" ? "text-bad" : "text-good"}`}>{inc.state === "breached" ? "Breached" : "Contained"}: {inc.scenario.name}</p>}
      <ol className="mt-2 flex flex-wrap gap-1" aria-label="Kill chain">
        {inc.scenario.stages.map((s, i) => (
          <li
            key={s.label}
            title={inc.flagged[i] ? `${s.mitre.id} ${s.mitre.name}` : undefined}
            className={`border px-1.5 py-0.5 text-[10px] ${inc.flagged[i] ? "border-accent text-accent" : i < inc.started ? "border-border text-muted" : "border-border/50 text-muted/40"}`}
          >
            {inc.flagged[i] ? (
              <>
                {s.label} <span className="opacity-70">{s.mitre.id}</span>
              </>
            ) : i < inc.started ? "?" : "·"}
          </li>
        ))}
      </ol>
      {inc.state === "active" && (
        <>
          <p className="mt-2 text-muted">{ready ? "Respond:" : `Evidence ${evidence}/${need}. Flag more stages to respond.`}</p>
          <div className="mt-1 grid grid-cols-2 gap-1">
            {ACTIONS.map((a) => {
              const tried = inc.tried.includes(a);
              return (
                <button
                  key={a}
                  onClick={() => onRespond(a)}
                  disabled={!ready || tried}
                  className={`border px-1.5 py-1 text-left leading-tight transition-colors disabled:opacity-40 ${tried ? "border-bad text-bad line-through" : "border-border hover:border-accent hover:text-accent"}`}
                >
                  <span className="block text-[11px] font-bold">{a}</span>
                  <span className="block truncate text-[10px] text-muted">{targetFor(inc, a)}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** Between shifts: how it went, what is coming, and one upgrade to take with you. */
function Debrief({ world: w, offers, onChoose }: { world: World; offers: UpgradeDef[]; onChoose: (u: UpgradeDef) => void }) {
  const coming = newThreats(w.shift + 1);
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto bg-bg/95 p-4 font-sans text-sm">
      <div className="mx-auto max-w-2xl">
        <h3 className="display text-3xl text-accent sm:text-4xl">Shift {w.shift} report</h3>
        <p className="mt-1 font-mono text-xs text-muted">
          Mean time to contain {meanTimeToContain(w)} · wrong responses {w.stats.wrongResponses} · false positives {w.stats.falsePositives}
        </p>
        <ul className="mt-4 space-y-3">
          {w.incidents.map((inc) => (
            <li key={inc.id} className="border-l-2 pl-3" style={{ borderColor: inc.state === "contained" ? "var(--good)" : "var(--bad)" }}>
              <p className={inc.state === "contained" ? "text-good" : "text-bad"}>
                {inc.state === "contained" ? "Contained" : "Breached"}: {inc.scenario.name} <span className="text-muted">(fix: {inc.scenario.stops.join(" or ")})</span>
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-muted">{inc.scenario.stages.map((s) => `${s.mitre.id} ${s.label}`).join("  →  ")}</p>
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
