import type { ReactNode } from "react";
import type { AgentStatus, FindingStatus, Severity } from "@/lib/types";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="hint">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "good" | "warn" | "bad" | "accent";
  icon?: ReactNode;
}) {
  return (
    <div className={`kpi ${tone ?? ""}`}>
      {icon && <span className="kpi-icon">{icon}</span>}
      <div>
        <span className="kpi-label">{label}</span>
        <b className="kpi-value">{value}</b>
        {hint && <span className="kpi-hint">{hint}</span>}
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<AgentStatus, string> = {
  pending: "Pending",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  needs_review: "Needs review",
  reinvestigating: "Re-investigating",
};

export const StatusChip = ({ status }: { status: AgentStatus }) => (
  <span className={`chip st-${status}`}>{STATUS_LABEL[status]}</span>
);

export const SeverityBadge = ({ s }: { s: Severity }) => <span className={`sev ${s}`}>{s}</span>;

const FINDING_LABEL: Record<FindingStatus, string> = {
  verified: "Verified",
  inferred: "Inferred",
  recommendation: "Recommendation",
};

export const FindingStatusBadge = ({ s }: { s: FindingStatus }) => (
  <span className={`chip fs-${s}`} title={s === "verified" ? "Proved by a tool" : s === "inferred" ? "Model judgement anchored to a verified source quote" : "Advice"}>
    {FINDING_LABEL[s]}
  </span>
);

export const SourceBadge = ({ source }: { source: "live" | "demo" }) => (
  <span className={`chip src-${source}`} title={source === "demo" ? "Recorded and sample data, not live AI output" : "Produced by a live run"}>
    {source === "demo" ? "Demo data" : "Live AI"}
  </span>
);

export function EmptyState({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{text}</p>
      {children && <div className="row center">{children}</div>}
    </div>
  );
}
