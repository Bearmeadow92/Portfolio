/**
 * @file Scene state: which generative backdrop (and its color palette) is active.
 *
 * A scene is a `data-scene` attribute on <html>. The palette for each scene lives in
 * index.css as CSS variables, so switching scenes re-tints the whole interface with a
 * single attribute write and no React re-render. The WebGL backdrop subscribes to this
 * store and swaps its shader to match.
 */
import { createStore, useStore } from "./store";

// The list of scenes, in the order the scene switcher and `scene next` cycle through.
// Each one has an id (used in code, CSS and storage), a display name, and a blurb.
export const SCENES = [
  { id: "breach", name: "Breach", blurb: "A quiet network. Every few seconds an attack lands, spreads, and gets contained." },
  { id: "glyph", name: "Glyph", blurb: "A spinning donut drawn in text characters, in the spirit of donut.c." },
  { id: "drivetrain", name: "Drivetrain", blurb: "A V-twin engine cutaway in blueprint. Move fast or scroll to rev it." },
  { id: "chrome", name: "Chrome", blurb: "A machined chrome bolt, washer and nut. Sweep across to screw the nut along the thread." },
] as const;

// Derive the union type "breach" | "glyph" | "drivetrain" | "chrome" from the array
// itself (thanks to `as const`), so adding a scene updates the type automatically.
export type SceneId = (typeof SCENES)[number]["id"];

// localStorage key. Every key on the site starts with "ngt:" (NextGenTechnologist).
const STORAGE_KEY = "ngt:scene";

/** Type guard for untrusted strings, such as terminal input or saved settings. */
export const isScene = (v: string): v is SceneId => SCENES.some((s) => s.id === v);

/** Display name for a scene id. */
export const sceneName = (id: SceneId) => SCENES.find((s) => s.id === id)!.name;

/**
 * Picks the starting scene: the visitor's saved choice, or else a light or dark
 * scene matching their operating system preference.
 *
 * Pseudocode:
 *   if a valid scene id was saved before: use it
 *   else if the operating system is in light mode: use "glyph" (a light scene)
 *   else: use "breach" (dark)
 * The saved value is checked with isScene, because anyone can edit localStorage.
 */
function initialScene(): SceneId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && isScene(saved)) return saved;
    if (window.matchMedia("(prefers-color-scheme: light)").matches) return "glyph";
  } catch {
    /* Storage or matchMedia unavailable. Use the default. */
  }
  return "breach";
}

// The store itself. `typeof window === "undefined"` is a guard for non-browser
// environments (like the Node test runner), where localStorage does not exist.
const sceneStore = createStore<SceneId>(typeof window === "undefined" ? "breach" : initialScene());

/**
 * Switches the scene, saves the choice, and notifies subscribers. O(1).
 *
 * Pseudocode:
 *   1. set <html data-scene="..."> -> CSS swaps every color variable at once
 *   2. save the id to localStorage (ignore errors, e.g. private browsing)
 *   3. update the store -> the backdrop swaps its shader, the switcher updates its label
 */
export function applyScene(scene: SceneId) {
  // Writing data-scene on <html> switches every CSS variable in index.css at once, so
  // the whole site recolors in one style recalculation.
  document.documentElement.dataset.scene = scene;
  try {
    localStorage.setItem(STORAGE_KEY, scene);
  } catch {
    /* ignore */
  }
  sceneStore.set(scene);
}

/** Advances to the next (or previous) scene, wrapping around. */
export function cycleScene(step: 1 | -1 = 1) {
  const index = SCENES.findIndex((s) => s.id === sceneStore.get());
  // Adding SCENES.length before % keeps the index positive when stepping back from 0.
  applyScene(SCENES[(index + step + SCENES.length) % SCENES.length]!.id);
}

// Read the current scene outside React, or subscribe to it inside a component.
export const getScene = sceneStore.get;
export const useScene = () => useStore(sceneStore);
