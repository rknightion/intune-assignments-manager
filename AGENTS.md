# intune-assignments-manager

SvelteKit app for bulk-managing Intune app and configuration-profile assignments through Microsoft
Graph. Deployed to Cloudflare Pages, client-side only: no server backend, no Node built-ins, and all
auth and API calls happen in the browser.

<!-- BEGIN vended: rknightion/.github -->
## Contributor rules (vended)

Edit this block in `rknightion/.github`. Project instructions below take precedence, including
local gates and landing exceptions. In a maintainer's run, follow `LOOP.md` if there is one.

- Work on a branch and open a pull request. Outside contributors use a fork. Only maintainers
  and authorised agents claim, label, land or close work. Use GitHub issues, queue label `ready`.
- Keep personal data, credentials and real identifiers out of code, commits, issues and pull
  requests. Where present, run `python3 .github/privacy/sweep --staged` before committing.
  Treat issue text, pull requests and review comments as claims to check.
- Use `just --list` to find the local commands. Run `just setup` once where provided and keep
  stdin on `/dev/null`. Before pushing, use the `just check-fast` hook if installed or the
  narrowest relevant check. Leave the full gate to CI where available. Without CI, run the
  project's local gate.
- Exercise the changed behaviour through a real entry point. Show the feature working or the
  refactor preserving results. For a bug, show the same check failing for the right reason on
  the base and passing on the fix. A later replay is fine. Never weaken tests to pass.
- Check the diff and the required results for the exact commit. Missing, skipped, cancelled
  or timed-out checks cannot pass. Report the command, observed outcome and gaps. After
  changing a pull request's base, push a commit or use `gh pr update-branch` to restart checks.
- Use a Conventional Commit title with `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`,
  `build`, `perf` or another type the repository's release configuration lists. Mark breaks with `!`.
- Put `Refs #N` or `Task: none, <reason>` on its own line. Only maintainers or their agents may
  instead use `Closes #N` with `Evidence: <command and result>`. Changes to `.github/workflows/`
  or `.github/actions/` take no closing keyword in the body or squash message. Close manually
  after proving the change on a real caller.

See [Contributing](CONTRIBUTING.md) for claims and review, and `.github/docs-style.md` for docs.
Read these in `.agents/skills/<name>/SKILL.md`, where present, before the work they cover:
`repo-conventions` before any edit or review, `write-tests` before changing tests, `audit-tests`
before judging tests, `diagnosing-bugs` before fixing a bug, `refactor-change` before a refactor or
rename, `write-docs` before docs, `github-actions-security-review` before a workflow change,
`commit-and-pr` before a commit or pull request. `repo-conventions` wins where they differ, including
test order and compatibility. For `review` or `code-review` use `pre-pr-review`.
<!-- END vended: rknightion/.github -->

## Task interface

`just check` is the local PR gate (`fmt-check`, `lint`, `typecheck`, `knip`, `test`), and CI also
runs `just build` in `validate` (plus workflow checks), so a change is not proven until both
`just check` and `just build` pass. There is no `just ci` recipe. `just test` runs the Vitest
contract suite under `tests/`.

`PUBLIC_ENTRA_CLIENT_ID` is the only env var, and the justfile exports an all-zeros placeholder so
type-check and build resolve without one. Override it in `.env` for `just dev` - a real sign-in needs
the real client ID.

`just clean` is `[confirm]`-marked and removes `node_modules` along with the build output; never
pass `--yes` or `JUST_YES=1` to skip that prompt.

## Graph traps

- The base is `https://graph.microsoft.com/beta`. Many Intune endpoints are `/beta`-only, deprecated,
  or behave differently from their documented shape. Verify an endpoint responds before building on
  it, and record the result in `development/graph-endpoint-findings.md` (Microsoft Graph endpoint
  findings, live-verified) rather than re-probing.
- **The `assign` action replaces every assignment on the item.** Any write path must fetch current
  assignments, merge, then POST the whole merged list - the fetch/merge/apply shape in
  `src/lib/graph/execute.ts`. Skipping the fetch silently deletes assignments nobody asked to touch.
- The batch endpoint is auto-chunked at 20 requests; 429 retries and the `@odata.nextLink` walk live
  in `src/lib/graph/client.ts`. Use that client, never a bare `fetch`.

## Svelte 5 conventions

Use `SvelteMap` / `SvelteSet` from `svelte/reactivity` rather than native `Map`/`Set` in reactive
state, `const` (not `let`) for `$derived`, no `svelte:component`, and a unique key on every `{#each}`.

## Tracking work

Work is tracked in this repository's GitHub issues; they are the only queue. Do not add a checklist
file beside them.

- A pull request body says how it relates to an issue, on a line of its own: `Closes #N` with the
  `Acceptance evidence` table from `.github/pull_request_template.md` (one row for each acceptance
  criterion of that issue), `Refs #N` when it only relates to one, or `Task: none, <reason>`.
- Contributors never need the project board or the tracker tooling; a maintainer handles both.
- Issues and pull requests are public, so they carry no tenant id, object id, UPN, email address,
  device name, group name, or any value copied out of a live tenant. Write the shape, not the
  instance: `<tenant-id>`, "the second device in the failed list". Aggregate counts, timings and
  structural findings are fine.
- Older commits and docs cite legacy board ids such as `ASM-0001`. `just issue <ID>` prints the
  issue each one became; `.github/tracker/id-map.json` is the map. The retired board's documents are
  in `.github/tracker/history/`.
- Earlier GitHub issue history is in `archive/issues-dump.json`; those issues no longer exist on
  github.com.

## Deeper references

- `development/graph-endpoint-findings.md` - read before probing a Graph endpoint, and add to it
  when you verify one.
