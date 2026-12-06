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
 * Pseudocode:
 *   first render: value = parse(localStorage[key]) if it exists, else `initial`
 *   whenever value changes: localStorage[key] = JSON of value
 *   reset(): set value back to `initial`
 */
export function useLocalStorage<T>(key: string, initial: T) {
  // Lazy initializer: the function runs only on the first render, so localStorage is
  // read once, not on every re-render.
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      // Note the cast: JSON.parse returns `any`, so data that a user edited by hand could
      // be the wrong shape. Callers that load complex saves (like the Firewall Defender
      // research lab) validate the value before trusting it.
      return raw === null ? initial : (JSON.parse(raw) as T);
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
