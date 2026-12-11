# super-er-diagram

[![npm](https://img.shields.io/npm/v/super-er-diagram)](https://www.npmjs.com/package/super-er-diagram)
[![ci](https://github.com/sss1889/super-er-diagram/actions/workflows/ci.yml/badge.svg)](https://github.com/sss1889/super-er-diagram/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/super-er-diagram)](LICENSE)

**English** | [日本語](README.ja.md)

**Two-layer ER diagrams for databases that outgrew one picture.**

A classic ER diagram tries to answer two different questions in one drawing:
_"what tables exist and how do they relate?"_ and _"what columns does this
table have?"_. Past ~50 tables the second question physically destroys the
first — boxes grow, arrows tangle, and nobody updates the diagram anymore.

super-er-diagram splits the two:

- **Overview** — table names only, grouped into business-domain clusters,
  with role badges and FK arrows. Hover a table to highlight its relations.
- **Details on click** — columns, types, PK/FK badges and cross-links open
  in a side panel, one table at a time.

The viewer is built for passing around: the selected table is part of the
URL (`…/#table=orders`), the sidebar search matches column names as well as
tables, and the overview downloads as SVG or PNG for design docs. Pinch
(or hold Ctrl / ⌘ and scroll) to zoom, drag the background to pan.

Everything except the domain classification is generated straight from your
database, so the diagram cannot drift from the real schema.

**▶ [Live demo](https://sss1889.github.io/super-er-diagram/)** (fictional AI-product schema)

![overview](docs/overview.png)

## Quick start

```bash
# 1. Introspect your DB and draft a config (PostgreSQL, MySQL or SQLite)
npx super-er-diagram init --url postgres://user:pass@localhost:5432/mydb

# 2. Review the draft: assign each table a domain, fix roles, add one-line
#    descriptions (an AI coding agent does a good first pass — see below)
$EDITOR super-er-diagram.config.yaml

# 3. Generate the static viewer and serve it
npx super-er-diagram generate --url postgres://user:pass@localhost:5432/mydb
npx serve er-diagram
```

The output is a fully static site — host it anywhere (GitHub Pages, S3, an
internal file server).

> [!WARNING]
> The generated site embeds your full schema structure: every table, column,
> comment and FK (`data.js`, plus a raw `schema.json` snapshot unless you
> pass `--no-schema-json`). Host it only where your schema is allowed to be
> seen. Use a **read-only** database user for introspection — the CLI only
> ever reads catalogs, but least privilege costs nothing.

### Connecting

The database URL is resolved in this order: `--url` flag → the environment
variable named by `connection.envVar` in the config (default
`DATABASE_URL`). A `.env` in the current directory is loaded automatically
(already-set environment variables win). If no URL is found, the CLI scans
the well-known local ports and tells you what it detected.

SQLite needs no server: point `--url` at the file (`sqlite:app.db`,
`file:./dev.db`, or just `./db.sqlite3`). It is read with Node's built-in
driver, which needs Node.js 22.5 or newer.

### Without a database

If the schema already lives in a file, no database needs to be running —
handy in CI:

```bash
npx super-er-diagram init --from-prisma prisma/schema.prisma   # a file or a schema directory
npx super-er-diagram init --from-sql schema.sql                # pg_dump -s, mysqldump -d, sqlite3 .schema, …
```

`init` records the file as `connection.schemaFile` in the config, so later
runs are a plain `npx super-er-diagram generate`. A Prisma schema is read
with its `@map` / `@@map` names (what the database holds), and implicit
many-to-many relations show up as their `_AToB` join tables. A SQL dump is
read statement by statement: `CREATE TABLE`, `ALTER TABLE … ADD CONSTRAINT`,
`CREATE INDEX`, `CREATE TYPE … AS ENUM` and `COMMENT ON` are understood and
everything else is skipped.

Credentials never go into the config file — it is meant to be committed.
Only non-secret metadata does (written by `init` for you):

```yaml
connection:
  dialect: postgres
  schema: public # PostgreSQL schema
  envVar: DATABASE_URL # where to find the URL
```

With that in place, day-to-day regeneration is just `npx super-er-diagram generate`.

## How it stays honest

Tables, columns, types, foreign keys, indexes and enum values are read from
`pg_catalog` / `information_schema` on every `generate`. A foreign key whose
columns are unique shows up as a 1:1 relation. Humans (or AI) maintain only what
the database cannot tell you, in one YAML file:

```yaml
title: "acme / shop-api"
hiddenFkColumns: [organization_id] # tenant keys: shown in panels, not drawn as arrows

domains: # insertion order = display order (left → right)
  iam: { name: "Identity", short: IAM, color: "#5a5a5a", neutral: true }
  catalog: { name: "Catalog", short: CAT, color: "#c98a3a" }

tables:
  products:
    domain: catalog
    role: hub # hub | tx | child | master | log | join
    description: "Sellable items. Parent of variants and prices."
```

Two more switches, both optional:

```yaml
# The database declares no (or few) foreign keys? Guess them from *_id
# column names. Guessed relations are drawn dashed and labelled as such.
inferForeignKeys: true

connection:
  schema: [public, billing] # several PostgreSQL schemas at once
```

With several schemas, tables of the first one keep their bare name and the
others are named `schema.table` (`billing.invoices`), in the config as well.

Anything you don't classify lands in an _Uncategorized_ cluster and the CLI
warns about it — that's your TODO list, not a crash.

## Using with AI coding agents

This tool is designed to be driven by agents like Claude Code: the only
creative work — drafting domain assignments, roles and descriptions — is
exactly what an LLM with schema access is good at, and the human only
reviews a YAML diff.

A ready-made agent skill ships in this repo in the SKILL.md standard, at
[`.claude/skills/`](.claude/skills/super-er-diagram/SKILL.md) for Claude
Code and [`.codex/skills/`](.codex/skills/super-er-diagram/SKILL.md) for
OpenAI Codex (identical content, CI-enforced), plus an
[AGENTS.md](AGENTS.md). Install into your project:

```bash
# if the package is installed (npm i -D super-er-diagram):
cp -r node_modules/super-er-diagram/.claude/skills/super-er-diagram .claude/skills/  # Claude Code
cp -r node_modules/super-er-diagram/.codex/skills/super-er-diagram .codex/skills/    # Codex CLI

# npx-only (nothing in node_modules) — fetch straight from the repo:
curl -fsSL --create-dirs -o .claude/skills/super-er-diagram/SKILL.md \
  https://raw.githubusercontent.com/sss1889/super-er-diagram/main/.claude/skills/super-er-diagram/SKILL.md
```

Then ask your agent to "update the ER diagram" — it will introspect,
draft/extend the config, regenerate and hand you the diff.

## CLI reference

| Command    | Purpose                                                      |
| ---------- | ------------------------------------------------------------ |
| `init`     | Introspect and write a draft `super-er-diagram.config.yaml`  |
| `generate` | Build the static viewer into `--out` (default `er-diagram/`) |
| `check`    | Fail (exit 1) when the config no longer matches the database |
| `diff`     | Show what changed since a saved `schema.json` snapshot       |

Common options: `--url <db-url>` (or `$DATABASE_URL`; `postgres://`,
`mysql://` or `sqlite:<file>`), `--schema <names>`
(PostgreSQL schema, or several separated by commas; default `public`), `--from-prisma <path>` / `--from-sql <path>`
(read a schema file instead of a database), `--from-json <schema.json>` (reuse the
snapshot written by a previous run — handy in CI and tests), `--config <path>`,
`--out <dir>`, `--no-schema-json` (omit the raw snapshot from the output).

### Catching drift in CI

`check` compares the config with the database and exits 1 when a table
exists in one but not the other, or a table still has no domain. Run it in
CI next to your migrations, so a pull request that adds a table cannot merge
without classifying it:

```bash
npx super-er-diagram check            # add --strict to also fail on warnings
```

`diff` compares the current schema with the `schema.json` snapshot that
`generate` wrote, and prints the added, removed and changed tables, columns
and foreign keys. `--format markdown` is ready to paste into a pull-request
comment; `--exit-code` exits 1 when anything changed.

```bash
npx super-er-diagram diff --base er-diagram/schema.json --format markdown
```

## Data contract

The viewer is a static page that renders `window.SCHEMA` from a `data.js`
file (see `src/core/types.ts`). If you can't or don't want to connect the
CLI to your database, you can produce `data.js` any way you like — the
original hand-written format from the blog post renders unchanged.

## Development

```bash
npm install
npm run dev        # viewer with the fictional sample schema
npm run build      # dist/viewer (vite) + dist/cli (tsc)
npm test           # unit tests (vitest)
npm run test:e2e   # browser smoke test (playwright)
```

`examples/fictional/` holds a fictional 23-table AI-product schema used by
the demo, docs and tests.

## License

MIT
