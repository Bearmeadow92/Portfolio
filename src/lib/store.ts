/**
 * @file A minimal observable store.
 *
 * The observer pattern in about twenty lines: the store holds one value and a set of
 * listener functions. `set` swaps the value and calls every listener. React connects
 * through useSyncExternalStore, which subscribes a component and re-renders it when the
 * value changes. Components that do not read a store never re-render because of it,
 * which is the main advantage over putting global state in a React context.
 */
import { useSyncExternalStore } from "react";

/**
 * A minimal observable store (think a tiny Zustand) for app-wide state that many
 * unrelated components need, such as the scene or the open window. No provider needed.
 */
export function createStore<T>(initial: T) {
  // Private to this closure: nothing outside can change `state` except through set().
  let state = initial;
  // A Set, so adding and removing a listener is O(1) and nobody is subscribed twice.
  const listeners = new Set<() => void>();
  return {
    /** Current value. O(1). */
    get: () => state,
    /** Replaces the value and notifies subscribers, unless nothing changed. O(listeners). */
    set(next: T) {
      // Pseudocode: if the value is the same, stop (no pointless re-renders);
      // otherwise store it and call every listener.
      if (Object.is(next, state)) return;
      state = next;
      listeners.forEach((l) => l());
    },
    /** Registers a listener and returns an unsubscribe function. O(1) thanks to the Set. */
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Subscribes a component to a store. It re-renders only when the value changes. */
export function useStore<T>(store: ReturnType<typeof createStore<T>>) {
  // Arguments: how to subscribe, how to read the value on the client, and how to read it
  // during server rendering (the same here, since this site only renders in the browser).
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
