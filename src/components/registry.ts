/**
 * @file Maps catalog ids to lazily loaded React components (code splitting).
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

type Loader = () => Promise<{ default: ComponentType }>;

/** One import per game or app. Vite turns each into its own chunk, downloaded only when needed. */
const loaders: Record<string, Loader> = {
  firewall: () => import("../games/FirewallDefender"),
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
