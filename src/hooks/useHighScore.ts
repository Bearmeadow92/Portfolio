/**
 * @file Per-game best score, persisted in localStorage.
 *
 * Scores are stored under keys like "ngt:hs:bytebreaker". The "ngt:" prefix (for
 * NextGenTechnologist) namespaces every key this site writes, so it never collides with
 * anything else stored for the same domain.
 */
import { useCallback } from "react";
import { useLocalStorage } from "./useLocalStorage";
import { sanitizeScore } from "../lib/sanitize";

/**
 * Per-game best score, persisted locally. `submit` returns true on a new record.
 *
 * Pseudocode for submit(score):
 *   is it a record? -> yes if there is no best yet, or the score beats the best
 *                      ("beats" means higher, or lower for move-counting games)
 *   if a record: save it as the new best
 *   return whether it was a record (the game over screen says "New record")
 */
export function useHighScore(gameId: string, lowerIsBetter = false) {
  const [best, setBest] = useLocalStorage<number | null>(`ngt:hs:${gameId}`, null, sanitizeScore);

  const submit = useCallback(
    (score: number) => {
      // The first score ever is always a record. Some games count moves, where a lower
      // score is better, so the comparison flips with `lowerIsBetter`.
      const isRecord = best === null || (lowerIsBetter ? score < best : score > best);
      if (isRecord) setBest(score);
      return isRecord;
    },
    [best, lowerIsBetter, setBest],
  );

  return { best, submit };
}
