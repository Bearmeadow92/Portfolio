/**
 * @file Maps catalog ids to lazily loaded React components (code splitting).
 *
 * Why: the games and tools are most of the site's code, but a visitor may never open
 * one. Each `import()` below becomes a separate file in the build, downloaded the first
 * time that window opens (or when the visitor hovers its row, via preload). The first
 * page load stays small and fast.
 *
 * Flow when a window opens:
 *   Launcher renders registry["firewall"] -> React.lazy calls the loader ->
 *   the browser downloads that chunk -> <Suspense> shows "Loading" -> the game renders.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

// A function that downloads a module whose default export is a React component.
type Loader = () => Promise<{ default: ComponentType }>;

/** One import per game or app. Vite turns each into its own chunk, downloaded only when needed. */
const loaders: Record<string, Loader> = {
  firewall: () => import("../games/FirewallDefender"),
  signalhunt: () => import("../games/SignalHunt"),
  bytebreaker: () => import("../games/ByteBreaker"),
  memory: () => import("../games/CipherMemory"),
  password: () => import("../apps/PasswordLab"),
  crypto: () => import("../apps/CryptoKit"),
  subnet: () => import("../apps/SubnetCalc"),
  kanban: () => import("../apps/KanbanBoard"),
};

// React.lazy wraps each loader so the component can render inside <Suspense>. The
// first render triggers the download, and Suspense shows a fallback until it arrives.
export const registry: Record<string, LazyExoticComponent<ComponentType>> = Object.fromEntries(
  Object.entries(loaders).map(([id, load]) => [id, lazy(load)]),
);

/** Warm a chunk on hover or focus so the window opens instantly on click. */
export function preload(id: string) {
  // Calling the loader starts the download. The browser caches the module, so the later
  // real import resolves instantly. `void` marks the promise as intentionally unawaited.
  void loaders[id]?.();
}
