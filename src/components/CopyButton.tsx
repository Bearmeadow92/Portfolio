/**
 * @file Copy to clipboard button with brief "Copied" feedback.
 */
import { useState } from "react";

/**
 * Copies text with the async Clipboard API and shows brief feedback.
 *
 * Pseudocode:
 *   on click: try to write `text` to the clipboard
 *     success -> show "Copied" for 1.4 seconds, then the normal label again
 *     failure -> do nothing (the browser blocked it)
 * The button is disabled while there is nothing to copy.
 */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      // The async Clipboard API only works on secure (HTTPS) pages and can be denied by the
      // browser, which is why the call is wrapped in try/catch.
      await navigator.clipboard.writeText(text);
      setCopied(true);
      // Show the confirmation briefly, then return to the normal label.
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard blocked, nothing to do */
    }
  };

  return (
    <button type="button" onClick={copy} disabled={!text} className="chip shrink-0 hover:border-accent hover:text-accent disabled:opacity-40">
      {copied ? "✓ Copied" : label}
    </button>
  );
}
