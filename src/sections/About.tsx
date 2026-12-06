/**
 * @file About: who Jesse is, in as few words as possible.
 *
 * Every word shown here comes from src/data/profile.ts and src/data/timeline.ts. The
 * component is layout only, so updating the story never means touching JSX.
 *
 * Layout: a two column grid on medium screens and up, a narrow column for small labels
 * ("Path", "Off the clock") and a wide one for content. On phones it collapses to a
 * single column. Reveal fades each block in as it scrolls into view.
 */
import { profile } from "../data/profile";
import { timeline } from "../data/timeline";
import { Reveal } from "../components/Reveal";
import { SectionHeading } from "../components/SectionHeading";

// Pseudocode (top to bottom of the section):
//   heading "02 About"
//   lead sentence (large), then the three body paragraphs in columns
//   the "How this site was built" note
//   "Path": one row per timeline entry (when, what, where)
//   "Off the clock": numbered cards from profile.offTheClock
export function About() {
  return (
    <section id="about" className="mx-auto max-w-[1400px] scroll-mt-20 px-5 py-28 sm:px-10">
      <SectionHeading index="02" label="About" title="Learning out loud." />

      <div className="grid gap-x-4 gap-y-14 md:grid-cols-[10rem_1fr]">
        {/* Empty spacer in the label column, so the lead paragraph lines up with the content column. */}
        <div className="hidden md:block" aria-hidden />
        <div>
          <Reveal>
            <p className="max-w-4xl text-2xl leading-snug sm:text-[2rem] sm:leading-[1.25]">{profile.about.lead}</p>
          </Reveal>
          <Reveal className="mt-10 grid max-w-5xl gap-8 text-muted md:grid-cols-3" delay={80}>
            {profile.about.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </Reveal>
          {/* How the site was made, stated plainly: directed by Jesse, coded with AI. */}
          <Reveal className="mt-10 max-w-3xl border-l-2 border-accent pl-5" delay={120}>
            <p className="label mb-2 text-accent">How this site was built</p>
            <p className="text-muted">{profile.builtWith.long}</p>
          </Reveal>
        </div>

        <p className="label pt-1 opacity-70">Path</p>
        <Reveal>
          <ol className="border-b border-border">
            {/* Titles are unique, so they work as stable React keys. */}
            {timeline.map((entry) => (
              <li key={entry.title} className="grid grid-cols-[6.5rem_1fr] items-baseline gap-x-6 border-t border-border py-4 sm:grid-cols-[9rem_1fr_1fr]">
                <span className="label opacity-70">{entry.period}</span>
                <span className="font-display text-xl font-medium tracking-tight">{entry.title}</span>
                <span className="col-start-2 text-muted sm:col-start-3">{entry.org}</span>
              </li>
            ))}
          </ol>
        </Reveal>

        <p className="label pt-1 opacity-70">Off the clock</p>
        <Reveal>
          <ul className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {profile.offTheClock.map((item, i) => (
              <li key={item.title} className="grid grid-cols-[2rem_1fr] gap-x-3">
                <span className="label pt-1.5 text-accent">0{i + 1}</span>
                <div>
                  <h3 className="font-display text-xl font-medium tracking-tight">{item.title}</h3>
                  <p className="mt-1 text-muted">{item.note}</p>
                </div>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
