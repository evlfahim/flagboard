# FlagBoard

A local-first, zero-dependency feature-flag board: every flag with its owner, expiry and staleness — and flag debt turned into a cleanup queue. No network, no accounts; data lives in a local JSON store.

![FlagBoard desktop](docs/screenshots/desktop.png)

![FlagBoard mobile](docs/screenshots/mobile.png)

## Why FlagBoard

| Tool | Gap | FlagBoard |
| --- | --- | --- |
| Etsy/feature | API-only; no visibility into owners or expiry | Board shows owner, expiry, age, staleness |
| GrowthBook / Flagsmith | Heavyweight self-hosted platforms, SaaS-first | Zero-dependency, local-first, single JSON file |
| happykit/flags | Next.js-only SDK, no board/cleanup view | Framework-free core + web UI + CLI |
| flippercloud/flipper | Ruby-centric, no stale-flag workflow | Stale/expired detection + cleanup queue |
| ff4j | Java library, no UI | CLI, web board, VS Code extension |

## Features

- Import flags from YAML / JSON / CSV / `.env`-style files
- Board view: flag name, owner, status, created/expires date, age in days
- Stale-flag detection (past expiry or untouched beyond threshold, default 90 days)
- Cleanup queue: mark-for-removal with a reason, archived state, cleanup report
- Local persistence (JSON file) with atomic writes
- Search, filter by owner/status/expiry, sort by staleness
- CLI: `flagboard list`, `flagboard stale`, `flagboard export`, `flagboard cleanup`, `archive`, `restore`, `import`
- Web UI (single-page, vanilla TS) served locally
- Summary dashboard: totals, expired, stale, per-owner counts
- Markdown/HTML export for PRs and standups
- VS Code extension: sidebar tree view + command palette actions

## Install and run

Requires Node.js >= 18.

```sh
npm install
npm run build
```

### CLI

```sh
# Import flags into the local store (.flagboard/flags.json)
node packages/cli/dist/index.js import samples/flags.yaml --replace

node packages/cli/dist/index.js list
node packages/cli/dist/index.js stale                 # exits 1 if any expired
node packages/cli/dist/index.js export --format md --output report.md
node packages/cli/dist/index.js cleanup --format md
node packages/cli/dist/index.js archive new-checkout --reason "shipped, no longer needed"
node packages/cli/dist/index.js restore new-checkout
```

Or link the bin globally: `npm link --workspace packages/cli`, then use `flagboard ...`. Run `flagboard --help` for the full list.

### Web UI

```sh
node packages/web/dist/server.js
# open http://localhost:4173
```

Environment variables: `PORT` (default 4173), `FLAGBOARD_STORE` (default `.flagboard/flags.json`), `FLAGBOARD_FILE` (serve a specific flags file instead of the store).

The board supports search, owner/state filters, 5 sort modes (staleness/age/expiry/name/owner), one-click archive/restore, a summary dashboard and a cleanup queue section. Auto-refreshes every 30s.

## Tests

```sh
npm test          # vitest: unit + end-to-end (CLI exit codes, web API error paths)
npm run typecheck
```

Tests create temporary files in the OS temp folder and clean up after themselves.

## Importing flags

Supported formats (auto-detected by extension):

- **YAML**: `flags: [{ name, owner, status, createdAt, expiresAt }, ...]`
- **JSON**: `{ "flags": [...] }` or a bare array
- **CSV**: header row with `name,owner,status,createdAt,expiresAt`
- **env**: `FLAG_NAME=owner|status|createdAt|expiresAt` style lines

Schema: `name` (required), `owner`, `status` (active|archived|removed), `createdAt`, `expiresAt` (ISO dates). Invalid entries are reported with line/row context.

## CI gating

```sh
flagboard stale
```

Exits 0 when no expired flags exist, 1 otherwise — wire it into CI to block merges on expired flags.

## VS Code extension

`packages/vscode-ext` is a thin wrapper over `@flagboard/core`:

- Sidebar tree view: FlagBoard root → owner groups → flags
- Commands: Refresh, Show Flag (detail webview), Show Stale Flags (quick-pick), Export Cleanup Report (.md via save dialog), Archive Flag (quick-pick + reason input)

```sh
npm run build --workspace packages/vscode-ext
npm install --save-dev @vscode/vsce
cd packages/vscode-ext && npx vsce package
```

Then install with `code --install-extension flagboard-vscode-ext-0.1.0.vsix` or via the Extensions view ("Install from VSIX...").

## Becoming a plugin / library

`@flagboard/core` is framework-free and dependency-light (only `yaml`). The web UI and CLI are thin adapters over it; a future Figma plugin or GitHub Action can call the CLI or import the core package directly.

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

## Repo layout

```
packages/core    framework-free core: parser, staleness, store, summary, cleanup
packages/cli     `flagboard` CLI (thin adapter over core)
packages/web     local web UI + server (thin adapter over core)
packages/vscode-ext  VS Code extension (thin adapter over core)
samples/         example flags.yaml
```
