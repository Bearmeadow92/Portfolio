/**
 * @file Metadata for every playable game and usable app.
 *
 * This file is data only. The React components are mapped to these ids in
 * `src/components/registry.ts`, which keeps the catalog importable from pure logic
 * (like the terminal interpreter) without pulling in any UI code.
 */
export type ItemKind = "game" | "app";

export interface CatalogItem {
  /** Stable id used by the launcher, the terminal `play` command, and high score keys. */
  id: string;
  kind: ItemKind;
  title: string;
  /** Short category shown beside the title in the work index. */
  tag: string;
  blurb: string;
  /** Technologies the item uses. Kept as data for the README and future detail views. */
  tech: string[];
  /** Engineering facts about the item. Each one should be verifiable in the code. */
  highlights: string[];
}

// To add a project: add an entry here, then map its id to a component in
// src/components/registry.ts. The Work section, terminal and palette pick it up.
export const catalog: readonly CatalogItem[] = [
  {
    id: "firewall",
    kind: "game",
    title: "Firewall Defender",
    tag: "Tower defense",
    blurb:
      "Build defenses on a live network map and hold the core against ten kinds of real world threats, from worms and DDoS floods to ransomware, rootkit, and zero-day bosses. Every threat teaches the real defense the first time it shows up.",
    tech: ["Canvas 2D", "Graph pathfinding", "Skill tree", "localStorage"],
    highlights: [
      "Threats route with a precomputed Dijkstra distance field",
      "Pure rules module, unit tested",
      "Research Lab save validated like untrusted input",
      "Cached glow sprites instead of shadowBlur",
      "Simulation runs outside React renders",
    ],
  },
  {
    id: "signalhunt",
    kind: "game",
    title: "Signal Hunt",
    tag: "SOC analyst",
    blurb:
      "Work the night shift in a security operations center. Real attacks hide inside a live stream of syslog, Windows, and Sysmon events. Flag the suspicious lines, search the history to connect them, then pick the response that actually stops each attack before it becomes a breach. Decoys punish guessing.",
    tech: ["React", "SVG", "Simulation loop", "Seeded tests", "a11y"],
    highlights: [
      "Eight attacks mapped to MITRE ATT&CK",
      "Real syslog, nginx, Windows, Sysmon, and Suricata logs",
      "SIEM style search and pivot",
      "Block, isolate, disable, or reset. Wrong calls cost time",
      "Live network map, threat gauge, and events graph",
      "Pure simulation, tested by a perfect analyst bot",
      "Only documentation IP ranges (RFC 5737)",
    ],
  },
  {
    id: "bytebreaker",
    kind: "game",
    title: "Byte Breaker",
    tag: "Arcade",
    blurb: "Squash bugs across eight levels with lasers, fireballs, and explosive chain reactions.",
    tech: ["Canvas 2D", "Grid collision", "Physics"],
    highlights: ["O(1) grid collision lookup", "Anti-tunneling sub-steps", "Cached offscreen brick layer"],
  },
  {
    id: "memory",
    kind: "game",
    title: "Cipher Memory",
    tag: "Arcade",
    blurb: "Match programming symbols across three tiers. In Staff mode, the cards scramble on you.",
    tech: ["React state", "CSS 3D transforms", "a11y"],
    highlights: ["Fisher-Yates shuffle", "Fully keyboard accessible", "Pure, unit tested rules"],
  },
  {
    id: "password",
    kind: "app",
    title: "Password Lab",
    tag: "Security",
    blurb: "Analyze password entropy and estimated crack time, then generate a truly random one.",
    tech: ["Web Crypto", "Entropy math", "useMemo"],
    highlights: ["Unbiased rejection sampling", "Detects common patterns", "Nothing leaves your browser"],
  },
  {
    id: "crypto",
    kind: "app",
    title: "Crypto Kit",
    tag: "Security",
    blurb: "Hash text with SHA-1 through SHA-512 and encode or decode Base64, hex, binary, URL, and ROT13.",
    tech: ["SubtleCrypto", "TextEncoder", "Async effects"],
    highlights: ["UTF-8 safe encoding", "Stale async results ignored", "Clipboard API"],
  },
  {
    id: "subnet",
    kind: "app",
    title: "Subnet Calculator",
    tag: "Networking",
    blurb: "Network, broadcast, host range, and a live binary view for any IPv4 CIDR block.",
    tech: ["Bitwise ops", "Unit tested", "Network+"],
    highlights: ["O(1) 32-bit math", "RFC 1918 and RFC 3021 aware", "Binary visualizer"],
  },
  {
    id: "kanban",
    kind: "app",
    title: "Mission Board",
    tag: "Productivity",
    blurb: "A drag and drop Kanban board that saves to your browser. Plan the work, ship the work.",
    tech: ["HTML5 Drag & Drop", "localStorage", "Custom hooks"],
    highlights: ["Keyboard fallback controls", "Persists between visits", "Priority tags"],
  },
];

/** Id to item index, built once so lookups are O(1) instead of an O(n) scan. */
const catalogIndex: ReadonlyMap<string, CatalogItem> = new Map(catalog.map((item) => [item.id, item]));

/** Looks up a game or app by id. O(1). */
export const findItem = (id: string) => catalogIndex.get(id);

/** Items of one kind, precomputed so section renders do no filtering. */
// Two O(n) filters run once when the module loads. Afterwards the Work section reads
// a ready made list instead of filtering on every render.
export const itemsByKind: Record<ItemKind, readonly CatalogItem[]> = {
  game: catalog.filter((c) => c.kind === "game"),
  app: catalog.filter((c) => c.kind === "app"),
};
