/**
 * @file Signal Hunt's live SOC dashboard: a network map, a threat gauge, and an events
 * graph. Plain SVG drawn by React, no chart library.
 *
 * The map only draws incidents the player has found (or that just resolved). Undetected
 * attacks stay invisible, the same as in a real SOC. The threat gauge, on the other hand,
 * reads every active attack, like an anomaly score: it tells you something is building,
 * but not where.
 */
import { threatLabel, threatLevel, type NodeId } from "./rules";
import { EPS_BUCKET, type Incident, type World } from "./sim";

/** Where each box sits on the map (viewBox 400 x 120). Left is outside, right is inside. */
const NODES: Record<NodeId, { x: number; y: number; label: string }> = {
  internet: { x: 26, y: 60, label: "internet" },
  fw: { x: 102, y: 60, label: "fw-01" },
  web: { x: 189, y: 18, label: "web-01" },
  mail: { x: 189, y: 60, label: "mail-01" },
  bastion: { x: 189, y: 102, label: "bastion" },
  dc: { x: 288, y: 18, label: "dc-01" },
  db: { x: 288, y: 60, label: "db-01" },
  file: { x: 288, y: 102, label: "file-01" },
  ws: { x: 374, y: 60, label: "WS-*" },
};

/** The network's real cabling, drawn faintly underneath everything. */
const LINKS: [NodeId, NodeId][] = [
  ["internet", "fw"], ["fw", "web"], ["fw", "mail"], ["fw", "bastion"],
  ["web", "db"], ["bastion", "db"], ["mail", "ws"], ["ws", "dc"], ["ws", "db"], ["ws", "file"], ["dc", "file"],
];

/**
 * The route an incident has taken so far.
 * Pseudocode: start outside if the attack came from the internet (its logs carry an
 * outside address, or it began with an email) -> add each stage's box in order, for the
 * stages that have happened -> drop repeats in a row.
 */
export function attackPath(inc: Incident): NodeId[] {
  const stages = inc.scenario.stages.slice(0, Math.max(1, inc.started));
  const outside = inc.scenario.stages.some((s) => `${s.host}${s.msg}`.includes("{ip}")) || stages[0]!.node === "mail";
  const path: NodeId[] = outside ? ["internet", "fw"] : [];
  for (const s of stages) if (path[path.length - 1] !== s.node) path.push(s.node);
  return path;
}

/** CSS color for an incident on the map: found and active, contained, or breached. */
const incidentColor = (inc: Incident) => (inc.state === "contained" ? "var(--good)" : inc.state === "breached" ? "var(--bad)" : "var(--accent)");

export function NetworkMap({ incidents }: { incidents: Incident[] }) {
  // Each box takes the color of the most serious incident touching it (breach beats active beats contained).
  const rank = { breached: 3, active: 2, contained: 1 } as const;
  const lit = new Map<NodeId, Incident>();
  for (const inc of incidents) {
    for (const n of attackPath(inc)) {
      const cur = lit.get(n);
      if (!cur || rank[inc.state] > rank[cur.state]) lit.set(n, inc);
    }
  }
  return (
    <svg viewBox="0 0 400 120" className="h-full w-full" role="img" aria-label={`Network map, ${incidents.length} tracked incident${incidents.length === 1 ? "" : "s"}`}>
      {LINKS.map(([a, b]) => (
        <line key={a + b} x1={NODES[a].x} y1={NODES[a].y} x2={NODES[b].x} y2={NODES[b].y} stroke="var(--border)" strokeWidth={1} />
      ))}
      {incidents.map((inc) => {
        const pts = attackPath(inc).map((n) => `${NODES[n].x},${NODES[n].y}`).join(" ");
        return (
          <polyline
            key={inc.id}
            points={pts}
            fill="none"
            stroke={incidentColor(inc)}
            strokeWidth={2}
            strokeDasharray="5 4"
            className={inc.state === "active" ? "sh-flow" : undefined}
          />
        );
      })}
      {(Object.keys(NODES) as NodeId[]).map((id) => {
        const n = NODES[id];
        const inc = lit.get(id);
        return (
          <g key={id}>
            <rect x={n.x - 22} y={n.y - 8} width={44} height={16} fill="var(--surface)" stroke={inc ? incidentColor(inc) : "var(--border)"} strokeWidth={inc ? 1.5 : 1} />
            <text x={n.x} y={n.y + 3} textAnchor="middle" fontSize={8} fill={inc ? incidentColor(inc) : "var(--muted)"} fontFamily="inherit">
              {n.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * A half circle gauge. The arc is one SVG path with pathLength 100, so filling it to a
 * level is just a dash length: no trigonometry for the fill.
 */
export function ThreatGauge({ world: w }: { world: World }) {
  const active = w.incidents.filter((i) => i.state === "active");
  const level = threatLevel(active.map((i) => i.started / i.scenario.stages.length));
  const color = level < 0.4 ? "var(--good)" : level < 0.7 ? "var(--warn)" : "var(--bad)";
  // The needle's tip: angle runs from 180 degrees (low, left) to 0 (severe, right).
  const angle = Math.PI * (1 - level);
  const arc = "M 10 50 A 40 40 0 0 1 90 50";
  return (
    <div className="flex h-full flex-col items-center justify-center">
      <svg viewBox="0 0 100 56" className="w-full max-w-[9rem]" role="img" aria-label={`Threat level ${threatLabel(level)}`}>
        <path d={arc} fill="none" stroke="var(--border)" strokeWidth={8} />
        <path d={arc} fill="none" stroke={color} strokeWidth={8} pathLength={100} strokeDasharray={`${level * 100} 100`} className="transition-[stroke-dasharray] duration-500" />
        <line x1={50} y1={50} x2={50 + 34 * Math.cos(angle)} y2={50 - 34 * Math.sin(angle)} stroke="var(--text)" strokeWidth={2} className="transition-all duration-500" />
        <circle cx={50} cy={50} r={3} fill="var(--text)" />
      </svg>
      <span className="mt-1 font-bold uppercase tracking-wider" style={{ color }}>
        {threatLabel(level)}
      </span>
    </div>
  );
}

/** Events graph: one bar per bucket, newest on the right, scaled to the busiest bar. */
export function EventsGraph({ world: w }: { world: World }) {
  const peak = Math.max(1, ...w.eps);
  // The last 30 seconds of buckets, doubled, is the rate per minute.
  const perMinute = w.eps.slice(-30 / EPS_BUCKET).reduce((a, b) => a + b, 0) * 2;
  const barW = 100 / w.eps.length;
  return (
    <div className="flex h-full flex-col">
      <span className="text-muted">
        Events/min <b className="text-text">{perMinute}</b>
      </span>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-1 w-full flex-1" role="img" aria-label={`${perMinute} events per minute`}>
        {w.eps.map((n, i) => (
          <rect key={i} x={i * barW + 0.4} width={barW - 0.8} y={40 - (36 * n) / peak} height={(36 * n) / peak} fill={i === w.eps.length - 1 ? "var(--accent-2)" : "var(--border)"} />
        ))}
      </svg>
    </div>
  );
}
