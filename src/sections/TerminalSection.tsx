/**
 * @file Section wrapper around the interactive terminal.
 *
 * Only layout lives here. The terminal UI is src/terminal/Terminal.tsx, and the command
 * interpreter it runs is the pure module src/terminal/commands.ts. Keeping the
 * interpreter free of React and the DOM is what makes it easy to unit test.
 */
import { Terminal } from "../terminal/Terminal";
import { Reveal } from "../components/Reveal";
import { SectionHeading } from "../components/SectionHeading";

// Heading "04 Terminal", then the terminal itself, indented to line up with the other sections.
export function TerminalSection() {
  return (
    <section id="terminal" className="mx-auto max-w-[1400px] scroll-mt-20 px-5 py-28 sm:px-10">
      <SectionHeading index="04" label="Terminal" title="Prefer a keyboard?">
        A real little shell with history and tab completion, and it can drive this whole site. Type <code className="font-mono text-text">help</code> to start, then go hunting for the hidden commands.
      </SectionHeading>
      <div className="md:pl-[10rem]">
        <Reveal className="md:ml-4">
          <Terminal />
        </Reveal>
      </div>
    </section>
  );
}
