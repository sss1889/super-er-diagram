---
name: super-er-diagram
description: >
  Generate and maintain a two-layer ER diagram viewer (columns-free overview
  + on-click table details) straight from a PostgreSQL/MySQL/SQLite database. Use
  when the user asks to visualize a DB schema, create/update an ER diagram,
  document tables, or review the schema of a growing project.
---

# super-er-diagram

Generates a static schema viewer: the overview diagram shows only table
names, role badges and FK arrows grouped by business domain; columns/types/FKs
appear in a detail panel when a table is clicked. Everything except the domain
classification is derived from the database, so the diagram never drifts from
the real schema.

## Commands

```bash
# 1. Draft a config from the live database (once per project)
npx super-er-diagram init          # uses $DATABASE_URL / .env, or pass --url postgres://… | mysql://… | sqlite:app.db

# 2. Generate the static site (re-run whenever the schema changes)
npx super-er-diagram generate --out er-diagram

# Serve locally
npx serve er-diagram

# Verify the config still matches the database (exit 1 on drift)
npx super-er-diagram check

# What changed since the last generate
npx super-er-diagram diff --base er-diagram/schema.json
```

Connection resolution: `--url` flag → env var named by `connection.envVar`
in the config (default `DATABASE_URL`); a `.env` in cwd is loaded
automatically. After `init` has written the `connection:` block, plain
`npx super-er-diagram generate` with no flags is enough. If no URL resolves,
the error lists database ports detected on localhost — use that hint, but
ask the user for credentials rather than guessing them.
`--schema <names>` selects a PostgreSQL schema, or several separated by
commas (default from config, else `public`); tables outside the first schema
are named `schema.table`. `--from-json <schema.json>` re-uses the snapshot written next to
a previous `generate` output instead of connecting to a database.

No database to connect to? If the project has a Prisma schema or a SQL
schema dump, use that instead: `init --from-prisma prisma/schema.prisma` or
`init --from-sql schema.sql`. `init` records the file in the config
(`connection.schemaFile`), so later `generate` / `check` runs need no flags
and no credentials. Prefer this over asking for a database URL when such a
file is checked in and up to date.

## Workflow for the agent

1. **No config yet?** Run `init`. It writes `super-er-diagram.config.yaml`
   with every table listed, a heuristic `role` guess and empty descriptions.
2. **Fill the draft yourself, then ask the human to review.** This is the
   step the tool intentionally leaves to you:
   - **domains** — define 4–9 business domains from table name prefixes and
     FK clusters (auth/tenancy, core catalog, transactions, billing,
     analytics/logs are common). Map insertion order = display order; put
     upstream domains (tenants, users) first so data flows left → right.
   - **roles** — `hub` (central entity, many incoming FKs), `tx`
     (transactional rows), `child` (detail of one parent), `master`
     (reference data), `log` (append-only history), `join` (pure n:m).
   - **description** — one line per table, in the language the team uses.
     Derive it from the table/column names and any DB comments; never invent
     behaviour you cannot see in the schema.
   - **hiddenFkColumns** — tenant-scope keys (e.g. `organization_id`)
     present on most tables. `init` pre-suggests candidates; keep them
     hidden or the diagram becomes a hairball. Panel links are unaffected.
   - **inferForeignKeys** — when the database declares few or no foreign
     keys, `init` sets this to `true` and relations are guessed from `*_id`
     column names (drawn dashed, labelled "guessed"). Treat them as hints:
     check a few against the application code before describing tables in
     terms of them, and set it to `false` if the guesses mislead.
   - **columns** (optional) — pin the cluster grid; strongly-coupled domains
     belong in adjacent columns.
3. **Generate and verify.** Run `generate`, serve the output, and check:
   no "uncategorized" warning in the CLI output, arrows are readable, every
   domain cluster is where you expect it.
4. **Present the config diff to the human for review** — the classification
   is the only hand-maintained part, so it deserves a real review.

## Cautions

- The generated output embeds the full schema structure (`data.js`, and a
  raw `schema.json` unless `--no-schema-json` is passed). Before deploying
  it anywhere public, confirm with the user that exposing the schema is
  acceptable; prefer internal hosting by default.
- Use a read-only database user for introspection when one is available.

## Keeping it fresh

- Re-run `generate` in CI (or a pre-commit hook) so the viewer tracks
  migrations; it is deterministic given the same database + config.
- After adding tables, `init --force` is destructive — instead add the new
  tables to the existing config by hand. `check` lists exactly what is
  missing or stale (tables without a config entry or a domain, config
  entries for dropped tables); fix those until it exits 0.
- Run `diff` before regenerating to see which tables, columns and FKs
  changed since the last snapshot, and use it to decide which descriptions
  need a second look. `--format markdown` suits a pull-request comment.
- `check` belongs in CI next to the migrations: it fails the build when a
  new table has not been classified.
