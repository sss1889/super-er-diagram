# Agent guide

This repo ships **super-er-diagram**, a CLI + static viewer that generates a
two-layer ER diagram (columns-free overview, on-click details) from a
PostgreSQL/MySQL/SQLite database.

## Working on this repo

- Build: `npm run build` (vite viewer + tsc CLI). Verify with
  `npm run typecheck`, `npm test` (vitest), `npm run test:e2e` (playwright).
- Run all suites before pushing; CI enforces `guard` / `test` / `e2e`.
- Never introduce internal product names or real customer schemas; the
  `guard` CI job greps for known leaks. Example data lives in
  `examples/fictional/` and must stay fictional.
- The `window.SCHEMA` data contract (`src/core/types.ts`) is public API:
  keep it backward-compatible (legacy `jp` labels, optional maps).

## Using the tool in another project

Follow the workflow in the skill (same file in both locations, kept in sync
by CI): [.claude/skills/super-er-diagram/SKILL.md](.claude/skills/super-er-diagram/SKILL.md)
for Claude Code, [.codex/skills/super-er-diagram/SKILL.md](.codex/skills/super-er-diagram/SKILL.md)
for Codex:
introspect with `init`, fill the drafted domain/role/description config,
`generate`, then hand the config diff to a human for review.
