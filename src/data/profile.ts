/**
 * @file Single source of truth for personal info.
 *
 * Edit this file to update the whole site. Components never hardcode these values,
 * so a new job title or link is a one line change.
 *
 * Voice guide: warm and encouraging. Talk to the reader like a mentor who also happens
 * to be a solid engineer. Short sentences, real details, no buzzwords.
 */
export const profile = {
  name: "Jesse",
  brand: "NextGenTechnologist",
  role: "Cybersecurity grad",
  focus: "Software and security",
  /** Hero headline, one entry per line. */
  headline: ["Strong systems.", "Stronger people."],
  intro: "I'm Jesse. I care about secure, dependable software, and I love helping the next person find their way into tech.",
  /** GitHub username, used for the GitHub link in the Contact section. */
  github: "Bearmeadow92",
  links: {
    github: "https://github.com/Bearmeadow92",
    /** Leave empty to hide the LinkedIn link. Add the full profile URL to show it. */
    linkedin: "",
    /** Leave empty to hide the email link in the Contact section. */
    email: "jadamsfletcher@gmail.com",
  },
  about: {
    /** Set large, so keep it to a sentence or two. */
    lead: "My path into tech started in the classroom, and I have kept building ever since. I want to make software that is secure from the first line, and help the next person find their way in.",
    body: [
      "It started with my B.S. in Cybersecurity at Southern New Hampshire University, which I finished in May 2026. The coursework taught me the fundamentals, and it also taught me a habit I still lean on. Dig until you truly understand how something works, then ask how it could break.",
      "Right now I am job hunting full time and still learning every day. My home lab keeps my skills sharp between applications. Whatever I build, I think about how it could fail before it ships, so the people using it never have to. Validate the input, limit the access, plan for the bad day.",
      "The part I care about most is people. I love helping folks who are just starting out, whether that is a confusing lab, a stubborn bug, or a career question. Getting into tech is a lot less scary when someone has your back, and I want to be that person.",
    ],
  },
  /** Life outside of work. Short, true, and specific beats long and polished. */
  offTheClock: [
    { title: "Home lab", note: "My practice space. I build things, break them on purpose, and fix them properly." },
    { title: "Games", note: "I play them and love taking them apart to see how they tick. The arcade on this site grew from that." },
    { title: "Helping others", note: "Getting someone unstuck on their first lab, first bug, or first job search is one of my favorite things." },
  ],
  /**
   * How the site was made. Shown in About, the footer, and the terminal (`credits`).
   * Honesty matters here: the code was written by an AI pair programmer under Jesse's
   * direction, and the site says so plainly.
   */
  builtWith: {
    short: "Designed and directed by Jesse. Coded with Claude Code, an AI pair programmer.",
    long: "I designed and directed this site, and it was coded with Claude Code, an AI pair programmer. I chose the ideas, the look, and every change, tested each one, and sent back what was not right. The full source is public on GitHub. Every file is commented in plain language, with step by step walkthroughs of the logic, so anyone can follow how it works, including me.",
  },
} as const;

// The type of the object above, for any code that wants to accept a profile shape.
// `as const` above makes every value read-only and its exact literal type.
export type Profile = typeof profile;
