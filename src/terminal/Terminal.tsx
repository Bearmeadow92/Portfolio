/**
 * @file Interactive terminal UI.
 *
 * This component only handles presentation and keyboard input. All command logic
 * lives in the pure `runCommand` function in commands.ts.
 *
 * The loop is the classic read, evaluate, print (REPL):
 * 1. Read: a controlled <input> holds what the user is typing.
 * 2. Evaluate: on Enter, runCommand(text) returns output lines and maybe an action.
 * 3. Print: the prompt and its output are appended to `entries` (the scrollback).
 * Then performAction carries out any side effect, like scrolling or opening a game.
 *
 * Is a terminal on a web page a security risk? No. It is not a real shell: it can only
 * run the fixed set of commands defined in commands.ts, it never calls eval, and output
 * is rendered as React text (auto-escaped), so typed input can never become HTML or code.
 */
import { useEffect, useRef, useState } from "react";
import { MAX_INPUT, complete, runCommand, type Line, type Tone } from "./commands";
import { performAction } from "./actions";

/** Tailwind text color for each output tone. */
const TONE_CLASS: Record<Tone, string> = {
  text: "text-text/90",
  accent: "text-accent",
  muted: "text-muted",
  good: "text-good",
  bad: "text-bad",
  warn: "text-warn",
};

// The two lines shown when the terminal first appears.
const WELCOME: Line[] = [
  { text: "NextGenOS ngt-sh 1.0  (type 'help' to get started)", tone: "accent" },
  { text: "Try: whoami · skills security · play firewall · scene chrome · sudo hire-jesse", tone: "muted" },
];

/** One block of scrollback: an optional echoed prompt plus its output lines. */
interface Entry {
  id: number;
  prompt?: string;
  lines: Line[];
}

/** A fully interactive in-browser shell with history, tab completion, and real side effects. */
export function Terminal() {
  const [entries, setEntries] = useState<Entry[]>([{ id: 0, lines: WELCOME }]);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  // Where the user is while browsing history with the arrow keys. null means "not
  // browsing", i.e. editing a fresh line.
  const [cursor, setCursor] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Stable, ever increasing keys for scrollback entries. A ref (not state) because
  // changing it should not cause a re-render.
  const nextId = useRef(1);

  // Keep the latest output in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries]);

  /**
   * Runs the typed command, records it in history, and applies any side effect.
   *
   * Pseudocode:
   *   result = runCommand(what was typed)                 (pure: text in, lines out)
   *   if it was not blank: add it to history (keep the last 50)
   *   clear the input and stop browsing history
   *   if the command was "clear": empty the scrollback and stop
   *   else: append "$ command" plus its output lines to the scrollback (keep about 80)
   *   if the result asked for an action (scroll, open, scene...): perform it
   */
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = input;
    const result = runCommand(value, { history });
    // Keep the last 50 commands. Blank lines are not saved, like a real shell.
    if (value.trim()) setHistory((h) => [...h.slice(-49), value.trim()]);
    setCursor(null);
    setInput("");

    if (result.action?.type === "clear") {
      setEntries([]);
      return;
    }
    // Scrollback is capped at 80 entries so memory and render cost stay bounded.
    setEntries((prev) => [...prev.slice(-80), { id: nextId.current++, prompt: value, lines: result.lines }]);
    if (result.action) performAction(result.action);
  };

  /**
   * Shell style shortcuts: arrows for history, Tab to complete, Ctrl + L to clear.
   *
   * Pseudocode:
   *   Up    -> show the previous command (start from the newest; stop at the oldest)
   *   Down  -> show the next command; past the newest, return to an empty line
   *   Tab   -> one completion: fill it in; several: print them all; none: do nothing
   *   Ctrl+L -> clear the scrollback
   * preventDefault stops the browser's own behavior, like Tab moving focus away.
   */
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Up walks backward through history (stopping at the oldest), Down walks forward,
    // and going past the newest returns to an empty line.
    if (e.key === "ArrowUp" && history.length) {
      e.preventDefault();
      const idx = cursor === null ? history.length - 1 : Math.max(0, cursor - 1);
      setCursor(idx);
      setInput(history[idx]!);
    } else if (e.key === "ArrowDown" && cursor !== null) {
      e.preventDefault();
      const idx = cursor + 1;
      if (idx >= history.length) {
        setCursor(null);
        setInput("");
      } else {
        setCursor(idx);
        setInput(history[idx]!);
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      // One match completes the word. Several matches are listed, the way bash does
      // on a double Tab.
      const options = complete(input);
      if (options.length === 1) setInput(options[0]! + " ");
      else if (options.length > 1) {
        setEntries((prev) => [...prev, { id: nextId.current++, prompt: input, lines: [{ text: options.join("   "), tone: "muted" }] }]);
      }
    } else if (e.key === "l" && e.ctrlKey) {
      e.preventDefault();
      setEntries([]);
    }
  };

  return (
    // Clicking anywhere in the panel focuses the input, so it feels like one terminal
    // window rather than a text box inside a box.
    <div className="panel" onClick={() => inputRef.current?.focus()}>
      <div className="label flex items-center justify-between border-b border-border px-4 py-2.5 opacity-70">
        <span>jesse@nextgen: ~</span>
        <span>ngt-sh</span>
      </div>
      {/* role="log" plus aria-live tells screen readers this region gains new output over
          time, so they read new lines as they arrive. */}
      <div ref={scrollRef} className="h-[400px] overflow-y-auto p-4 font-mono text-sm leading-relaxed" role="log" aria-live="polite">
        {entries.map((entry) => (
          <div key={entry.id} className="mb-2">
            {entry.prompt !== undefined && (
              <div>
                <span className="text-accent">jesse@nextgen</span>
                <span className="text-muted">:</span>
                <span>~</span>
                <span className="text-muted">$ </span>
                {entry.prompt}
              </div>
            )}
            {entry.lines.map((line, i) => (
              <div key={i} className={`whitespace-pre-wrap break-words ${TONE_CLASS[line.tone ?? "text"]}`}>
                {line.text || " "}
              </div>
            ))}
          </div>
        ))}
        <form onSubmit={submit} className="flex items-center">
          <label htmlFor="term-input" className="shrink-0">
            <span className="text-accent">jesse@nextgen</span>
            <span className="text-muted">:</span>
            <span>~</span>
            <span className="text-muted">$&nbsp;</span>
          </label>
          <input
            id="term-input"
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 bg-transparent text-text caret-accent outline-none"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="Terminal command input"
            maxLength={MAX_INPUT}
          />
        </form>
      </div>
    </div>
  );
}
