/**
 * @file Crypto Kit: hashing plus encoders and decoders.
 * All logic lives in lib/encoding.ts. This file is the UI.
 *
 * Two tabs share one input box. "Hash" runs the text through four SHA algorithms using
 * the browser's built in Web Crypto API (SubtleCrypto), which is asynchronous. "Encode"
 * runs one reversible codec (Base64, hex, binary, URL, ROT13) synchronously. Nothing
 * typed here is sent anywhere: all of it runs on the visitor's own device.
 */
import { useEffect, useState } from "react";
import { codecs, hash, type Codec, type HashAlgo } from "../lib/encoding";
import { CopyButton } from "../components/CopyButton";

// The hash algorithms shown, weakest (SHA-1) to strongest (SHA-512).
const ALGOS: HashAlgo[] = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];

/**
 * A pocket CyberChef: hashing via SubtleCrypto plus common encoders and decoders.
 *
 * Pseudocode:
 *   Hash tab:
 *     whenever the input changes: hash it with all four algorithms at once, and show
 *     the results, unless a newer input arrived first (then drop these stale results)
 *   Encode tab:
 *     output = codecs[chosen codec][encode or decode](input), computed on every render
 *     if decoding fails: show the error message instead of output
 *     Swap: move the output into the input and flip encode <-> decode
 */
export default function CryptoKit() {
  // Which tab is open, the shared input text, the latest hash results, and the codec settings.
  const [tab, setTab] = useState<"hash" | "encode">("hash");
  const [input, setInput] = useState("Hello, world!");
  // Hash results are stored with the exact input they belong to. If the input changed
  // while the user was on the Encode tab, the old digests are not shown for the new text.
  const [hashed, setHashed] = useState<{ input: string; values: Partial<Record<HashAlgo, string>>; error?: string }>({ input: "", values: {} });
  const [codec, setCodec] = useState<Codec>("base64");
  const [mode, setMode] = useState<"encode" | "decode">("encode");

  // Recompute hashes whenever the input changes. The `cancelled` flag drops stale async results.
  useEffect(() => {
    if (tab !== "hash") return;
    let cancelled = false;
    // Start all four hashes at once and wait for every one. Promise.all runs them
    // concurrently, so the total wait is the slowest hash, not the sum of all four.
    Promise.all(ALGOS.map(async (a) => [a, await hash(input, a)] as const))
      .then((entries) => {
        if (!cancelled) setHashed({ input, values: Object.fromEntries(entries) });
      })
      .catch(() => {
        // crypto.subtle only exists on secure pages (HTTPS or localhost). Without this
        // catch, the promise would reject silently and the rows would show "…" forever.
        if (!cancelled) setHashed({ input, values: {}, error: "Hashing needs a secure (HTTPS) page. Web Crypto is unavailable here." });
      });
    // Cleanup runs when the input changes again. If an older, slower hash finishes after
    // a newer one, the flag stops it from overwriting the fresh result (a race condition).
    return () => {
      cancelled = true;
    };
  }, [input, tab]);

  // Only show digests that were computed for the text currently in the box.
  const hashes = hashed.input === input ? hashed.values : {};

  // Encoding is synchronous and cheap, so it is derived during render instead of stored in state.
  let output = "";
  let error = "";
  if (tab === "encode") {
    try {
      // `codecs` is a lookup table: codecs.base64.encode, codecs.hex.decode, and so on.
      // Decoding bad input (like invalid Base64) throws, and the message is shown instead.
      output = codecs[codec][mode](input);
    } catch (e) {
      error = e instanceof Error ? e.message : "Could not decode that input.";
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="tablist" aria-label="Crypto Kit mode">
        {(["hash", "encode"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`ck-tab-${t}`}
            aria-selected={tab === t}
            aria-controls="ck-panel"
            onClick={() => setTab(t)}
            className={`chip ${tab === t ? "border-accent text-accent" : ""}`}
          >
            {t === "hash" ? "# Hash" : "⇄ Encode / Decode"}
          </button>
        ))}
      </div>

      <div>
        <label htmlFor="ck-input" className="mb-1 block text-sm text-muted">Input</label>
        <textarea id="ck-input" className="input min-h-24 resize-y" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
      </div>

      <div id="ck-panel" role="tabpanel" aria-labelledby={`ck-tab-${tab}`}>
      {tab === "hash" ? (
        <div className="space-y-2">
          {hashed.error && hashed.input === input && (
            <p className="font-mono text-sm text-bad" role="alert">{hashed.error}</p>
          )}
          {ALGOS.map((a) => (
            <div key={a} className="panel flex items-center gap-3 p-3">
              <span className="w-16 shrink-0 font-mono text-xs text-accent">{a}</span>
              <code className="min-w-0 flex-1 break-all font-mono text-xs text-text/90">{hashes[a] ?? "…"}</code>
              <CopyButton text={hashes[a] ?? ""} />
            </div>
          ))}
          <p className="text-xs text-muted">Hashing is one way. Change a single character and the whole digest changes (the avalanche effect).</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(codecs) as Codec[]).map((c) => (
              <button key={c} type="button" onClick={() => setCodec(c)} aria-pressed={codec === c} className={`chip ${codec === c ? "border-accent text-accent" : ""}`}>
                {codecs[c].label}
              </button>
            ))}
            <span className="mx-1 text-border">|</span>
            {(["encode", "decode"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={`chip capitalize ${mode === m ? "border-accent-2 text-accent-2" : ""}`}>
                {m}
              </button>
            ))}
          </div>
          <div className="panel p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-xs text-muted">Output</span>
              <div className="flex gap-2">
                {/* Swap feeds the output back in and flips the direction, a quick round trip check. */}
                <button type="button" className="chip hover:text-text disabled:opacity-40" disabled={!output || !!error} onClick={() => { setInput(output); setMode(mode === "encode" ? "decode" : "encode"); }}>
                  ↻ Swap
                </button>
                <CopyButton text={output} />
              </div>
            </div>
            {error ? (
              <p className="font-mono text-sm text-bad" role="alert">{error}</p>
            ) : (
              <code className="block break-all font-mono text-sm text-text/90">{output || "…"}</code>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
