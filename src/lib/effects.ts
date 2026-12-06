/**
 * @file Small site-wide effects: the Matrix rain toggle and smooth section scrolling.
 *
 * Both are tiny on purpose. Anything in the app (the terminal's `matrix` command, the
 * Konami code, the navbar, the command palette) can import these functions directly,
 * with no React context or props needed to reach them.
 */
import { createStore, useStore } from "./store";

/** Toggles the full screen Matrix rain easter egg. */
// A store holding one boolean: true while the rain is showing.
//   setMatrix(true)  -> every component using useMatrix() re-renders with `true`
//   MatrixRain sees true -> draws the rain, then calls setMatrix(false) when done
const matrixStore = createStore(false);
export const setMatrix = (on: boolean) => matrixStore.set(on);
export const useMatrix = () => useStore(matrixStore);

/**
 * Smoothly scrolls to a section by id.
 *
 * Pseudocode:
 *   if id is "home": scroll the window to the very top
 *   else: find the element with that id and scroll it into view (if it exists)
 */
export function scrollToSection(id: string) {
  // "home" scrolls to the very top so the header sits at rest. Other sections use
  // scrollIntoView, which respects each section's scroll-margin-top.
  if (id === "home") window.scrollTo({ top: 0, behavior: "smooth" });
  else document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}
