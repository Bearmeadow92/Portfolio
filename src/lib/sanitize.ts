/**
 * @file Validators for data read back from localStorage.
 *
 * Anything stored in the browser can be edited by hand (DevTools makes it a two second
 * job), so saved data is untrusted input, the same as a form field. OWASP calls this
 * "software and data integrity" [A08]: never act on data you did not check.
 *
 * Every function here takes `unknown` (whatever JSON.parse produced) and returns a value
 * of the right shape, falling back to a safe default instead of throwing. A tampered
 * save can never crash the page, smuggle in odd types, or blow up memory: the worst it
 * can do is reset itself.
 */

/** A best score: a finite, non negative number, or null when there is none (or it was junk). */
export function sanitizeScore(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 1e9 ? raw : null;
}

export type KanbanColumn = "todo" | "doing" | "done";
export type KanbanPriority = "low" | "med" | "high";

export interface KanbanTask {
  /** Generated with crypto.randomUUID(), so ids never collide. */
  id: string;
  text: string;
  column: KanbanColumn;
  priority: KanbanPriority;
}

/** Longest task text the board accepts, typed or loaded. */
export const MAX_TASK_TEXT = 120;
/** Most tasks a saved board may hold. Caps how much a tampered save can make us render. */
export const MAX_TASKS = 200;

const COLUMNS = new Set<unknown>(["todo", "doing", "done"]);
const PRIORITIES = new Set<unknown>(["low", "med", "high"]);

/**
 * A saved Kanban board, or null when the save is not a list at all (the caller then
 * uses its starter tasks).
 *
 * Pseudocode:
 *   not an array             -> null
 *   for each entry (up to MAX_TASKS):
 *     keep it only if id and text are strings and column and priority are known values
 *     trim the text and cut it to MAX_TASK_TEXT; drop it if that leaves nothing
 *     drop repeats of an id already kept (React keys must be unique)
 * O(n) with a Set for the duplicate check.
 */
export function sanitizeTasks(raw: unknown): KanbanTask[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const tasks: KanbanTask[] = [];
  for (const item of raw.slice(0, MAX_TASKS)) {
    if (typeof item !== "object" || item === null) continue;
    const { id, text, column, priority } = item as Record<string, unknown>;
    if (typeof id !== "string" || id.length === 0 || id.length > 64 || seen.has(id)) continue;
    if (typeof text !== "string" || !COLUMNS.has(column) || !PRIORITIES.has(priority)) continue;
    const clean = text.trim().slice(0, MAX_TASK_TEXT);
    if (!clean) continue;
    seen.add(id);
    tasks.push({ id, text: clean, column: column as KanbanColumn, priority: priority as KanbanPriority });
  }
  return tasks;
}
