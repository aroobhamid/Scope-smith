"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { Assessment } from "@/lib/assessment";
import { DEMO_REPO_URL } from "@/lib/assessment";
import { useAssessment } from "@/lib/store";
import { EmptyState } from "./ui";

/** Report pages render only when there is an assessment to show; otherwise a helpful empty state. */
export function RequireAssessment({ children }: { children: (a: Assessment) => ReactNode }) {
  const { active, start } = useAssessment();
  const router = useRouter();
  if (!active) {
    return (
      <EmptyState title="No assessment yet" text="Run an assessment, or replay the recorded demo, to see this report.">
        <Link className="btn primary" href="/assess">
          New assessment
        </Link>
        <button
          className="btn"
          onClick={() => {
            void start({ repoUrl: DEMO_REPO_URL, brief: "", passcode: "", demo: true });
            router.push("/workspace");
          }}
        >
          Try the demo
        </button>
      </EmptyState>
    );
  }
  return <>{children(active)}</>;
}
