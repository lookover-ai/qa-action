import * as core from "@actions/core";
import type { Client } from "./client";
import type { CiContext } from "./context";
import type { CiDeployReadyBody } from "./types";

/** Rules mode: tell Lookover "this deploy is ready"; the project's trigger rules decide what runs (no handle comes back). */
export async function runRules(
  client: Client,
  projectId: string,
  url: string | undefined,
  environment: string | undefined,
  ctx: CiContext,
): Promise<void> {
  if (!url) throw new Error("Give `url` (the deployed address), or `kinds` to start checks directly.");
  const body: CiDeployReadyBody = {
    url,
    via: "action",
    ...(ctx.sha ? { sha: ctx.sha } : {}),
    ...(ctx.repo ? { repo: ctx.repo } : {}),
    ...(ctx.branch ? { ref: ctx.branch } : {}),
    ...(ctx.pr !== undefined ? { pr: ctx.pr } : {}),
    ...(environment ? { environment } : {}),
  };
  await client.post(`/v1/inbound/ci/${encodeURIComponent(projectId)}`, body);
  core.info("Lookover QA accepted this deploy. Your trigger rules decide what runs; results appear on the pull request.");
  core.setOutput("verdict", "accepted");
  core.setOutput("checks", "[]");
}
