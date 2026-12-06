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
  { name: "React", category: "Frontend", note: "The UI library this site is built on." },
  { name: "HTML5", category: "Frontend", note: "Semantic markup, canvas, and dialog." },
  { name: "CSS / Tailwind", category: "Frontend", note: "Theming with CSS variables and responsive layouts." },
  { name: "Astro", category: "Frontend", note: "Static, content first sites." },
  { name: "Python", category: "Languages", note: "Scripting and automation." },
  { name: "JavaScript / TypeScript", category: "Languages", note: "The languages this site is written in." },
  { name: "Java", category: "Languages", note: "Object oriented programming and data structures." },
  { name: "C++", category: "Languages", note: "Memory management and lower level code." },
  { name: "Rust", category: "Languages", note: "Learning now: ownership and borrowing." },
  { name: "Network Security", category: "Security", note: "Subnetting, firewalls, and traffic analysis." },
  { name: "Secure Coding", category: "Security", note: "Input validation, least privilege, OWASP Top 10." },
  { name: "Cryptography", category: "Security", note: "Hashing, encoding, and entropy." },
  { name: "Linux", category: "Tools", note: "Home lab servers, permissions, and services." },
  { name: "PowerShell", category: "Tools", note: "Windows administration and IT automation." },
  { name: "Git / GitHub", category: "Tools", note: "Branches, pull requests, and CI on this repo." },
  { name: "Netlify", category: "Tools", note: "Deploys, previews, forms, and security headers." },
];

// Column order in the Skills section, left to right.
export const skillCategories: readonly SkillCategory[] = ["Frontend", "Languages", "Security", "Tools"];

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
