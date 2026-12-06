/**
 * @file Side effects for terminal commands and command palette actions.
 *
 * Commands in commands.ts are pure: they take input and return lines of text plus an
 * optional `Action` object describing what should happen (scroll somewhere, change the
 * scene, open a game). This module is the one place that actually performs those
 * actions. Splitting "decide" from "do" means the interpreter can be tested without a
 * browser, and the terminal and the command palette share the same effects.
 */
import type { Action } from "./commands";
import { applyScene } from "../lib/scene";
import { openItem } from "../lib/launcher";
import { scrollToSection, setMatrix } from "../lib/effects";

/**
 * Executes the side effect a command asked for. `clear` is handled by the terminal itself.
 *
 * Pseudocode (one branch per action type):
 *   navigate -> smooth scroll to the section
 *   scene    -> switch the background scene and palette
 *   open     -> open the game or tool window
 *   matrix   -> start the Matrix rain
 */
export function performAction(action: Action) {
  // `Action` is a discriminated union: TypeScript narrows `action` inside each case, so
  // `action.target` only exists for "navigate", `action.value` for "scene", and so on.
  switch (action.type) {
    case "navigate":
      scrollToSection(action.target);
      break;
    case "scene":
      applyScene(action.value);
      break;
    case "open":
      openItem(action.id);
      break;
    case "matrix":
      setMatrix(true);
      break;
    // The terminal clears its own scrollback, so there is nothing global to do here.
    case "clear":
      break;
  }
}
