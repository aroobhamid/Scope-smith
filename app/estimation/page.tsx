"use client";
import { useMemo, useState } from "react";
import { RequireAssessment } from "@/components/Require";
import { Card, Kpi, PageHeader, SourceBadge } from "@/components/ui";
import type { Assessment } from "@/lib/assessment";
import { DEFAULT_RATE, DEFAULT_TEAM, estimate } from "@/lib/estimate";
import { fmt, usd } from "@/lib/format";

const PHASES = ["foundation", "build", "launch"] as const;
const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

function EstimationView({ a }: { a: Assessment }) {
  const { estimate: base, health, stories = [], findings = [], requirements, critic } = a.results;
  const [rateText, setRateText] = useState(String(DEFAULT_RATE));
  const [teamText, setTeamText] = useState(String(DEFAULT_TEAM));

  const rateInvalid = !(num(rateText) >= 1 && num(rateText) <= 1000);
  const teamInvalid = !(Number.isInteger(num(teamText)) && num(teamText) >= 1 && num(teamText) <= 50);

  // What-if: same deterministic estimator, run in the browser with the user's rate and team size.
  // Hours never change with these inputs; only cost and duration do. Invalid input falls back to the defaults.
  const est = useMemo(
    () =>
      base && health
        ? estimate(stories, health, base.contingencyPct, {
            rate: rateInvalid ? NaN : num(rateText),
            teamSize: teamInvalid ? NaN : num(teamText),
          })
        : base,
    [base, health, stories, rateText, teamText, rateInvalid, teamInvalid],
  );
  const adjusted = est ? est.rate !== DEFAULT_RATE || est.teamSize !== DEFAULT_TEAM : false;

  const max = est ? Math.max(1, ...est.lines.map((l) => l.pessimistic)) : 1;
  const byPhase = est ? PHASES.map((p) => ({ p, h: est.lines.filter((l) => l.phase === p).reduce((n, l) => n + l.likely, 0) })) : [];
  const phaseTotal = Math.max(1, byPhase.reduce((n, x) => n + x.h, 0));

  return (
    <>
      <PageHeader
        title="Project estimation"
        subtitle="Three-point estimates calculated by deterministic code from story sizes and repository health. The AI proposes inputs; it never invents the totals."
        actions={<SourceBadge source={a.source} />}
      />
      {!est ? (
        <p className="hint">Waiting for the Estimator…</p>
      ) : (
        <>
          <Card
            title="What-if: rate and team size"
            subtitle="Change the assumptions and the cost and duration recalculate instantly. Hours stay the same because they come from story sizes and repo health."
            actions={
              adjusted ? (
                <button
                  className="btn"
                  onClick={() => {
                    setRateText(String(DEFAULT_RATE));
                    setTeamText(String(DEFAULT_TEAM));
                  }}
                >
                  Reset to defaults
                </button>
              ) : undefined
            }
          >
            <div className="row">
              <div className="field">
                <label htmlFor="rate">Blended rate (USD per hour)</label>
                <input
                  id="rate"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  max={1000}
                  step={1}
                  value={rateText}
                  onChange={(e) => setRateText(e.target.value)}
                  aria-invalid={rateInvalid}
                />
              </div>
              <div className="field">
                <label htmlFor="team">Team size (engineers)</label>
                <input
                  id="team"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  step={1}
                  value={teamText}
                  onChange={(e) => setTeamText(e.target.value)}
                  aria-invalid={teamInvalid}
                />
              </div>
            </div>
            <p className={rateInvalid || teamInvalid ? "error-text" : "hint"}>
              {rateInvalid || teamInvalid
                ? `Invalid value, so the defaults are used for that field. Rate must be 1–1000 and team size a whole number from 1 to 50. Currently ${usd(est.rate)}/hour and ${est.teamSize} engineers.`
                : adjusted
                  ? "Adjusted in this browser only. The saved assessment and the proposal text keep the original defaults, so edit the proposal if you change these."
                  : `Defaults: ${usd(DEFAULT_RATE)}/hour and ${DEFAULT_TEAM} engineers (illustrative, not SSI's real rates).`}
            </p>
          </Card>

          <div className="kpis" style={{ marginTop: 16 }}>
            <Kpi label="Optimistic" value={`${fmt(est.totals.optimistic)} h`} hint={usd(est.cost.low)} />
            <Kpi label="Most likely" value={`${fmt(est.totals.likely)} h`} hint={usd(est.cost.likely)} tone="accent" />
            <Kpi label="Pessimistic" value={`${fmt(est.totals.pessimistic)} h`} hint={usd(est.cost.high)} />
            <Kpi label="Duration" value={`${est.weeks.low}–${est.weeks.high} weeks`} hint={`Likely ${est.weeks.likely}, team of ${est.teamSize}`} />
            <Kpi label="Risk factor" value={`+${Math.round(est.riskFactor * 100)}%`} hint={est.contingencyPct ? `+${est.contingencyPct}% Critic contingency` : "from repo health"} tone={est.riskFactor > 0.4 ? "warn" : "good"} />
          </div>

          <div className="grid2">
            <Card title="Effort by phase" subtitle="Most-likely hours">
              <div className="stack" role="img" aria-label="Effort by phase">
                {byPhase.map(({ p, h }) => (
                  <i key={p} className={`ph-${p}`} style={{ width: `${(h / phaseTotal) * 100}%` }} title={`${p}: ${h} h`} />
                ))}
              </div>
              <ul className="legend">
                {byPhase.map(({ p, h }) => (
                  <li key={p}>
                    <i className={`ph-${p}`} /> {p}: {fmt(h)} h
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="What is widening the estimate" subtitle="Health dimensions scoring below 60">
              {est.drivers.length === 0 ? (
                <p className="hint">No health dimension is below the risk threshold.</p>
              ) : (
                <ul className="plain">
                  {est.drivers.map((d) => (
                    <li key={d.name}>
                      <b>{d.name}</b> scored {d.score}/100 <span className="hint">({d.note})</span>
                    </li>
                  ))}
                </ul>
              )}
              {critic && critic.concerns.length > 0 && (
                <>
                  <h3>Critic&apos;s concerns</h3>
                  <ul className="plain">
                    {critic.concerns.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          </div>

          <Card title="Stories and effort contributors" subtitle="Bars show optimistic (dark), likely (mid) and pessimistic (light) hours.">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Story</th>
                    <th>Phase</th>
                    <th style={{ width: "32%" }}>Hours (opt / likely / pess)</th>
                  </tr>
                </thead>
                <tbody>
                  {stories.map((s) => {
                    const l = est.lines.find((x) => x.storyId === s.id);
                    const addressed = (s.addresses ?? []).map((id) => findings.find((f) => f.id === id)).filter((f) => !!f);
                    return (
                      <tr key={s.id}>
                        <td>
                          <b>{s.id}. {s.title}</b> <span className="hint">({s.size}, {s.area}{s.source === "fallback" ? ", fallback" : ""})</span>
                          <div className="hint">{s.description}</div>
                          {s.acceptance.length > 0 && (
                            <ul className="plain small">
                              {s.acceptance.map((x, i) => (
                                <li key={i}>{x}</li>
                              ))}
                            </ul>
                          )}
                          {addressed.length > 0 && <div className="hint">Addresses: {addressed.map((f) => f!.title).join("; ")}</div>}
                        </td>
                        <td>{s.phase}</td>
                        <td>
                          {l ? (
                            <>
                              <div className="bar-track">
                                <i className="p" style={{ width: `${(l.pessimistic / max) * 100}%` }} />
                                <i className="l" style={{ width: `${(l.likely / max) * 100}%` }} />
                                <i style={{ width: `${(l.optimistic / max) * 100}%` }} />
                              </div>
                              <span className="hint">{l.optimistic} / {l.likely} / {l.pessimistic}</span>
                            </>
                          ) : (
                            "…"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid2">
            <Card title="Assumptions">
              <ul className="plain">
                {[...(requirements?.assumptions ?? []), ...est.assumptions].map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </Card>
            <Card title="Open questions and exclusions">
              <h3>Ambiguities in the brief</h3>
              <ul className="plain">
                {(requirements?.ambiguities ?? []).length ? requirements!.ambiguities.map((x, i) => <li key={i}>{x}</li>) : <li className="hint">None raised.</li>}
              </ul>
              <h3>Exclusions</h3>
              <ul className="plain">
                {(requirements?.exclusions ?? []).length ? requirements!.exclusions.map((x, i) => <li key={i}>{x}</li>) : <li className="hint">None listed.</li>}
              </ul>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

export default function Estimation() {
  return <RequireAssessment>{(a) => <EstimationView key={a.id} a={a} />}</RequireAssessment>;
}
