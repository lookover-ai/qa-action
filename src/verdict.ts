import type { CheckOut, RunIndexRow, Verdict } from "./types";

const FINAL = new Set(["finished", "cancelled", "couldnt_start", "failed"]);
export const isFinal = (r: RunIndexRow): boolean => FINAL.has(r.status);

/** Final rows -> one verdict and the exit code. */
export function judge(
  rows: RunIndexRow[],
  failOn: "failed" | "never",
): { verdict: Verdict; exitCode: number } {
  let verdict: Verdict = "passed";
  if (rows.some((r) => r.status !== "finished")) verdict = "error";
  else if (rows.some((r) => r.verdict === "failed" || r.verdict === "issues")) verdict = "failed";
  else if (rows.some((r) => r.verdict === "couldnt_verify")) verdict = "couldnt_verify";
  return { verdict, exitCode: exitFor(verdict, failOn) };
}

export function exitFor(verdict: Verdict, failOn: "failed" | "never"): number {
  if (verdict === "error" || verdict === "timeout") return 1;
  if (verdict === "failed" && failOn === "failed") return 1;
  return 0;
}

export const toOut = (r: RunIndexRow, appUrl: string): CheckOut => ({
  kind: r.kind,
  id: r.id,
  status: r.status,
  verdict: r.verdict,
  summary: r.summary,
  url: `${appUrl.replace(/\/+$/, "")}${r.detailPath}`,
});
