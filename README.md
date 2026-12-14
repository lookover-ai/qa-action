# Lookover QA action

**Lookover QA** tests your deploy like a person would and fails the job when something broke.

1. In Lookover QA: Project, Settings, Keys, "New CI key". Save it as the repository secret `LOOKOVER_QA_KEY`.
2. Add the step below. With `kinds` it starts those checks and waits for the verdict. Without `kinds`, your "Run on every pull request" rules decide what runs and report back on the pull request.

```yaml
name: Lookover QA
on: deployment_status
jobs:
  qa:
    if: github.event.deployment_status.state == 'success' && github.event.deployment.environment != 'Production'
    runs-on: ubuntu-latest
    steps:
      - uses: lookover-ai/qa-action@v1
        with:
          api-key: ${{ secrets.LOOKOVER_QA_KEY }}
          project: prj_xxxxxxxx
          url: ${{ github.event.deployment_status.environment_url }}
          kinds: suite,accessibility
          pack: pck_xxxxxxxx
```

That example is for a Vercel preview (Vercel posts a `deployment_status` event with the URL). With the Lookover GitHub App connected and a preview rule switched on, Vercel needs no action at all: the App sees the same event.

## Inputs

| Input | Required | Default | Meaning |
|---|---|---|---|
| `api-key` | yes | | A CI key of the project (`secrets.LOOKOVER_QA_KEY`). It reaches only its own project. |
| `project` | yes | | Project id `prj_...`. |
| `url` | no | | The deployed address to test (a preview). Without it, `environment` is required when `kinds` is set. |
| `kinds` | no | empty | Comma list of `suite`, `accessibility`, `exploration`, `site-audit`, `design`. Empty = rules mode (your trigger rules decide; the step does not wait). `flows` needs stories and is refused. |
| `pack` | with `suite` | | Pack id `pck_...` for `suite`. |
| `environment` | no | | Environment name or `env_...` id. Used instead of the preview when given. |
| `options` | no | `{}` | Advanced: JSON object keyed by kind, merged into that kind's options. |
| `wait` | no | `true` | With `kinds`: wait for the verdict. `false` starts the checks and exits 0. |
| `timeout-minutes` | no | `30` | Then the verdict is `timeout` and the step fails. |
| `fail-on` | no | `failed` | `failed` fails the job when a check failed or found issues; `never` does not. |
| `api-url` | no | `https://qa-api.staging.lookover.ai` | Where the Lookover QA API lives. |
| `app-url` | no | `https://qa.staging.lookover.ai` | Where the links in the output point. |

**Note on the defaults:** `api-url` and `app-url` point at the staging hosts, the only ones written down so far. The production hosts are not decided yet; when they are, the defaults change in a new release of `v1`. Until then pass `api-url` and `app-url` yourself if you use another environment.

## Outputs

| Output | Meaning |
|---|---|
| `verdict` | `accepted` (rules mode), `started` (`wait: false`), `passed`, `failed`, `couldnt_verify`, `error` or `timeout`. |
| `run-url` | Link to the first check in the Lookover QA app. |
| `checks` | JSON array of `{ kind, id, status, verdict, summary, url }`. |

The step exits with 1 when a check failed or found issues, could not run, or timed out. `couldnt_verify` is a warning, not a failure.

## How it works

- **Rules mode** (`kinds` empty): sends "this deploy is ready" for the project. Your rules decide what runs and where it reports (GitHub checks and a pull request comment). The step does not wait.
- **Direct mode** (`kinds` set): creates or moves the preview environment for the pull request or branch (or uses `environment`), starts one check per kind, and polls until every check is final. If the job is cancelled, running suite checks are cancelled too.

## Release

`v1.x.y` tags move the `v1` tag (see `.github/workflows/release.yml`). `dist/` is committed: run `npm install && npm run build` before tagging.

MIT licensed.
