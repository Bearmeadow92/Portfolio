/**
 * @file One row of the Signal Hunt log feed (or of a search result).
 *
 * A row is two real buttons side by side: the line itself (click to flag it) and a small
 * pivot button (search for everything from the same source). Both work from a keyboard.
 */
import type { ReactNode } from "react";
import type { Severity } from "./rules";
import type { Line } from "./sim";

/** Severity tag colors, quiet to loud. */
const SEV_CLASS: Record<Severity, string> = {
  info: "text-muted",
  notice: "text-text",
  warn: "text-warn",
  high: "text-bad",
  crit: "bg-bad px-0.5 text-bg",
};

/** Short tags shown after a line once something has happened to it. */
const MARK_TAG: Record<NonNullable<Line["mark"]>, string> = { hit: "FLAGGED", miss: "FALSE POSITIVE", breach: "BREACH" };

/** Matches IPv4 addresses, so they can be colored like a real SIEM does. */
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g;

/**
 * Colors the interesting tokens in a message: IP addresses in blue, and the line's own
 * source (a user or machine name) in bold.
 *
 * Pseudocode: find every IP and every copy of the source in the text -> sort them by
 * position -> walk the text, wrapping each found token and keeping the plain text between.
 * O(length of the message).
 */
function highlight(msg: string, src: string) {
  const hits: { at: number; len: number; ip: boolean }[] = [];
  for (const m of msg.matchAll(IP)) hits.push({ at: m.index, len: m[0].length, ip: true });
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(src) && src.length > 2) {
    for (let at = msg.indexOf(src); at >= 0; at = msg.indexOf(src, at + src.length)) hits.push({ at, len: src.length, ip: false });
  }
  hits.sort((a, b) => a.at - b.at);
  const out: ReactNode[] = [];
  let pos = 0;
  for (const h of hits) {
    if (h.at < pos) continue; // Skip overlaps.
    out.push(msg.slice(pos, h.at));
    const token = msg.slice(h.at, h.at + h.len);
    out.push(h.ip ? <span key={h.at} className="text-accent-2">{token}</span> : <b key={h.at} className="font-bold">{token}</b>);
    pos = h.at + h.len;
  }
  out.push(msg.slice(pos));
  return out;
}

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

interface Props {
  line: Line;
  hoverSrc: string | null;
  onFlag: (line: Line) => void;
  onPivot: (src: string) => void;
  onHover: (src: string | null) => void;
  /** Slide in when it first appears (live feed only, not search results). */
  animate?: boolean;
}

export function LogRow({ line, hoverSrc, onFlag, onPivot, onHover, animate }: Props) {
  const plain = !line.mark;
  return (
    <li className={`group flex ${animate ? "animate-[feed-in_0.25s_ease-out]" : ""}`}>
      <button
        onClick={() => onFlag(line)}
        onPointerEnter={() => onHover(line.src)}
        onPointerLeave={() => onHover(null)}
        onFocus={() => onHover(line.src)}
        onBlur={() => onHover(null)}
        disabled={!plain}
        aria-label={`Flag: ${line.clock} ${line.host} ${line.proc} ${line.sev}: ${line.msg}${line.mark ? ` (${MARK_TAG[line.mark]})` : ""}`}
        className={`grid min-w-0 flex-1 grid-cols-[4.2rem_1fr_2.6rem] gap-x-2 border-l-2 px-2 py-[3px] text-left leading-snug sm:grid-cols-[4.2rem_5.6rem_2.6rem_1fr] ${rowClass(line, hoverSrc)}`}
      >
        <span className="opacity-50">{line.clock}</span>
        <span className="truncate">
          {line.intel && <span className="text-accent-2" title="Known bad address (threat intel)">◆ </span>}
          {line.host}
        </span>
        <span className={`self-start text-center text-[10px] uppercase ${plain ? SEV_CLASS[line.sev] : ""}`}>{line.sev}</span>
        {/* On phones the message drops to its own full width row under the time and host. */}
        <span className="col-span-3 break-words sm:col-span-1">
          <span className="opacity-55">{line.proc}: </span>
          {plain ? highlight(line.msg, line.src) : line.msg}
          {line.mark && <span className="ml-2 text-[10px] font-bold no-underline">{MARK_TAG[line.mark]}</span>}
        </span>
      </button>
      <button
        onClick={() => onPivot(line.src)}
        className="w-6 shrink-0 text-muted opacity-40 hover:text-accent-2 hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-80"
        title={`Pivot: search src:${line.src}`}
        aria-label={`Search everything from ${line.src}`}
      >
        ⌕
      </button>
    </li>
  );
}
