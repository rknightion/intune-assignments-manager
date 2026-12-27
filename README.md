# Intune Assignments Manager - Bulk assignment tool for Microsoft Intune

[![Documentation](https://img.shields.io/badge/docs-m7kni.io-003f40)](https://m7kni.io/intune-assignments-manager/)
[![CI](https://github.com/rknightion/intune-assignments-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/rknightion/intune-assignments-manager/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/rknightion/intune-assignments-manager/badge)](https://scorecard.dev/viewer/?uri=github.com/rknightion/intune-assignments-manager)
[![Licence: AGPL-3.0-only](https://img.shields.io/github/license/rknightion/intune-assignments-manager)](LICENSE)

Bulk-manage Microsoft Intune app, policy and script assignments from your browser.
Review changes before applying them to Microsoft Graph, and use CSV files to repeat
assignments across batches.

The Microsoft Intune admin centre edits assignments one item at a time. Intune Assignments Manager
lets you select any number of apps, policies or scripts, target Entra ID groups, `All Devices` or
`All Users` with optional assignment filters, review a computed diff and conflicts, and apply
changes safely in bulk. Everything runs in your browser - there is no backend, no database and no
third-party relay for tokens or tenant data.

Built for interactive, delegated-user administration rather than unattended CI pipelines - see
[When to use this](https://m7kni.io/intune-assignments-manager/comparison/) for how it fits
alongside the Intune admin centre and Graph PowerShell scripts.

Follow the [setup guide](https://m7kni.io/intune-assignments-manager/getting-started/) to
register the app in Microsoft Entra ID and deploy it on Cloudflare Pages, or
[run it locally](#running-it-locally).

## How it works

The application is a static SvelteKit build deployed to Cloudflare Pages. It authenticates directly
against Microsoft Entra ID with MSAL.js (OAuth2 authorisation code flow with PKCE), and every
Microsoft Graph `/beta` request goes directly from your browser to Microsoft.

Microsoft Graph's `/assign` endpoint **replaces** an item's entire assignment list rather than
adding to it. To avoid overwriting existing targets, the bulk flow always runs in three phases:
batch-fetch current assignments, merge your changes and flag conflicts in the browser, then
batch-POST the merged list after you review the diff.

```mermaid
flowchart LR
    Browser["Browser (SvelteKit SPA + MSAL.js)"]
    Entra["Microsoft Entra ID"]
    Fetch["1. Batch GET current assignments"]
    Merge["2. Merge & flag conflicts in browser"]
    Apply["3. Batch POST merged list to /assign"]
    Graph["Microsoft Graph /beta (Intune)"]

    Browser -->|"OAuth2 PKCE (delegated)"| Entra
    Entra -->|"Access token"| Browser
    Browser --> Fetch
    Fetch --> Graph
    Graph -->|"Existing targets"| Merge
    Merge -->|"Reviewed diff"| Apply
    Apply --> Graph
```

## Capabilities

| Area                              | What it covers                                                                                                                                                                                                                                                                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bulk assignment wizard**        | Assign mobile apps, Settings Catalog configuration profiles, compliance policies, endpoint security policies, Windows update rings, remediation scripts and platform scripts across Entra ID groups, `All Devices` and `All Users`, with inclusions, exclusions, assignment filters, replace mode and conflict resolution before writing |
| **CSV import and export**         | Export current assignments to CSV for review or backup, and import CSV definitions for repeatable workflows ([CSV guide](https://m7kni.io/intune-assignments-manager/csv/))                                                                                                                                                              |
| **Policy comparison**             | Compare settings and assignments side by side across configuration profiles, compliance policies and endpoint security policies, with CSV export                                                                                                                                                                                         |
| **Devices and Autopilot**         | Browse managed device inventory, run remote device actions and inspect Windows Autopilot deployments                                                                                                                                                                                                                                     |
| **Status, reports and audit log** | Track app install and deployment status via the Intune Reports API, generate tenant reports and filter Intune audit events                                                                                                                                                                                                               |
| **Incremental consent**           | Four permission tiers request only the delegated Graph scopes needed for each area ([Permissions](https://m7kni.io/intune-assignments-manager/permissions/) and [Security](https://m7kni.io/intune-assignments-manager/security/))                                                                                                       |

## Running it locally

Requires [Node.js](https://nodejs.org/) (>= 22.19; CI runs Node 26), [pnpm](https://pnpm.io/) (the
version pinned in `package.json`) and a Microsoft Entra ID app registration (see the
[authentication docs](https://m7kni.io/intune-assignments-manager/authentication/) for the
redirect URI and delegated API permissions).

```sh
git clone https://github.com/rknightion/intune-assignments-manager.git
cd intune-assignments-manager
pnpm install
cp .env.example .env   # then set PUBLIC_ENTRA_CLIENT_ID
pnpm dev
```

Other tasks via `just`:

```sh
just setup      # install dependencies from pnpm-lock.yaml and run svelte-kit sync
just build      # production build to .svelte-kit/cloudflare
just typecheck  # TypeScript (tsc) and svelte-check
just lint       # ESLint and Biome
just fmt        # Prettier (in place)
just fmt-check  # Prettier and justfile formatting checks
just knip       # dead-export and unused-file detection
just test       # Vitest contract suite
just check      # local check gate (fmt-check, lint, typecheck, knip, test; CI also runs just build)
```

Run `just --list` for the complete task surface.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and the
[development notes](development/README.md) for the architecture
overview and conventions.

## Licence

Licensed under the GNU Affero General Public License v3.0 only. See [LICENSE](LICENSE).

Because this is network-deployed software, section 13 of the AGPL applies: if you run a modified
version and let others use it over a network, you must offer them the source of your modified
version.
