/**
 * @file Fuzzy string matching for the command palette.
 */

/**
 * Subsequence fuzzy matcher, similar in spirit to VS Code's quick open.
 * Returns a score (higher is better) or -1 for no match. O(n + m) single pass.
 * Consecutive matches and matches at word starts earn bonus points.
 */
export function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase().trim();
  const t = target.toLowerCase();
  if (!q) return 0;
  let score = 0;
  let qi = 0;
  let streak = 0;
  // Walk the target once with two pointers: `ti` over the target, `qi` over the query.
  // Each time the characters match, the query pointer advances. If the query pointer
  // reaches the end, every query character appeared in order (a subsequence match).
  // Example: "ff" matches "Play Firewall Defender" via the F in Firewall and Defender.
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      const wordStart = ti === 0 || t[ti - 1] === " " || t[ti - 1] === "-";
      streak++;
      // 1 point per matched character, more for runs of consecutive matches, and a big
      // bonus for matching the first letter of a word, which is how people abbreviate.
      score += 1 + streak * 2 + (wordStart ? 6 : 0);
      qi++;
    } else {
      streak = 0;
    }
  }
  // A tiny penalty per target character breaks ties in favor of shorter labels.
  // -1 means at least one query character was never found.
  return qi === q.length ? score - t.length * 0.05 : -1;
}
