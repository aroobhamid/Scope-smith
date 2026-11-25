import type { Health, Severity } from "@/lib/types";

export function Radar({ health }: { health: Health }) {
  const size = 260;
  const c = size / 2;
  const r = 88;
  const n = health.dimensions.length;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v] as const;
  };
  const poly = health.dimensions.map((d, i) => pt(i, d.score / 100).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: 300 }} role="img" aria-label="Health radar chart">
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <polygon key={k} points={health.dimensions.map((_, i) => pt(i, k).join(",")).join(" ")} fill="none" stroke="var(--border)" />
      ))}
      <polygon points={poly} fill="var(--primary)" fillOpacity={0.22} stroke="var(--primary)" strokeWidth={2} />
      {health.dimensions.map((d, i) => {
        const [x, y] = pt(i, 1.3);
        return (
          <text key={d.name} x={x} y={y} fontSize={10} textAnchor="middle" fill="var(--muted)">
            {d.name}
          </text>
        );
      })}
    </svg>
  );
}

const SEV_COLOR: Record<Severity, string> = {
  critical: "var(--crit)",
  high: "var(--bad)",
  medium: "var(--warn)",
  low: "var(--muted)",
};

export function SeverityBars({ counts }: { counts: Record<Severity, number> }) {
  const max = Math.max(1, ...Object.values(counts));
  return (
    <div className="bars" role="img" aria-label="Findings by severity">
      {(Object.keys(counts) as Severity[]).map((s) => (
        <div className="bar-row" key={s}>
          <span className="bar-label">{s}</span>
          <div className="bar-track">
            <i style={{ width: `${(counts[s] / max) * 100}%`, background: SEV_COLOR[s] }} />
          </div>
          <b>{counts[s]}</b>
        </div>
      ))}
    </div>
  );
}

export function TrendLine({ points }: { points: { label: string; value: number }[] }) {
  const w = 320;
  const h = 130;
  const pad = 22;
  const x = (i: number) => pad + (i * (w - pad * 2)) / Math.max(1, points.length - 1);
  const y = (v: number) => h - pad - (v / 100) * (h - pad * 2);
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="Health score over assessments">
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={pad} x2={w - pad} y1={y(v)} y2={y(v)} stroke="var(--border)" />
          <text x={2} y={y(v) + 3} fontSize={9} fill="var(--muted)">
            {v}
          </text>
        </g>
      ))}
      <polyline points={line} fill="none" stroke="var(--primary)" strokeWidth={2} />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.value)} r={3.5} fill="var(--primary)">
          <title>{`${p.label}: ${p.value}`}</title>
        </circle>
      ))}
    </svg>
  );
}
