// Mirror of qa-contracts rc.34 startCheckRequest / runIndexRow / ciDeployReady / ciPreview (hand-written: this repo is public).

export type CheckKind = "suite" | "accessibility" | "exploration" | "site-audit" | "design";
export const CHECK_KINDS: readonly CheckKind[] = [
  "suite",
  "accessibility",
  "exploration",
  "site-audit",
  "design",
];

export type RunIndexStatus =
  | "queued"
  | "running"
  | "waiting"
  | "finished"
  | "cancelled"
  | "couldnt_start"
  | "failed";
export type RunIndexVerdict = "passed" | "failed" | "couldnt_verify" | "issues" | "no_issues";

export interface RunIndexRow {
  id: string;
  kind: string;
  title: string;
  status: RunIndexStatus;
  verdict: RunIndexVerdict | null;
  summary: string | null;
  detailPath: string;
}

export interface StartCheckBody {
  kind: CheckKind;
  environmentId: string;
  name?: string;
  options: Record<string, unknown>;
}

export interface CiDeployReadyBody {
  url: string;
  sha?: string;
  repo?: string;
  ref?: string;
  pr?: number;
  environment?: string;
  via: "action";
}

export interface CiPreviewBody {
  url: string;
  pr?: number;
  branch?: string;
  sha?: string;
}

export interface EnvironmentLite {
  id: string;
  name: string;
}

export type Verdict =
  | "accepted"
  | "passed"
  | "failed"
  | "couldnt_verify"
  | "error"
  | "timeout"
  | "started";

export interface CheckOut {
  kind: string;
  id: string;
  status: string;
  verdict: string | null;
  summary: string | null;
  url: string;
}
