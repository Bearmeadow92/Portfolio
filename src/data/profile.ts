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
    lead: "I learned tech the hard way, one broken lab at a time. Now I want to build software with security baked in from the first line, and pass along what I learn.",
    body: [
      "It started in my home lab. I spun up servers, broke them, read the logs, and rebuilt them until the pieces made sense. That habit of digging until I truly understand something stuck with me, and it shapes how I approach every problem.",
      "I earned my B.S. in Cybersecurity from Southern New Hampshire University in May 2026. I think about how software can fail before it ships, so the people using it never have to. Validate the input, limit the access, plan for the bad day.",
      "The part I care about most is people. I love helping folks who are just starting out, whether that is untangling a lab, a bug, or a career question. The best thing you can do with a hard won lesson is hand it forward.",
    ],
  },
  /** Life outside of work. Short, true, and specific beats long and polished. */
  offTheClock: [
    { title: "Home lab", note: "Where I learn by breaking things on purpose, then fixing them properly." },
    { title: "Games", note: "I play them and take them apart to see how they tick. The arcade on this site grew from that." },
    { title: "Wrenching", note: "Engines taught me patience. Understand the whole system first, then pick up the wrench." },
    { title: "Helping others", note: "Getting someone unstuck on their first lab or first bug is one of my favorite things." },
  ],
  /**
   * How the site was made. Shown in About, the footer, and the terminal (`credits`).
   * Honesty matters here: the code was written by an AI pair programmer under Jesse's
   * direction, and the site says so plainly.
   */
  builtWith: {
    short: "Designed and directed by Jesse. Coded with Claude Code, an AI pair programmer.",
    long: "I designed and directed this site, and it was coded with Claude Code, an AI pair programmer. I chose the ideas, the look, and every change, tested each one, and sent back what was not right. The code is open on GitHub with comments explaining how every piece works, so you can see exactly what was built and how.",
  },
} as const;

// The type of the object above, for any code that wants to accept a profile shape.
// `as const` above makes every value read-only and its exact literal type.
export type Profile = typeof profile;
