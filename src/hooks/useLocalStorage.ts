/**
 * @file React state that persists to localStorage.
 */
import { useCallback, useEffect, useState } from "react";

/**
 * useState that persists to localStorage.
 * Storage can throw (private mode, quota, blocked cookies), so every access is guarded
 * and the hook silently falls back to in-memory state.
 *
 * Usage is the same as useState: const [value, setValue, reset] = useLocalStorage(key, initial)
 *
 * Saved data is untrusted (anyone can edit it in DevTools), so pass `sanitize` to check
 * it on load. It receives whatever JSON.parse produced and returns a value of the right
 * shape, or null to fall back to `initial`. See src/lib/sanitize.ts.
 *
 * Pseudocode:
 *   first render: value = sanitize(parse(localStorage[key])) if it exists and passes,
 *                 else `initial`
 *   whenever value changes: localStorage[key] = JSON of value
 *   reset(): set value back to `initial`
 */
export function useLocalStorage<T>(key: string, initial: T, sanitize?: (raw: unknown) => T | null) {
  // Lazy initializer: the function runs only on the first render, so localStorage is
  // read once, not on every re-render.
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return initial;
      const parsed: unknown = JSON.parse(raw);
      if (!sanitize) return parsed as T;
      return sanitize(parsed) ?? initial;
    } catch {
      return initial;
    }
  });

  // Write through: every time the value changes, save it.
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable, keep in-memory value */
    }
  }, [key, value]);

  const reset = useCallback(() => setValue(initial), [initial]);
  return [value, setValue, reset] as const;
}
