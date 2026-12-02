# Changelog

## 0.1.0

Initial release.

- Core package (`@flagboard/core`): flag parser (YAML/JSON/CSV/env) with schema validation, staleness engine (age, days-to-expiry, stale/expired/archived status), local JSON store with atomic writes, summary builder, cleanup report generator.
- CLI (`flagboard`): `list`, `stale` (exits 1 when expired flags exist), `export --format md|html`, `cleanup`, `archive`, `restore`, `import`; archive reason shown in list output.
- Web UI: single-page board with search, owner/status/expiry filters, 5 sort modes, summary dashboard, cleanup queue, one-click archive/restore; local server with friendly EADDRINUSE and missing-store handling.
- VS Code extension: sidebar tree view (owner groups → flags) and commands (Refresh, Show Flag, Show Stale Flags, Export Cleanup Report, Archive Flag).
- CI gating: `flagboard stale` exits non-zero on expired flags.
- Tests: unit + end-to-end (CLI exit codes, web API error paths).
