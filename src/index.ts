import * as core from "@actions/core";
import { Client } from "./client";
import { readContext } from "./context";
import { runDirect } from "./mode-direct";
import { runRules } from "./mode-rules";
import { CHECK_KINDS, type CheckKind, type CheckOut } from "./types";

function parseKinds(raw: string): CheckKind[] {
  const out: CheckKind[] = [];
  for (const k of raw.split(",").map((x) => x.trim()).filter(Boolean)) {
    if (k === "flows") throw new Error('"flows" needs stories and cannot be started from CI.');
    if (!(CHECK_KINDS as readonly string[]).includes(k))
      throw new Error(`Unknown kind "${k}". Use: ${CHECK_KINDS.join(", ")}.`);
    if (!out.includes(k as CheckKind)) out.push(k as CheckKind);
  }
  return out;
}

function parseOptions(raw: string): Record<string, Record<string, unknown>> {
  if (!raw.trim()) return {};
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    throw new Error("`options` must be a JSON object keyed by kind.");
  }
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new Error("`options` must be a JSON object keyed by kind.");
  return v as Record<string, Record<string, unknown>>;
}

async function summary(checks: CheckOut[], verdict: string): Promise<void> {
  if (checks.length === 0) return;
  const esc = (s: string) => s.replace(/\|/g, "\\|");
  await core.summary
    .addHeading(`Lookover QA: ${verdict}`, 2)
    .addTable([
      [
        { data: "Check", header: true },
        { data: "Result", header: true },
        { data: "Link", header: true },
      ],
      ...checks.map((c) => [
        esc(c.kind),
        esc(c.summary ?? c.verdict ?? c.status),
        `<a href="${c.url}">Open</a>`,
      ]),
    ])
    .write();
}

async function main(): Promise<void> {
  const key = core.getInput("api-key", { required: true });
  core.setSecret(key);
  const projectId = core.getInput("project", { required: true });
  const url = core.getInput("url") || undefined;
  const kinds = parseKinds(core.getInput("kinds"));
  const pack = core.getInput("pack") || undefined;
  const environment = core.getInput("environment") || undefined;
  const failOnRaw = core.getInput("fail-on") || "failed";
  if (failOnRaw !== "failed" && failOnRaw !== "never") throw new Error("`fail-on` is `failed` or `never`.");
  const timeoutMinutes = Number(core.getInput("timeout-minutes") || "30");
  if (!Number.isFinite(timeoutMinutes) || timeoutMinutes <= 0)
    throw new Error("`timeout-minutes` must be a positive number.");
  const apiUrl = core.getInput("api-url") || "https://qa-api.lookover.ai";
  const appUrl = core.getInput("app-url") || "https://qa.lookover.ai";
  const client = new Client(apiUrl, key);
  const ctx = readContext();

  if (kinds.length === 0) {
    await runRules(client, projectId, url, environment, ctx);
    return;
  }
  // Checks run on a saved environment: Lookover QA has no route that takes a bare URL with a CI key.
  if (!environment)
    throw new Error(
      url
        ? "`kinds` needs `environment` (a name or env_... id): Lookover QA cannot start checks on a bare `url`. Pass `environment`, or leave `kinds` empty so your trigger rules test this `url`."
        : "`kinds` needs `environment` (a name or env_... id).",
    );
  if (kinds.includes("suite") && !pack) throw new Error("`pack` is required when `kinds` has `suite`.");
  const res = await runDirect(
    client,
    {
      projectId,
      kinds,
      environment,
      pack,
      options: parseOptions(core.getInput("options")),
      wait: core.getInput("wait") !== "false",
      timeoutMinutes,
      failOn: failOnRaw,
      appUrl,
    },
    ctx,
  );
  core.setOutput("verdict", res.verdict);
  core.setOutput("checks", JSON.stringify(res.checks));
  if (res.checks[0]) core.setOutput("run-url", res.checks[0].url);
  await summary(res.checks, res.verdict);
  if (res.verdict === "couldnt_verify")
    core.warning("Lookover QA could not verify some checks. They did not fail.");
  if (res.exitCode !== 0) core.setFailed(`Lookover QA: ${res.verdict}`);
}

main().catch((err: unknown) => {
  core.setOutput("verdict", "error");
  core.setFailed(err instanceof Error ? err.message : String(err));
});
