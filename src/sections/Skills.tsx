/**
 * @file Skills: four plain columns, and a ticker of the browser APIs this site uses.
 *
 * Each skill shows a one line note instead of a proficiency bar. Self rated scores are
 * guesses dressed up as data, so the site leaves them out.
 */
import { skillCategories, skillsByCategory } from "../data/skills";
import { Reveal } from "../components/Reveal";
import { SectionHeading } from "../components/SectionHeading";

/** Native browser APIs used across this site. No game engine, no UI kit, no chart library. */
const WEB_APIS = [
  "WebGL2", "GLSL shaders", "Canvas 2D", "requestAnimationFrame", "Web Audio", "<dialog>", "Drag and Drop",
  "Web Crypto", "IntersectionObserver", "Clipboard", "Fullscreen", "Page Visibility", "Pointer Events",
  "Typed Arrays", "localStorage", "matchMedia",
];

// Pseudocode:
//   heading "03 Skills"
//   for each category (Security, Languages, Frontend, Tools): a column listing every
//     skill in it with its one line note
//   a scrolling ticker of the browser APIs the site uses
export function Skills() {
  return (
    <section id="skills" className="scroll-mt-20 py-28">
      <div className="mx-auto max-w-[1400px] px-5 sm:px-10">
        <SectionHeading index="03" label="Skills" title="What's in my toolbox.">
          Languages and tools I have studied, used in my home lab, or put to work on this site. No made up percentages, just where each one fits. Happy to talk about any of them.
        </SectionHeading>

        <div className="grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          {skillCategories.map((category, c) => (
            // Each column fades in slightly after the one before it (a 70 ms stagger).
            <Reveal key={category} delay={c * 70}>
              <h3 className="label mb-2 text-accent">{category}</h3>
              <ul>
                {/* O(1) lookup: the per-category lists were indexed once at module load. */}
                {skillsByCategory.get(category)!.map((skill) => (
                  <li key={skill.name} className="border-t border-border py-3">
                    <span className="block font-medium">{skill.name}</span>
                    <span className="mt-0.5 block text-sm text-muted">{skill.note}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>
      </div>

      {/* Ticker. The list is rendered twice so the loop is seamless. The copy is hidden from screen readers. */}
      <div className="mt-24 overflow-hidden border-y border-border py-5">
        <p className="sr-only">Browser APIs used on this site: {WEB_APIS.join(", ")}.</p>
        <div className="marquee" aria-hidden>
          {[0, 1].map((copy) => (
            <ul key={copy} className="flex shrink-0">
              {WEB_APIS.map((api) => (
                <li key={api} className="display flex items-center whitespace-nowrap text-3xl sm:text-5xl">
                  <span className="px-6">{api}</span>
                  <span className="h-2 w-2 bg-accent" />
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
