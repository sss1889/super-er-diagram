# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
adheres to [Semantic Versioning](https://semver.org/) (0.x: minor bumps may
break).

## [Unreleased]

### Added

- `check` command: exits 1 when the config no longer matches the database
  (tables missing from the config, stale config entries, tables without a
  domain); `--strict` also fails on warnings.
- `diff` command: shows added, removed and changed tables, columns and
  foreign keys since a saved `schema.json` snapshot, as text, Markdown or
  JSON.
- Viewer: the selected table is kept in the URL (`#table=<name>`), with a
  copy-link button in the detail panel; opening such a link scrolls the
  table into view.
- Viewer: the sidebar search also matches column names and column comments,
  and shows which columns matched.
- Viewer: download the overview diagram as SVG or PNG.
- Release workflow: version tags publish to npm with provenance.
- DB integration tests against real PostgreSQL/MySQL in CI.

## [0.1.0] - 2026-07-30

### Added

- `init` command: introspects PostgreSQL/MySQL and drafts
  `super-er-diagram.config.yaml` (heuristic roles, tenant-key suggestions,
  connection metadata).
- `generate` command: builds the static two-layer viewer (overview diagram +
  on-click detail panel) from the live database and the config.
- `.env` auto-loading and localhost port-detection hints when no database
  URL is configured.
- `--no-schema-json` to keep the raw introspection snapshot out of the
  output.
- Agent skills (SKILL.md) for Claude Code (`.claude/skills/`) and OpenAI
  Codex (`.codex/skills/`), plus `AGENTS.md`.

[Unreleased]: https://github.com/sss1889/super-er-diagram/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/sss1889/super-er-diagram/releases/tag/v0.1.0
