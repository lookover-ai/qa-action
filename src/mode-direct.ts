import * as core from "@actions/core";
import { ApiError, type Client } from "./client";
import type { CiContext } from "./context";
import type {
  CheckKind,
  CheckOut,
  CiPreviewBody,
  EnvironmentLite,
  RunIndexRow,
  StartCheckBody,
  Verdict,
} from "./types";
import { exitFor, isFinal, judge, toOut } from "./verdict";

export interface DirectInput {
  projectId: string;
  kinds: CheckKind[];
  url: string | undefined;
  environment: string | undefined;
  pack: string | undefined;
  options: Record<string, Record<string, unknown>>;
  wait: boolean;
  timeoutMinutes: number;
  failOn: "failed" | "never";
  appUrl: string;
}

export interface DirectResult {
  verdict: Verdict;
  exitCode: number;
  checks: CheckOut[];
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function resolveEnvironment(client: Client, i: DirectInput, ctx: CiContext): Promise<string> {
  const p = `/v1/projects/${encodeURIComponent(i.projectId)}`;
  if (i.environment) {
    const list = await client.get<{ items: EnvironmentLite[] }>(`${p}/environments`);
    const want = i.environment.toLowerCase();
    const hit = list.items.find((e) => e.id === i.environment || e.name.toLowerCase() === want);
    if (!hit) throw new Error(`No environment named ${i.environment}.`);
    return hit.id;
  }
  if (!i.url) throw new Error("Give `url` or `environment`.");
  const body: CiPreviewBody = {
    url: i.url,
    ...(ctx.pr !== undefined ? { pr: ctx.pr } : {}),
    ...(ctx.branch ? { branch: ctx.branch } : {}),
    ...(ctx.sha ? { sha: ctx.sha } : {}),
  };
  const out = await client.post<{ environment: EnvironmentLite }>(`${p}/environments/preview`, body);
  return out.environment.id;
}

const label = (ctx: CiContext): string => {
  const where = ctx.pr !== undefined ? `#${ctx.pr}` : ` ${ctx.branch ?? "deploy"}`;
  const sha = ctx.sha ? ` · ${ctx.sha.slice(0, 7)}` : "";
  return `CI · ${ctx.repo ?? "repo"}${where}${sha}`.slice(0, 100);
};

function bodyFor(kind: CheckKind, environmentId: string, i: DirectInput, name: string): StartCheckBody {
  const own = i.options[kind] ?? {};
  const options = kind === "suite" ? { target: { packId: i.pack }, ...own } : own;
  return { kind, environmentId, name, options };
}

/** Direct mode: environment -> one check per kind -> poll the runs index until all are final. */
export async function runDirect(client: Client, i: DirectInput, ctx: CiContext): Promise<DirectResult> {
  const p = `/v1/projects/${encodeURIComponent(i.projectId)}`;
  const environmentId = await resolveEnvironment(client, i, ctx);
  const name = label(ctx);

  const started: RunIndexRow[] = [];
  const problems: string[] = [];
  for (const kind of i.kinds) {
    try {
      const out = await client.post<{ check: RunIndexRow }>(
        `${p}/checks`,
        bodyFor(kind, environmentId, i, name),
      );
      started.push(out.check);
      core.info(`Started ${kind}: ${out.check.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422 && err.reason === "kind_not_built") {
        core.warning(`Lookover QA cannot run "${kind}" yet; skipped.`);
        continue;
      }
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        problems.push(`${kind}: ${err.message}`);
        core.error(`${kind}: ${err.message}`);
        continue;
      }
      throw err;
    }
  }
  if (started.length === 0) {
    if (problems.length === 0) core.error("None of the requested kinds can run yet.");
    return { verdict: "error", exitCode: 1, checks: [] };
  }
  const startedOut = started.map((r) => toOut(r, i.appUrl));
  if (!i.wait) return { verdict: "started", exitCode: 0, checks: startedOut };

  const ids = started.map((r) => r.id);
  const t0 = Date.now();
  const deadline = t0 + i.timeoutMinutes * 60_000;
  const last = new Map<string, string>();
  let rows: RunIndexRow[] = [];
  const cancelAll = () => {
    void Promise.allSettled(
      started
        .filter((r) => r.kind === "suite")
        .map((r) => client.post(`${p}/runs/${encodeURIComponent(r.id)}/cancel`)),
    );
  };
  const onSignal = () => {
    core.warning("The job was cancelled; asking Lookover QA to stop the suite runs.");
    cancelAll();
  };
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", onSignal);
  try {
    for (;;) {
      const page = await client.get<{ items: RunIndexRow[] }>(
        `${p}/runs-index?ids=${encodeURIComponent(ids.join(","))}&limit=20`,
      );
      rows = page.items;
      for (const r of rows) {
        const line = `${r.status}${r.verdict ? ` / ${r.verdict}` : ""}${r.summary ? ` · ${r.summary}` : ""}`;
        if (last.get(r.id) !== line) {
          last.set(r.id, line);
          core.info(`${r.kind} ${r.id}: ${line}`);
        }
      }
      // A row that is not in the index yet counts as still going.
      if (ids.every((id) => rows.some((r) => r.id === id && isFinal(r)))) break;
      if (Date.now() >= deadline) {
        core.error(`Timed out after ${i.timeoutMinutes} minutes.`);
        return {
          verdict: "timeout",
          exitCode: exitFor("timeout", i.failOn),
          checks: ids.map((id) => {
            const r = rows.find((x) => x.id === id) ?? started.find((x) => x.id === id);
            return toOut(r as RunIndexRow, i.appUrl);
          }),
        };
      }
      await sleep(Date.now() - t0 > 10 * 60_000 ? 30_000 : 10_000);
    }
  } finally {
    process.removeListener("SIGTERM", onSignal);
    process.removeListener("SIGINT", onSignal);
  }
  const { verdict, exitCode } = judge(rows, i.failOn);
  return { verdict, exitCode, checks: rows.map((r) => toOut(r, i.appUrl)) };
}
