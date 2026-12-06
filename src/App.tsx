/**
 * @file Root component. Composes the page sections and mounts the global layers:
 * the generative backdrop, the cursor ring, the game and app launcher, the command
 * palette, and the Matrix rain easter egg.
 *
 * Layout and layering: the Backdrop is a fixed, full screen WebGL canvas behind
 * everything (z-index below the content). Sections render in normal document flow on
 * top of it. The Launcher (game and tool windows), command palette, Matrix rain and
 * cursor ring are global overlays that live outside <main>, because any section, the
 * terminal, or a keyboard shortcut can open them.
 *
 * App holds no state of its own. Shared state (current scene, open window, mute flag)
 * lives in tiny external stores in src/lib, so opening a game never re-renders the page.
 *
 * Render order, top of the file to the bottom of the screen stack:
 *   1. Skip link        Hidden until the first Tab press. Accessibility.
 *   2. Backdrop         The live WebGL art, fixed behind everything.
 *   3. Navbar           Sticky top bar.
 *   4. <main>           The page itself: Hero, Work, About, Skills, Terminal, Contact.
 *   5. Footer
 *   6. Overlays         Launcher (game and tool windows), Command palette (Ctrl+K),
 *                       Matrix rain (Konami code), and the custom cursor ring.
 * Later siblings paint on top of earlier ones, which is why the overlays come last.
 */
import { useCallback } from "react";
import { Backdrop } from "./art/Backdrop";
import { CommandPalette } from "./components/CommandPalette";
import { CursorRing } from "./components/CursorRing";
import { Launcher } from "./components/Launcher";
import { MatrixRain } from "./components/MatrixRain";
import { Navbar } from "./components/Navbar";
import { useKonami } from "./hooks/useKonami";
import { setMatrix } from "./lib/effects";
import { About } from "./sections/About";
import { Contact } from "./sections/Contact";
import { Footer } from "./sections/Footer";
import { Hero } from "./sections/Hero";
import { Skills } from "./sections/Skills";
import { TerminalSection } from "./sections/TerminalSection";
import { Work } from "./sections/Work";

export default function App() {
  // Listen for the Konami code anywhere on the page. useCallback keeps the handler's
  // identity stable, so the hook does not tear down and re-add its key listener on render.
  useKonami(useCallback(() => setMatrix(true), []));

  return (
    <>
      {/* Skip link for keyboard and screen reader users: hidden until focused (the first
          Tab press), then it jumps straight past the navbar to the main content. */}
      <a href="#main" className="label sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:bg-accent focus:px-4 focus:py-2 focus:text-bg">
        Skip to content
      </a>
      <Backdrop />
      <Navbar />
      {/* Sections in reading order. Each has an id that the navbar and `goto` scroll to. */}
      <main id="main">
        <Hero />
        <Work />
        <About />
        <Skills />
        <TerminalSection />
        <Contact />
      </main>
      <Footer />
      {/* Global overlays. Each one renders nothing until its store says it is open. */}
      <Launcher />
      <CommandPalette />
      <MatrixRain />
      <CursorRing />
    </>
  );
}
