/**
 * @file Application entry point. Applies the saved scene, then mounts React.
 *
 * Vite loads this module from index.html (`<script type="module" src="/src/main.tsx">`).
 *
 * Pseudocode:
 *   1. Import the global stylesheet (Tailwind plus our design tokens).
 *   2. Read the visitor's saved scene (Breach, Glyph, Drivetrain, or Chrome) and write
 *      its palette onto <html> right now, synchronously.
 *   3. Find <div id="root"> and render <App /> into it.
 *
 * Order matters: step 2 runs before React renders anything, so the very first painted
 * frame already has the right colors and the page never flashes the wrong palette.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyScene, getScene } from "./lib/scene";
import "./index.css";

// Step 2: set the scene before the first paint.
applyScene(getScene());

// Step 3: mount the app into <div id="root"> from index.html. The `!` tells TypeScript
// the element definitely exists (it is in the static HTML). StrictMode double-invokes
// effects in development only, which surfaces missing cleanup functions early.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
