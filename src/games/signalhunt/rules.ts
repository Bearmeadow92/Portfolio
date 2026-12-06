/**
 * @file Signal Hunt rules: attack scenarios, background noise, decoys, shift scaling,
 * and the upgrades offered between shifts.
 *
 * The game in one paragraph: you are a SOC (security operations center) analyst on the
 * night shift. Server logs stream past. Most lines are routine, but hidden among them
 * are attacks that play out in stages, the way real intrusions do (recon, then access,
 * then a foothold, then the damage). Flag the suspicious lines, and once you have enough
 * evidence, contain the incident before its final stage lands.
 *
 * This file is data and pure functions only, so it can be unit tested. Randomness is
 * always passed in as `rng` (a function returning 0 to 1), never called directly.
 *
 * About the addresses: every "outside" IP comes from the ranges reserved for
 * documentation (RFC 5737: 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24), so the game
 * never prints an address that belongs to a real company. Attackers and harmless outside
 * services share those ranges on purpose: you have to judge behavior, not the number.
 */

/** A random source returning a number in [0, 1), like Math.random. */
export type Rng = () => number;

/** What containing an incident does, which also tells you what kind of entity it is. */
export type ContainAction = "Block IP" | "Isolate host" | "Disable account";

/** One stage of an attack: what the log line says, and how many lines it produces. */
export interface StageDef {
  /** Kill chain label shown on the incident card once you flag this stage. */
  label: string;
  /** The service that writes the log line (sshd, nginx, edr, ...). */
  svc: string;
  /** Message template. Placeholders: {ip} {host} {user} {n} {port}. */
  msg: string;
  /** Lines this stage emits. Brute force, for example, fails a few times. Default 1. */
  repeat?: number;
}

export interface ScenarioDef {
  id: string;
  name: string;
  /** First shift this scenario can appear in. */
  unlock: number;
  /** Which part of the context appears in the log's source column for every stage. */
  source: "ip" | "host" | "user";
  contain: ContainAction;
  /** Stages in order. The LAST stage is the impact: if it is logged, the attack succeeded. */
  stages: readonly StageDef[];
  /** Briefing tip: what this attack looks like in the logs. */
  tell: string;
  /** Field note after the incident: the real world defense. */
  defense: string;
}

/**
 * The attack library. Each scenario is a short kill chain written the way the log lines
 * would really read. New ones unlock as the shifts go on.
 */
export const SCENARIOS: readonly ScenarioDef[] = [
  {
    id: "bruteforce",
    name: "SSH brute force",
    unlock: 1,
    source: "ip",
    contain: "Block IP",
    stages: [
      { label: "Guessing", svc: "sshd", msg: "Failed password for root from {ip} port {port} ssh2", repeat: 3 },
      { label: "Access", svc: "sshd", msg: "Accepted password for root from {ip} port {port} ssh2" },
      { label: "Persistence", svc: "auth", msg: "New user 'svc-backup2' added by root, session from {ip}" },
      { label: "Exfiltration", svc: "fw", msg: "Outbound 2.4 GB from db-01 to {ip}:443" },
    ],
    tell: "Many failed logins from one address, then a success.",
    defense: "Use SSH keys instead of passwords, add MFA, and lock out repeated failures.",
  },
  {
    id: "webexploit",
    name: "Scan and web exploit",
    unlock: 1,
    source: "ip",
    contain: "Block IP",
    stages: [
      { label: "Port scan", svc: "fw", msg: "Dropped {n} connection attempts across 1,024 ports from {ip}" },
      { label: "Path traversal", svc: "nginx", msg: "{ip} GET /files?name=../../etc/passwd 200" },
      { label: "Web shell", svc: "nginx", msg: "{ip} POST /uploads/shell.php 201 (php file uploaded)" },
      { label: "Remote shell", svc: "edr", msg: "web-01: php-fpm spawned /bin/sh connected to {ip}:4444" },
    ],
    tell: "A port scan, then strange requests from the same address.",
    defense: "Validate file paths, never let uploads run as code, and alert on scans.",
  },
  {
    id: "phishing",
    name: "Phishing to ransomware",
    unlock: 2,
    source: "host",
    contain: "Isolate host",
    stages: [
      { label: "Delivery", svc: "mail", msg: "{host}: {user} opened invoice_{n}.docm from billing@paypa1-billing.com" },
      { label: "Execution", svc: "edr", msg: "{host}: WINWORD.EXE spawned powershell.exe -enc JABzAD0ATgBlAHcA" },
      { label: "Command and control", svc: "dns", msg: "{host} query x7f3a9.dyn-update.net (domain registered 2 days ago)" },
      { label: "Encryption", svc: "edr", msg: "{host}: shadow copies deleted, 3,812 files renamed *.locked" },
    ],
    tell: "An Office file that launches PowerShell. Documents should not run code.",
    defense: "Block macros in files from the internet, train people to report phish, and isolate infected machines fast.",
  },
  {
    id: "sqli",
    name: "SQL injection",
    unlock: 2,
    source: "ip",
    contain: "Block IP",
    stages: [
      { label: "Probing", svc: "nginx", msg: "{ip} GET /search?q=shoes' 500 (SQL syntax error)" },
      { label: "Injection", svc: "nginx", msg: "{ip} GET /search?q=' UNION SELECT email,hash FROM users-- 200" },
      { label: "Dumping", svc: "db", msg: "Query from web-01 returned {n},214 rows from users" },
      { label: "Exfiltration", svc: "fw", msg: "Outbound 860 MB from web-01 to {ip}:443" },
    ],
    tell: "Quotes and SQL keywords inside a web request.",
    defense: "Use parameterized queries, never build SQL from user input, and hide raw database errors.",
  },
  {
    id: "insider",
    name: "Insider data theft",
    unlock: 3,
    source: "user",
    contain: "Disable account",
    stages: [
      { label: "Collection", svc: "dlp", msg: "{user} opened {n} files in /finance/payroll in 3 minutes" },
      { label: "Staging", svc: "fs", msg: "{user} created payroll_export.zip (3.1 GB) on {host}" },
      { label: "Prep", svc: "usb", msg: "{user} connected a USB mass storage device to {host}" },
      { label: "Theft", svc: "dlp", msg: "{user} copied payroll_export.zip to removable drive" },
    ],
    tell: "A normal account suddenly touching far more data than usual.",
    defense: "Least privilege, data loss prevention, and alerts on unusual bulk access.",
  },
  {
    id: "takeover",
    name: "Account takeover",
    unlock: 3,
    source: "user",
    contain: "Disable account",
    stages: [
      { label: "Impossible travel", svc: "auth", msg: "{user} signed in from {ip} (Lagos), last sign in Boston 12 minutes ago" },
      { label: "Persistence", svc: "auth", msg: "{user} registered a new MFA device from {ip}" },
      { label: "Hiding", svc: "mail", msg: "{user} created inbox rule: forward *invoice* to an outside address, then delete" },
      { label: "Fraud", svc: "mail", msg: "{user} sent 'Urgent wire transfer, $48,500' to finance" },
    ],
    tell: "One account signing in from two places no one could travel between.",
    defense: "Flag impossible travel, use phishing resistant MFA, and review new inbox rules.",
  },
  {
    id: "worm",
    name: "Worm outbreak",
    unlock: 4,
    source: "host",
    contain: "Isolate host",
    stages: [
      { label: "Infection", svc: "edr", msg: "{host}: unsigned svch0st.exe started from C:\\Users\\Public" },
      { label: "Spreading", svc: "fw", msg: "{host} opened SMB connections to {n} machines on port 445 in 20s" },
      { label: "Credential theft", svc: "edr", msg: "{host}: process read lsass.exe memory" },
      { label: "Outbreak", svc: "edr", msg: "Same svch0st.exe now running on 37 machines" },
    ],
    tell: "A misspelled system process, then one machine talking to everyone.",
    defense: "Patch quickly, segment the network, and block SMB between workstations.",
  },
];

/**
 * Decoys: lines that LOOK suspicious but are normal. Flagging one costs you, and the
 * note explains why it was fine. Learning what normal looks like is half of the job.
 */
export interface DecoyDef {
  svc: string;
  msg: string;
  /** Source column template. */
  src: string;
  why: string;
}

export const DECOYS: readonly DecoyDef[] = [
  { svc: "sshd", src: "{lan}", msg: "Failed password for {user} from {lan} port {port} ssh2", why: "One failed login from inside the network is usually a typo." },
  { svc: "backup", src: "backup-02", msg: "Nightly backup sent 42 GB to backup-02.corp", why: "Large, scheduled transfers to an internal backup server are normal." },
  { svc: "fw", src: "10.0.0.5", msg: "Scheduled vulnerability scan from it-scanner (10.0.0.5)", why: "IT runs authorized scans on a schedule." },
  { svc: "edr", src: "{host}", msg: "{host}: powershell.exe Get-Service run by it-admin (signed script)", why: "Admins use PowerShell every day. Context matters." },
  { svc: "usb", src: "{host}", msg: "{user} connected a USB keyboard to {host}", why: "Not every USB device is storage." },
  { svc: "auth", src: "{user}", msg: "{user} signed in from {lan} after a password reset", why: "A reset followed by a sign in from the office is expected." },
  { svc: "nginx", src: "{ip}", msg: "{ip} GET /robots.txt 404 (search engine crawler)", why: "Crawlers ask for robots.txt all day long." },
];

/** Routine background traffic. The haystack. */
export const NOISE: readonly { svc: string; src: string; msg: string }[] = [
  { svc: "nginx", src: "{lan}", msg: "{lan} GET /api/health 200" },
  { svc: "nginx", src: "{ip}", msg: "{ip} GET /index.html 200" },
  { svc: "nginx", src: "{ip}", msg: "{ip} GET /assets/app.js 304" },
  { svc: "cron", src: "srv-01", msg: "Job logrotate finished in 2.1s" },
  { svc: "dhcp", src: "{host}", msg: "Lease for {lan} renewed by {host}" },
  { svc: "dns", src: "{host}", msg: "{host} query github.com A" },
  { svc: "dns", src: "{host}", msg: "{host} query outlook.office.com A" },
  { svc: "auth", src: "{user}", msg: "{user} signed in from {lan}" },
  { svc: "auth", src: "{user}", msg: "{user} signed out" },
  { svc: "systemd", src: "srv-02", msg: "Started apt-daily.service" },
  { svc: "kernel", src: "srv-03", msg: "eth0: link up, 1 Gbps full duplex" },
  { svc: "mail", src: "{user}", msg: "{user} received 'Team lunch Friday?'" },
  { svc: "av", src: "{host}", msg: "{host}: virus definitions updated" },
  { svc: "ntp", src: "srv-01", msg: "Clock synchronized with time.corp" },
  { svc: "print", src: "{user}", msg: "Print job from {user} completed on floor2-printer" },
  { svc: "vpn", src: "{user}", msg: "{user} connected over VPN" },
  { svc: "db", src: "db-01", msg: "Checkpoint complete, 214 buffers written" },
  { svc: "fw", src: "{lan}", msg: "Allowed {lan} to 192.0.2.80:443" },
];

const USERS = ["j.doe", "a.kim", "m.lee", "r.patel", "s.ortiz", "t.nguyen", "c.brooks", "d.walsh"];
const DOC_RANGES = ["192.0.2.", "198.51.100.", "203.0.113."];

/** Picks one element of a list with the given random source. */
export const pickWith = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;

/** An integer in [min, max], inclusive. */
export const intIn = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));

/** The values that fill one incident's placeholders, fixed for its whole life. */
export interface Context {
  ip: string;
  host: string;
  user: string;
  n: number;
}

/** Rolls a fresh context: an outside address, a workstation, a user, and a count. */
export function rollContext(rng: Rng): Context {
  return {
    ip: pickWith(rng, DOC_RANGES) + intIn(rng, 2, 254),
    host: `WS-${intIn(rng, 101, 260)}`,
    user: pickWith(rng, USERS),
    n: intIn(rng, 180, 940),
  };
}

/**
 * Fills a template's placeholders. {lan} and {port} are rolled fresh each call, because
 * they are just texture; the rest come from the context so an incident stays consistent.
 * Pseudocode: replace every {name} with the matching value, leaving unknown names as is.
 */
export function fill(template: string, ctx: Context, rng: Rng): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => {
    if (key === "lan") return `10.0.${intIn(rng, 1, 9)}.${intIn(rng, 10, 250)}`;
    if (key === "port") return String(intIn(rng, 40000, 65000));
    if (key === "ip" || key === "host" || key === "user") return ctx[key];
    if (key === "n") return String(ctx.n);
    return whole;
  });
}

/* -------------------------------------------------------------------------- */
/*                                   Shifts                                   */
/* -------------------------------------------------------------------------- */

/** Upgrades the player has bought. Counts stack; booleans are one time picks. */
export interface Mods {
  /** Each coffee slows the feed by 12 percent. */
  coffee: number;
  /** Containment needs one flagged stage instead of two. */
  playbook: boolean;
  /** Most attacker addresses are pre-marked in the feed. */
  intel: boolean;
  /** False positives cost half and you get more of them before trust drops. */
  triage: boolean;
  /** The feed keeps four more lines on screen. */
  retention: boolean;
}

export const NO_MODS: Mods = { coffee: 0, playbook: false, intel: false, triage: false, retention: false };

export interface ShiftConfig {
  /** Incidents that will happen this shift. */
  incidents: number;
  /** Most incidents running at the same time. */
  concurrent: number;
  /** New log lines per second. */
  rate: number;
  /** Seconds between an incident's stages. */
  stageGap: number;
  /** Chance that a background line is a decoy instead of plain noise. */
  decoyChance: number;
  /** Scenarios that can appear. */
  pool: readonly ScenarioDef[];
}

/**
 * How hard a shift is. Everything ramps smoothly, with caps so late shifts stay fair.
 *
 * Pseudocode:
 *   incidents   = shift + 2, at most 9
 *   concurrent  = 1 + shift / 2 (rounded down), at most 3
 *   rate        = 1.3 lines per second, + 0.18 each shift, at most 3.2, slowed by coffee
 *   stage gap   = 6 seconds, 7 percent shorter each shift, never under 55 percent
 *   decoys      = none on shift 1, then 10 percent rising to 22 percent
 *   pool        = every scenario whose unlock shift has been reached
 */
export function shiftConfig(shift: number, mods: Mods = NO_MODS): ShiftConfig {
  return {
    incidents: Math.min(shift + 2, 9),
    concurrent: Math.min(1 + Math.floor(shift / 2), 3),
    rate: Math.min(1.3 + 0.18 * (shift - 1), 3.2) * 0.88 ** mods.coffee,
    stageGap: 6 * Math.max(0.55, 1 - 0.07 * (shift - 1)),
    decoyChance: shift < 2 ? 0 : Math.min(0.1 + 0.03 * (shift - 2), 0.22),
    pool: SCENARIOS.filter((s) => s.unlock <= shift),
  };
}

/** Scenarios that first appear on this shift, for the briefing screen. */
export const newThreats = (shift: number) => SCENARIOS.filter((s) => s.unlock === shift);

/* -------------------------------------------------------------------------- */
/*                                  Scoring                                   */
/* -------------------------------------------------------------------------- */

/** Points for a correct flag. Grows with the combo, capped so it cannot run away. */
export const flagPoints = (combo: number) => 50 + 10 * Math.min(combo, 10);

/** Points lost for a false positive. */
export const falsePositiveCost = (mods: Mods) => (mods.triage ? 40 : 80);

/** False positives in one shift before management stops trusting you (costs 1 integrity). */
export const trustLimit = (mods: Mods) => (mods.triage ? 6 : 4);

/** Flagged stages needed before an incident can be contained. */
export const evidenceNeeded = (mods: Mods) => (mods.playbook ? 1 : 2);

/**
 * Points for containing an incident. Stopping it early is worth far more.
 * Pseudocode: (200 + 150 for every stage that never got to run) x a small shift bonus.
 */
export const containPoints = (stagesLeft: number, shift: number) => Math.round((200 + 150 * stagesLeft) * (1 + 0.1 * (shift - 1)));

/** Bonus for finishing a shift without a single breach. */
export const cleanShiftBonus = (shift: number) => 250 * shift;

/** Most integrity a player can hold. */
export const MAX_INTEGRITY = 5;

/* -------------------------------------------------------------------------- */
/*                                  Upgrades                                  */
/* -------------------------------------------------------------------------- */

export type UpgradeId = "coffee" | "playbook" | "intel" | "triage" | "retention" | "freeze" | "analyst";

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  text: string;
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  coffee: { id: "coffee", name: "Fresh coffee", text: "The feed scrolls 12 percent slower. Stacks." },
  playbook: { id: "playbook", name: "Incident playbook", text: "Contain with one flagged stage instead of two." },
  intel: { id: "intel", name: "Threat intel feed", text: "Most known attacker addresses get a marker in the feed." },
  triage: { id: "triage", name: "Triage training", text: "False positives cost half, and trust holds longer." },
  retention: { id: "retention", name: "Bigger monitor", text: "Four more log lines stay on screen." },
  freeze: { id: "freeze", name: "Packet capture", text: "+2 Freeze charges. Freeze holds the feed for 5 seconds." },
  analyst: { id: "analyst", name: "Backup analyst", text: "+1 integrity (up to 5)." },
};

/**
 * Up to three different upgrades to choose from after a shift. One time picks you
 * already own are left out; stackable ones (coffee, freeze, analyst) can always return.
 * Pseudocode: list what is still available -> shuffle it (Fisher-Yates) -> take three.
 */
export function offerUpgrades(rng: Rng, mods: Mods, integrity: number): UpgradeDef[] {
  const available = (Object.keys(UPGRADES) as UpgradeId[]).filter((id) => {
    if (id === "playbook" || id === "intel" || id === "triage" || id === "retention") return !mods[id];
    if (id === "analyst") return integrity < MAX_INTEGRITY;
    return true;
  });
  for (let i = available.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [available[i], available[j]] = [available[j]!, available[i]!];
  }
  return available.slice(0, 3).map((id) => UPGRADES[id]);
}

/**
 * Turns simulation seconds into a log timestamp. The shift starts at 22:00, and one
 * game second is seven log seconds, so the clock visibly ticks through the night.
 */
export function logClock(seconds: number): string {
  const total = 22 * 3600 + Math.floor(seconds * 7);
  const h = Math.floor(total / 3600) % 24;
  const m = Math.floor(total / 60) % 60;
  const s = total % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}
