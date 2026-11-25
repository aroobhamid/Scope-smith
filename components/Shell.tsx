"use client";
import {
  Boxes,
  Calculator,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  History,
  LayoutDashboard,
  Menu,
  Network,
  PlusCircle,
  ShieldAlert,
  BarChart3,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { agentsCompleted } from "@/lib/assessment";
import { useAssessment } from "@/lib/store";
import { SourceBadge } from "./ui";

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/assess", label: "New Assessment", icon: PlusCircle },
  { href: "/workspace", label: "Agent Workspace", icon: Network },
  { href: "/insights", label: "Repository Insights", icon: BarChart3 },
  { href: "/security", label: "Security & Vulnerabilities", icon: ShieldAlert },
  { href: "/quality", label: "Code Quality", icon: ClipboardCheck },
  { href: "/architecture", label: "Architecture Explorer", icon: Boxes },
  { href: "/estimation", label: "Project Estimation", icon: Calculator },
  { href: "/proposal", label: "Proposals & Reports", icon: FileText },
  { href: "/history", label: "Assessment History", icon: History },
];

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { run, active, running } = useAssessment();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const current = NAV.find((n) => n.href === path) ?? NAV[0];
  const repo = active?.results.repo;

  return (
    <div className={`app ${collapsed ? "collapsed" : ""} ${drawer ? "drawer-open" : ""}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="brand-row">
          <Link href="/" className="logo" onClick={() => setDrawer(false)}>
            <span className="logo-mark">S</span>
            <span className="logo-text">ScopeSmith</span>
          </Link>
          <button className="icon-btn hide-mobile" onClick={() => setCollapsed((v) => !v)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>
        <nav>
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              title={label}
              className={`nav-item ${path === href ? "active" : ""}`}
              aria-current={path === href ? "page" : undefined}
              onClick={() => setDrawer(false)}
            >
              <Icon size={18} aria-hidden />
              <span className="nav-label">{label}</span>
            </Link>
          ))}
        </nav>
        <p className="side-foot">Public or made-up data only.</p>
      </aside>
      {drawer && <button className="scrim" aria-label="Close menu" onClick={() => setDrawer(false)} />}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn show-mobile" onClick={() => setDrawer(true)} aria-label="Open menu">
            <Menu size={18} />
          </button>
          <nav className="crumbs" aria-label="Breadcrumb">
            <span>ScopeSmith</span>
            <span>/</span>
            <b>{current.label}</b>
          </nav>
          <div className="row grow end">
            {running && run ? (
              <Link href="/workspace" className="chip st-running">
                Assessment running · {agentsCompleted(run.events)}/9 agents done
              </Link>
            ) : (
              active && (
                <>
                  <span className="hint hide-mobile">{repo ? `${repo.owner}/${repo.repo}` : active.repoUrl}</span>
                  <SourceBadge source={active.source} />
                </>
              )
            )}
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
