/// <reference types="vitest/config" />
/**
 * @file Build and test configuration for Vite (the dev server and bundler) and Vitest
 * (the test runner, which reuses this same config).
 *
 * What happens on `npm run build`:
 *   1. Vite starts at index.html and follows every import, starting from src/main.tsx.
 *   2. The React plugin compiles JSX and TypeScript into plain JavaScript.
 *   3. The Tailwind plugin scans the source for class names and generates only the CSS
 *      those classes need.
 *   4. Everything is bundled, minified, and written to dist/ with hashed file names
 *      (e.g. index-BWIKbVj0.js), which is what lets netlify.toml cache them forever.
 *
 * What happens on `npm test`:
 *   Vitest finds every src/**\/*.test.ts file and runs it in plain Node. The tests only
 *   cover pure logic (no DOM), so a browser environment is not needed and tests stay fast.
 */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // react(): JSX, TypeScript, and Fast Refresh (edits appear without a page reload).
  // tailwindcss(): Tailwind v4 runs as a Vite plugin, so no PostCSS config is needed.
  plugins: [react(), tailwindcss()],
  test: {
    // Plain Node, no simulated browser: the tested code never touches the DOM.
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
