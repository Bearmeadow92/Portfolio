/**
 * @file Application entry point. Applies the saved scene, then mounts React.
 *
 * Vite loads this module from index.html (`<script type="module" src="/src/main.tsx">`).
 * Order matters here: the scene palette is applied to <html> synchronously, before React
 * renders anything, so the very first painted frame already has the right colors.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyScene, getScene } from "./lib/scene";
import "./index.css";

// Set the scene before the first paint, so the page never flashes the wrong palette.
applyScene(getScene());

// Mount the app into <div id="root"> from index.html. The `!` tells TypeScript the
// element definitely exists (it is in the static HTML). StrictMode double-invokes effects
// in development only, which surfaces missing cleanup functions early.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
