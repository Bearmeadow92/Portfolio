/**
 * @file Launcher state: which game or app window is open, if any.
 *
 * Any module can open a window by id (cards, the terminal, the command palette)
 * without prop drilling or a context provider.
 *
 * The state is a single value: the id of the open window ("firewall", "subnet", ...)
 * or null when nothing is open. Only one window can be open at a time, which keeps the
 * model simple: opening a new one simply replaces the old id.
 *
 * Flow when a visitor clicks "Play" on Firewall Defender:
 *   1. Work.tsx calls openItem("firewall").
 *   2. The store notifies its subscribers.
 *   3. Launcher.tsx (subscribed via useActiveItem) re-renders and shows the window.
 *   4. Backdrop.tsx (also subscribed) pauses the background art to free the GPU.
 *   5. Closing the window calls closeItem(), and both react again.
 */
import { createStore, useStore } from "./store";

const launcherStore = createStore<string | null>(null);

// Three tiny wrappers, so callers never touch the store directly.
export const openItem = (id: string) => launcherStore.set(id);
export const closeItem = () => launcherStore.set(null);
export const useActiveItem = () => useStore(launcherStore);
