/**
 * @file Page footer: copyright, the AI disclosure line, and the name of the current scene.
 *
 * The disclosure text lives in data/profile.ts (builtWith), so the footer, the About
 * section, and the terminal's `credits` command always say the same thing.
 * The tooltip on the last line is a hint for a hidden easter egg (see useKonami).
 */
import { profile } from "../data/profile";
import { sceneName, useScene } from "../lib/scene";

// Three short lines: copyright with the current year, the AI disclosure, and the scene
// name (which updates live, since it reads the scene store).
export function Footer() {
  const scene = useScene();
  return (
    <footer className="border-t border-border">
      <div className="label mx-auto flex max-w-[1400px] flex-col gap-3 px-5 py-8 opacity-70 sm:flex-row sm:items-center sm:justify-between sm:px-10">
        <p>
          © {new Date().getFullYear()} {profile.name} / {profile.brand}
        </p>
        <p>{profile.builtWith.short}</p>
        <p title="Up, up, down, down, left, right, left, right, B, A">Now showing: {sceneName(scene)}</p>
      </div>
    </footer>
  );
}
