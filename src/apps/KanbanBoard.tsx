/**
 * @file Mission Board: a Kanban task board.
 *
 * Uses the native HTML5 Drag and Drop API (no library), with arrow button fallbacks
 * so every action also works from the keyboard. Tasks persist in localStorage.
 *
 * Data model: one flat array of tasks, each tagged with the column it lives in. Moving
 * a card only changes its `column` field. Updates are immutable (map and filter return
 * new arrays), which is what lets React notice the change, and useLocalStorage writes
 * each new array back to the browser so the board survives a page reload.
 *
 * How drag and drop works: when a card starts dragging, its id is stored in the drag
 * event's dataTransfer. Each column listens for dragover (calling preventDefault is
 * what marks it as a valid drop target) and drop, where it reads the id back and moves
 * that task into itself.
 */
import { useMemo, useState } from "react";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { MAX_TASK_TEXT, MAX_TASKS, sanitizeTasks, type KanbanColumn, type KanbanPriority, type KanbanTask } from "../lib/sanitize";

type Column = KanbanColumn;
type Priority = KanbanPriority;
type Task = KanbanTask;

// The three columns, left to right, with their display title and heading color.
const COLUMNS: { id: Column; title: string; accent: string }[] = [
  { id: "todo", title: "Backlog", accent: "text-muted" },
  { id: "doing", title: "In progress", accent: "text-accent" },
  { id: "done", title: "Shipped", accent: "text-good" },
];

// Border and text color for each priority tag: green low, amber medium, red high.
const PRIORITY_STYLES: Record<Priority, string> = { low: "border-good/50 text-good", med: "border-warn/50 text-warn", high: "border-bad/50 text-bad" };
/** Clicking a priority tag cycles low, med, high, and back to low. */
const NEXT_PRIORITY: Record<Priority, Priority> = { low: "med", med: "high", high: "low" };

/** Starter tasks shown on a first visit (and after "Reset board"). */
const SEED: Task[] = [
  { id: "1", text: "Polish portfolio README", column: "done", priority: "med" },
  { id: "2", text: "Apply to software engineer roles", column: "doing", priority: "high" },
  { id: "3", text: "Write blog post about canvas game loops", column: "todo", priority: "low" },
  { id: "4", text: "Practice data structures and algorithms", column: "todo", priority: "med" },
];

/**
 * Pseudocode:
 *   tasks = the saved list from localStorage (or the starter tasks)
 *   group the tasks by column once per change
 *   load           -> the saved board is untrusted, so sanitizeTasks checks every card
 *   Add form       -> trim, cap at 120 characters, append to Backlog with medium priority
 *   drag a card    -> remember its id; drop on a column -> move that id into the column
 *   arrow buttons  -> move one column left or right (the keyboard way to do the same)
 *   priority tag   -> cycle low -> med -> high -> low
 *   x button       -> delete; "Reset board" -> back to the starter tasks
 * Every change produces a new array, which useLocalStorage saves automatically.
 */
export default function KanbanBoard() {
  const [tasks, setTasks, resetTasks] = useLocalStorage<Task[]>("ngt:kanban", SEED, sanitizeTasks);
  const [draft, setDraft] = useState("");
  // The column a card is currently dragged over, so it can be highlighted as a drop target.
  const [dragOver, setDragOver] = useState<Column | null>(null);

  /**
   * Group tasks by column in a single O(n) pass. The naive approach filters the whole
   * list once per column, which is O(columns * n) on every render.
   */
  const byColumn = useMemo(() => {
    const groups: Record<Column, Task[]> = { todo: [], doing: [], done: [] };
    for (const task of tasks) groups[task.column].push(task);
    return groups;
  }, [tasks]);

  // Small immutable helpers. Each one returns a new array instead of editing in place.
  // They are O(n) in the number of tasks, which is tiny for a personal board.
  const move = (id: string, column: Column) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, column } : t)));
  const remove = (id: string) => setTasks((ts) => ts.filter((t) => t.id !== id));
  const cyclePriority = (id: string) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, priority: NEXT_PRIORITY[t.priority] } : t)));

  /** Adds a task from the form. Input is trimmed and length capped before it is stored. */
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim().slice(0, MAX_TASK_TEXT);
    if (!text) return;
    // React escapes text when rendering, so task text is safe to show even if someone
    // types HTML into it. The cap just keeps one card from swallowing the board.
    // The board holds at most MAX_TASKS cards, the same limit the loader enforces.
    setTasks((ts) => (ts.length >= MAX_TASKS ? ts : [...ts, { id: crypto.randomUUID(), text, column: "todo", priority: "med" }]));
    setDraft("");
  };

  /** Keyboard friendly alternative to dragging: move a task one column left or right. */
  const shift = (task: Task, dir: -1 | 1) => {
    const idx = COLUMNS.findIndex((c) => c.id === task.column) + dir;
    const target = COLUMNS[idx];
    if (target) move(task.id, target.id);
  };

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="flex gap-2">
        <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a task and press Enter" maxLength={MAX_TASK_TEXT} aria-label="New task" />
        <button className="btn btn-primary shrink-0 !py-2" type="submit">Add</button>
      </form>

      <div className="grid gap-3 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const items = byColumn[col.id];
          return (
            <section
              key={col.id}
              aria-label={col.title}
              onDragOver={(e) => {
                // Without preventDefault the browser refuses the drop. This also highlights the column.
                e.preventDefault();
                setDragOver(col.id);
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                // The dragged task's id travels in the drag event's data payload.
                const id = e.dataTransfer.getData("text/plain");
                if (id) move(id, col.id);
                setDragOver(null);
              }}
              className={`panel min-h-40 p-3 transition-colors ${dragOver === col.id ? "border-accent bg-accent/5" : ""}`}
            >
              <h4 className={`mb-2 flex justify-between font-mono text-sm ${col.accent}`}>
                {col.title} <span className="text-muted">{items.length}</span>
              </h4>
              <ul className="space-y-2">
                {items.map((t) => (
                  <li
                    key={t.id}
                    draggable
                    onDragStart={(e) => {
                      // Attach this card's id to the drag, so the column it lands on knows what moved.
                      e.dataTransfer.setData("text/plain", t.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="group cursor-grab border border-border bg-bg p-2 text-sm active:cursor-grabbing"
                  >
                    <p className={t.column === "done" ? "text-muted line-through" : ""}>{t.text}</p>
                    <div className="mt-2 flex items-center gap-1">
                      <button onClick={() => cyclePriority(t.id)} className={`chip !px-2 !py-0 ${PRIORITY_STYLES[t.priority]}`} title="Change priority">
                        {t.priority}
                      </button>
                      <span className="flex-1" />
                      <button onClick={() => shift(t, -1)} disabled={col.id === "todo"} className="px-1 text-muted hover:text-accent disabled:opacity-20" aria-label="Move left">←</button>
                      <button onClick={() => shift(t, 1)} disabled={col.id === "done"} className="px-1 text-muted hover:text-accent disabled:opacity-20" aria-label="Move right">→</button>
                      <button onClick={() => remove(t.id)} className="px-1 text-muted hover:text-bad" aria-label="Delete task">✕</button>
                    </div>
                  </li>
                ))}
                {items.length === 0 && <li className=" border border-dashed border-border p-3 text-center text-xs text-muted">Drop tasks here</li>}
              </ul>
            </section>
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-muted">
        <span>Drag cards between columns. Saved automatically in your browser.</span>
        <button onClick={resetTasks} className="hover:text-accent">Reset board</button>
      </div>
    </div>
  );
}
