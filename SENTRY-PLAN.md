# FlagBoard

> A local-first, zero-dependency feature-flag board that lists every flag with its owner, expiry and staleness, and turns flag debt into a cleanup queue.

Task: FlagBoard: local-first feature-flag board that shows flags, owners, expiry and stale flags; better than flag lists by ending in cleanup #devtools #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- Etsy/feature: API-only, no visibility into owners or expiry
- GrowthBook/Flagsmith: heavyweight self-hosted platforms with SaaS-first assumptions
- happykit/flags: Next.js-only SDK, no board/cleanup view
- flippercloud/flipper: Ruby-centric, no stale-flag workflow
- ff4j: Java library, no UI

## Features
- Import flags from a local YAML/JSON/CSV file or a .env-style list
- Board view: flag name, owner, status, created/expires date, age in days
- Stale-flag detection: flags past expiry or untouched beyond threshold
- Cleanup queue: one-click 'mark for removal' / archived state with reason
- Local persistence (SQLite or JSON file), no network or accounts required
- Search, filter by owner/status/expiry, sort by staleness
- CLI: `flagboard list`, `flagboard stale`, `flagboard export` for CI gating
- Web UI (single-page, vanilla TS) served locally with live reload
- Summary dashboard: totals, expired, stale, owned-by-team
- Export report as Markdown/HTML for PRs and standups
- VS Code extension wrapper: sidebar tree view + command palette actions

## Stack
TypeScript/Node (CLI + local web UI), SQLite via better-sqlite3 or plain JSON file, vanilla HTML/CSS/JS frontend, no paid services

## Becoming a plugin
Core logic (parser, store, staleness rules, report generator) lives in a framework-free `core` package; the web UI and CLI are thin adapters over it. VS Code extension wraps the same core via a tree view and commands; a future Figma/GitHub Action can call the CLI.

## Steps
- [x] 1. Scaffold npm workspace: packages/core (TS), packages/cli, packages/web, packages/vscode-ext; add vitest and a sample flags.yaml
- [x] 2. Implement flag parser in core: load YAML/JSON/CSV, validate schema (name, owner, status, createdAt, expiresAt), unit-test with fixtures
- [x] 3. Implement staleness engine in core: compute age, days-to-expiry, stale/expired/archived status, unit-test boundary cases
- [x] 4. Implement local store in core: JSON file or SQLite with CRUD and atomic writes, unit-test round-trip
- [x] 5. Build CLI in packages/cli: `flagboard list`, `flagboard stale`, `flagboard export --format md`, checkable via `node packages/cli/dist/index.js stale`
- [x] 6. Build web UI in packages/web: single-page board with search/filter/sort, served by `node packages/web/dist/server.js` on localhost
- [x] 7. Add summary dashboard: totals, expired, stale, per-owner counts, rendered from core
- [x] 8. Add cleanup workflow: mark-for-removal with reason, archived state, export cleanup report
- [x] 9. Add CI gate: `flagboard stale --fail-on-expired` exits non-zero when expired flags exist
- [x] 10. Write VS Code extension in packages/vscode-ext: tree view of flags, commands for stale/export, wired to core
- [x] 11. Write README: how to run CLI/web locally, how to import flags, how to package as VS Code plugin and as a library
- [ ] 12. Add graceful error handling to web server listen (EADDRINUSE friendly message) and missing-store load (friendly 500/empty state)
- [ ] 13. Show archive reason in `flagboard list` output for archived flags
- [ ] 14. Make `flagboard stale` exit non-zero (or print a clear note) when expired flags exist even without --fail-on-expired
- [ ] 15. Add a few end-to-end tests for CLI exit codes and web API error paths
