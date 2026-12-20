# Lookover QA action

**Lookover QA** tests your deploy like a person would and fails the job when something broke.

1. In Lookover QA: Project, Settings, Keys, "New CI key". Save it as the repository secret `LOOKOVER_QA_KEY`.
2. Add the step below. Without `kinds`, your "Run on every pull request" rules decide what runs on the `url` and report back on the pull request. With `kinds` (and `environment`) it starts those checks and waits for the verdict.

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
```

That example is for a Vercel preview (Vercel posts a `deployment_status` event with the URL). With the Lookover GitHub App connected and a preview rule switched on, Vercel needs no action at all: the App sees the same event.

To start checks yourself and wait for the verdict, name a saved environment of the project:

```yaml
      - uses: lookover-ai/qa-action@v1
        with:
          api-key: ${{ secrets.LOOKOVER_QA_KEY }}
          project: prj_xxxxxxxx
          environment: Staging
          kinds: suite,accessibility
          pack: pck_xxxxxxxx
```

## Inputs

| Input | Required | Default | Meaning |
|---|---|---|---|
| `api-key` | yes | | A CI key of the project (`secrets.LOOKOVER_QA_KEY`). It reaches only its own project. |
| `project` | yes | | Project id `prj_...`. |
| `url` | rules mode | | The deployed address to test. Used when `kinds` is empty. With `kinds` it is not enough on its own: pass `environment`. |
| `kinds` | no | empty | Comma list of `suite`, `accessibility`, `exploration`, `site-audit`, `design`. Empty = rules mode (your trigger rules decide; the step does not wait). `flows` needs stories and is refused. |
| `pack` | with `suite` | | Pack id `pck_...` for `suite`. |
| `environment` | with `kinds` | | Environment name or `env_...` id the checks run on. |
| `options` | no | `{}` | Advanced: JSON object keyed by kind, merged into that kind's options. |
| `wait` | no | `true` | With `kinds`: wait for the verdict. `false` starts the checks and exits 0. |
| `timeout-minutes` | no | `30` | Then the verdict is `timeout` and the step fails. |
| `fail-on` | no | `failed` | `failed` fails the job when a check failed or found issues; `never` does not. |
| `api-url` | no | `https://qa-api.lookover.ai` | Where the Lookover QA API lives. |
| `app-url` | no | `https://qa.lookover.ai` | Where the links in the output point. |

## Outputs

| Output | Meaning |
|---|---|
| `verdict` | `accepted` (rules mode), `started` (`wait: false`), `passed`, `failed`, `couldnt_verify`, `error` or `timeout`. |
| `run-url` | Link to the first check in the Lookover QA app. |
| `checks` | JSON array of `{ kind, id, status, verdict, summary, url }`. |

The step exits with 1 when a check failed or found issues, could not run, or timed out. `couldnt_verify` is a warning, not a failure.

## How it works

- **Rules mode** (`kinds` empty): sends "this deploy is ready" for the project. Your rules decide what runs and where it reports (GitHub checks and a pull request comment). The step does not wait.
- **Direct mode** (`kinds` set): needs `environment`. It finds that environment in the project, starts one check per kind, and polls until every check is final. If the job is cancelled, running suite checks are cancelled too.
- **Only a `url`, with `kinds`:** the step fails at once with a message. Lookover QA has no route that starts checks on a bare address with a CI key. Pass `environment` (an environment you made in the app), or leave `kinds` empty so your trigger rules test the `url` (rules mode).

## Release

`v1.x.y` tags move the `v1` tag (see `.github/workflows/release.yml`). `dist/` is committed: run `npm install && npm run build` before tagging.

MIT licensed.
