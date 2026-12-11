# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
adheres to [Semantic Versioning](https://semver.org/) (0.x: minor bumps may
break).

## [Unreleased]

## [0.2.0] - 2026-12-11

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
- Viewer: zoom the diagram with a trackpad pinch or Ctrl / ⌘ + wheel,
  centred on the pointer, and drag the background to pan. The minimum zoom
  drops from 40% to 20%.
- Indexes and enum values are introspected (PostgreSQL and MySQL) and
  shown in the detail panel; unique columns get a `UQ` badge.
- Foreign keys whose columns are unique are marked as 1:1 relations.
- `inferForeignKeys: true` guesses relations from `*_id` column names for
  databases without foreign-key constraints; they are drawn dashed. `init`
  turns it on when it finds almost no declared constraints.
- Several PostgreSQL schemas at once: `--schema public,billing` or
  `connection.schema: [public, billing]`. Tables outside the first schema
  are named `schema.table`.
- SQLite: `--url sqlite:app.db` (also `file:./dev.db` or a bare path to a
  `.db` / `.sqlite` / `.sqlite3` file), read with Node's built-in driver
  (Node.js 22.5+). The "no database URL" hint lists SQLite files found in
  the current directory.
- Generate without a database: `--from-prisma <schema.prisma | dir>` and
  `--from-sql <dump.sql>` (pg_dump, mysqldump, sqlite3 `.schema`,
  hand-written DDL). `init` records the file as `connection.schemaFile`.

### Changed

- `schema.json` snapshots carry indexes, enum values and constraint names.
  Older snapshots still load.
- Releases are published from version tags with npm provenance; CI runs on
  Node.js 22 and tests introspection against real PostgreSQL and MySQL.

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

[Unreleased]: https://github.com/sss1889/super-er-diagram/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/sss1889/super-er-diagram/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/sss1889/super-er-diagram/releases/tag/v0.1.0
