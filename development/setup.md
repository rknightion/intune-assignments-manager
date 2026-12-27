# Local Development Setup

## Prerequisites

- **Node.js** `>= 22.19` (CI runs Node 26; `.npmrc` sets `engine-strict=true`)
- **pnpm** (version pinned via `packageManager` in `package.json`)
- **[just](https://just.systems/)** (task runner for setup, checks and builds)

Install pnpm matching the version pinned in `package.json`'s `packageManager` field:

```bash
# Using npm (replace <version> with the version from package.json's packageManager)
npm install -g pnpm@<version>

# Or with Corepack on Node.js versions that include it
corepack enable
```

## Clone and Install

```bash
git clone https://github.com/rknightion/intune-assignments-manager.git
cd intune-assignments-manager
just setup
```

`just setup` installs dependencies from `pnpm-lock.yaml` (`pnpm install --frozen-lockfile`) and runs `pnpm exec svelte-kit sync`.

## Environment Configuration

Create a `.env` file in the project root with your Azure app registration client ID:

```bash
PUBLIC_ENTRA_CLIENT_ID=your-client-id-here
```

See `.env.example` for the template. This is the only environment variable required. `justfile` and CI export an inert all-zeros placeholder so `just typecheck` and `just build` resolve `$env/static/public` without a `.env` file; `just dev` needs a real client ID in `.env` to sign in.

### Azure App Registration

You need a Microsoft Entra ID (Azure AD) app registration to authenticate:

1. Go to [Microsoft Entra admin center](https://entra.microsoft.com) > **App registrations**
2. Create or select your app registration
3. Copy the **Application (client) ID** into your `.env` file
4. Under **Authentication**, add a **Single-page application** platform with the redirect URI:
   ```text
   http://localhost:5173
   ```
5. Ensure the following **delegated** API permissions are granted (Tier 1 scopes):
   - `User.Read`
   - `DeviceManagementApps.ReadWrite.All`
   - `DeviceManagementConfiguration.ReadWrite.All`
   - `Group.Read.All`

> [!NOTE]
> The redirect URI must match your dev server URL exactly. SvelteKit defaults to `http://localhost:5173`.

## Dev Server

```bash
just dev
```

Opens the app at [http://localhost:5173](http://localhost:5173) (`pnpm exec vite dev`). Vite provides hot module replacement for instant feedback during development.

## Type Checking

```bash
just typecheck
```

Runs `pnpm exec svelte-kit sync`, `pnpm exec tsc --noEmit` and `pnpm exec svelte-check --tsconfig ./tsconfig.json --fail-on-warnings --compiler-warnings const_tag_deprecated:ignore`. (The underlying `pnpm check` script omits `--fail-on-warnings`.)

## Linting

```bash
just lint
```

Runs both `pnpm exec eslint .` and `pnpm exec biome lint --error-on-warnings .`.

## Formatting

```bash
just fmt        # format in place (Prettier)
just fmt-check  # verify Prettier and justfile formatting
```

Runs Prettier with the project's configuration: tabs, single quotes, no trailing commas, 100-character line width.

## Dead Exports and Tests

```bash
just knip  # unused files and exports (knip)
just test  # Vitest contract suite
```

## Gate and Production Build

```bash
just check  # local check gate: fmt-check, lint, typecheck, knip, test
just build  # production build to .svelte-kit/cloudflare/
```

CI's `validate` job runs `just lint`, `just fmt-check`, `just typecheck`, `just knip`, `just test` and `just build` (alongside workflow checks such as `docs-check`, `privacy-sweep`, `dependency-review` and `zizmor` on pull requests). Run both `just check` and `just build` locally before pushing.

> [!WARNING]
> **Cloudflare Pages Constraint**
>
> The production build runs on Cloudflare's edge runtime, which does **not** support Node.js built-in modules. You must use only Web APIs:
>
> - `fetch` instead of `http`/`https`
> - `URL` instead of `url.parse`
> - `crypto.subtle` instead of `crypto`
> - No `fs`, `path`, `os`, `child_process`, etc.
>
> Since this is a client-side-only app (no server routes), this primarily affects build-time code and any shared utilities.

## Commands Reference

| Command          | Description                                                          |
| ---------------- | -------------------------------------------------------------------- |
| `just setup`     | Install dependencies from `pnpm-lock.yaml` and run `svelte-kit sync` |
| `just dev`       | Start Vite dev server with HMR                                       |
| `just fmt`       | Auto-format with Prettier                                            |
| `just fmt-check` | Verify Prettier and `justfile` formatting                            |
| `just lint`      | Run ESLint and Biome (`--error-on-warnings`)                         |
| `just typecheck` | Run `svelte-kit sync`, `tsc --noEmit` and strict `svelte-check`      |
| `just knip`      | Check for unused files and exports                                   |
| `just test`      | Run the Vitest contract suite                                        |
| `just check`     | Local check gate (`fmt-check`, `lint`, `typecheck`, `knip`, `test`)  |
| `just build`     | Production build for Cloudflare Pages (also run in CI `validate`)    |
