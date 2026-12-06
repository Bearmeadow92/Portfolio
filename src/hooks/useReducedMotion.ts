/**
 * @file Tracks the user's "prefers-reduced-motion" accessibility setting.
 */
import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

// useSyncExternalStore needs two things: a way to subscribe to changes (this function)
// and a way to read the current value (the snapshot passed below). Together they let
// React re-render the moment the user flips the OS setting, even with the page open.
function subscribe(callback: () => void) {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

/**
 * True when the user has asked their OS for less motion.
 * When true, the backdrop draws one still frame and CSS animations are switched off.
 */
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    // Server snapshot, used if this ever rendered outside a browser: assume motion is fine.
    () => false,
  );
}
