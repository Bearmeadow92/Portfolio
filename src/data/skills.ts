/**
 * @file Skills shown in the Skills section and the terminal `skills` command.
 *
 * There are deliberately no proficiency scores. Numbers like "React 88%" are made up
 * on most portfolios, so each skill gets one plain line of context instead: where it
 * was learned or how it is used. To add a skill, append to `skills`. The category
 * index below updates automatically.
 */

export type SkillCategory = "Frontend" | "Languages" | "Security" | "Tools";

export interface Skill {
  name: string;
  category: SkillCategory;
  /** One honest line of context: where this was learned or how it is used. */
  note: string;
}

export const skills: readonly Skill[] = [
  // Security leads: it is the degree, the certification in progress, and the hands on work.
  { name: "CompTIA Security+", category: "Security", note: "Studying for the exam now." },
  { name: "Network Security", category: "Security", note: "Firewall rules, IDS/IPS, and deep packet inspection on my own network." },
  { name: "Traffic Analysis", category: "Security", note: "Wireshark captures: following streams and spotting traffic that does not belong." },
  { name: "Offensive Security Labs", category: "Security", note: "Nmap, Metasploit, and Kali against lab targets, so I know what defenders face." },
  { name: "Endpoint Security", category: "Security", note: "Microsoft Defender and Sophos MDR: endpoint protection, alerts, and response." },
  { name: "Secure Coding", category: "Security", note: "Hardened this site against the OWASP Top 10: strict CSP, Trusted Types, validated input." },
  { name: "Cryptography", category: "Security", note: "Hashing, encoding, and entropy, put to work in the Crypto Kit and Password Lab." },
  { name: "JavaScript / TypeScript", category: "Languages", note: "Every tool and game in the Work section, with unit tests behind the logic." },
  { name: "Python", category: "Languages", note: "Scripting and automation." },
  { name: "Java", category: "Languages", note: "Object oriented programming and data structures." },
  { name: "C++", category: "Languages", note: "Memory management and lower level code." },
  { name: "Rust", category: "Languages", note: "Learning now: ownership and borrowing." },
  { name: "React", category: "Frontend", note: "Built this site: four tools, four games, and a terminal." },
  { name: "HTML5", category: "Frontend", note: "Semantic, accessible markup, canvas games, and native dialogs." },
  { name: "CSS / Tailwind", category: "Frontend", note: "Theming with CSS variables and responsive layouts." },
  { name: "Astro", category: "Frontend", note: "Static, content first sites." },
  { name: "Home Lab", category: "Tools", note: "UniFi Dream Machine and a Synology NAS: firewall, threat management, DNS ad blocking." },
  { name: "Linux", category: "Tools", note: "Command line, permissions, and services, with Kali for security labs." },
  { name: "PowerShell", category: "Tools", note: "Windows administration and IT automation." },
  { name: "Git / GitHub Actions", category: "Tools", note: "Pull request workflow, SHA pinned CI, and Dependabot auto-merge on this repo." },
  { name: "Netlify", category: "Tools", note: "Deploys, previews, forms, and security headers." },
];

// Column order in the Skills section, left to right.
export const skillCategories: readonly SkillCategory[] = ["Security", "Languages", "Frontend", "Tools"];

/**
 * Skills grouped by category, built once at module load in a single O(n) pass.
 * Rendering a column is then an O(1) Map lookup instead of an O(n) `filter` per render.
 */
export const skillsByCategory: ReadonlyMap<SkillCategory, readonly Skill[]> = (() => {
  // Start every category with an empty list so a category with no skills still renders.
  const index = new Map<SkillCategory, Skill[]>(skillCategories.map((c) => [c, []]));
  // The non-null assertion is safe: every category was seeded on the line above.
  for (const skill of skills) index.get(skill.category)!.push(skill);
  return index;
})();
