# FlagBoard

Local-first, zero-dependency feature-flag board. Lists every flag with its owner, expiry and staleness, and turns flag debt into a cleanup queue. No network, no accounts — data lives in a local JSON store.

## Features

- Import flags from YAML / JSON / CSV / `.env`-style files
- Board view: flag name, owner, status, created/expires date, age in days
- Stale-flag detection (past expiry or untouched beyond threshold, default 90 days)
- Cleanup queue: mark-for-removal with a reason, archived state, cleanup report
- Local persistence (JSON file), atomic writes
- Search, filter by owner/status/expiry, sort by staleness
- CLI: `flagboard list`, `flagboard stale`, `flagboard export`, `flagboard cleanup`, `archive`, `restore`, `import`
- Web UI (single-page, vanilla TS) served locally
- Summary dashboard: totals, expired, stale, per-owner counts
- Markdown/HTML export for PRs and standups
- VS Code extension: sidebar tree view + command palette actions

## Repo layout

```
packages/core    framework-free core: parser, staleness, store, summary, cleanup
packages/cli     `flagboard` CLI (thin adapter over core)
packages/web     local web UI + server (thin adapter over core)
packages/vscode-ext  VS Code extension (thin adapter over core)
samples/         example flags.yaml
```

## Setup

Requires Node.js >= 18.

```sh
npm install
npm run build
npm test
```

## CLI

```sh
# Import flags into the local store (.flagboard/flags.json)
node packages/cli/dist/index.js import samples/flags.yaml --replace

# List flags
node packages/cli/dist/index.js list

# Stale/expired flags (CI gate: exits 1 if any expired)
node packages/cli/dist/index.js stale --fail-on-expired

# Export report (md default, or html)
node packages/cli/dist/index.js export --format md --output report.md

# Cleanup queue report
node packages/cli/dist/index.js cleanup --format md

# Archive / restore a flag
node packages/cli/dist/index.js archive new-checkout --reason "shipped, no longer needed"
node packages/cli/dist/index.js restore new-checkout
```

Or link the bin globally: `npm link --workspace packages/cli` then use `flagboard ...`.

Useful flags: `--file <path>` (read from a file instead of the store), `--store <path>`, `--format md|html`, `--output <path>`, `--replace` (import), `--fail-on-expired` (stale). Run `flagboard --help` for the full list.

## Web UI

```sh
npm run build
node packages/web/dist/server.js
# open http://localhost:4173
```

Environment variables: `PORT` (default 4173), `FLAGBOARD_STORE` (default `.flagboard/flags.json`), `FLAGBOARD_FILE` (serve a specific flags file instead of the store).

The board supports search, owner/state filters, 5 sort modes (staleness/age/expiry/name/owner), one-click archive/restore, a summary dashboard (totals, stale, expired, per-owner breakdown) and a cleanup queue section. Auto-refreshes every 30s.

## Importing flags

Supported formats (auto-detected by extension):

- **YAML**: `flags: [{ name, owner, status, createdAt, expiresAt }, ...]`
- **JSON**: `{ "flags": [...] }` or a bare array
- **CSV**: header row with `name,owner,status,createdAt,expiresAt`
- **env**: `FLAG_NAME=owner|status|createdAt|expiresAt` style lines (see `samples/flags.yaml` and `packages/core/test/fixtures/valid.env`)

Schema: `name` (required), `owner`, `status` (active|archived|removed), `createdAt`, `expiresAt` (ISO dates). Invalid entries are reported with line/row context.

## CI gating

```sh
flagboard stale --fail-on-expired
```

Exits 0 when no expired flags exist, 1 otherwise — wire it into CI to block merges on expired flags.

## VS Code extension

`packages/vscode-ext` is a thin wrapper over `@flagboard/core`:

- Sidebar tree view: FlagBoard root → owner groups → flags
- Commands: Refresh, Show Flag (detail webview), Show Stale Flags (quick-pick), Export Cleanup Report (.md via save dialog), Archive Flag (quick-pick + reason input)

Build it:

```sh
npm run build --workspace packages/vscode-ext
```

To package as a `.vsix`:

```sh
npm install --save-dev @vscode/vsce
cd packages/vscode-ext
npx vsce package
```

Then install with `code --install-extension flagboard-vscode-ext-0.1.0.vsix` or via the Extensions view ("Install from VSIX...").

## Using core as a library

`@flagboard/core` is framework-free and dependency-light (only `yaml`).

```ts
import {
  parseFlags, detectFormat, evaluateFlags, FlagStore,
  buildSummary, buildCleanupReport, cleanupReportMarkdown,
} from '@flagboard/core';

const { flags, errors } = parseFlags(content, detectFormat('flags.yaml'));
const evals = evaluateFlags(flags, { staleThresholdDays: 90 });
const summary = buildSummary(evals);
const report = buildCleanupReport(flags);
console.log(cleanupReportMarkdown(report, 'flags.yaml'));

const store = new FlagStore({ filePath: '.flagboard/flags.json' });
await store.upsert(flag);
const all = await store.list();
await store.markForRemoval(name, reason);
await store.setStatus(name, 'active');   // restore
```

The web UI and CLI are thin adapters over the same core; a future Figma plugin or GitHub Action can call the CLI or import the core package directly.

## Development

```sh
npm test          # vitest unit tests (parser, staleness, store, summary, cleanup)
npm run build     # build all packages
npm run typecheck # typecheck all packages
```

Tests create temporary files in the OS temp folder and clean up after themselves.
