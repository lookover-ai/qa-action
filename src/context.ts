import { readFileSync } from "node:fs";

export interface CiContext {
  repo: string | undefined;
  pr: number | undefined;
  branch: string | undefined;
  sha: string | undefined;
}

interface EventPayload {
  pull_request?: { number?: number; head?: { sha?: string; ref?: string } };
  deployment?: { sha?: string; ref?: string };
}

const SHA = /^[0-9a-f]{7,64}$/i;

/** pr / branch / sha / repo from the GITHUB_* env and the event payload. */
export function readContext(env: NodeJS.ProcessEnv = process.env): CiContext {
  let event: EventPayload = {};
  try {
    if (env.GITHUB_EVENT_PATH) event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  } catch {
    // no payload: fall back to the env
  }
  const sha = event.deployment?.sha ?? event.pull_request?.head?.sha ?? env.GITHUB_SHA;
  const rawBranch =
    env.GITHUB_HEAD_REF || event.deployment?.ref || event.pull_request?.head?.ref || env.GITHUB_REF_NAME;
  // A deployment's ref can be a commit sha; that is no branch.
  const branch = rawBranch && !SHA.test(rawBranch) ? rawBranch : undefined;
  return {
    repo: env.GITHUB_REPOSITORY || undefined,
    pr: event.pull_request?.number,
    branch,
    sha: sha && SHA.test(sha) ? sha : undefined,
  };
}
