#!/usr/bin/env node
import { Command } from "commander";
import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename, dirname, relative, resolve } from "node:path";
import type { RawSchema } from "../core/types.js";
import { buildSchemaData, DEFAULT_EXCLUDES, emitDataJs } from "../core/build.js";
import { checkConfig } from "../core/check.js";
import { diffRawSchemas, formatDiffMarkdown, formatDiffText, isEmptyDiff } from "../core/diff.js";
import { CONFIG_BASENAMES, findConfig, loadConfig, type ConnectionConfig } from "../core/config.js";
import { introspectPostgres } from "../introspect/postgres.js";
import { introspectMysql } from "../introspect/mysql.js";
import { parsePrismaSchema, readPrismaSource } from "../introspect/prisma.js";
import { parseSqlDdl } from "../introspect/sql.js";
import { introspectSqlite, sqlitePathFromUrl } from "../introspect/sqlite.js";
import { renderDraftConfig } from "./draft.js";
import { loadDotEnv } from "./env.js";
import { detectLocalDbHints } from "./probe.js";

const VIEWER_DIR = fileURLToPath(new URL("../viewer/", import.meta.url));
// dist/cli/index.js → ../../package.json = the package root, both in the
// repo and in the published tarball.
const PKG = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../package.json", import.meta.url)), "utf8"),
) as { version: string };

interface SourceOpts {
  url?: string;
  schema?: string;
  fromJson?: string;
  fromPrisma?: string;
  fromSql?: string;
}

/** Read a schema from a file: a schema.json snapshot, a Prisma schema or a SQL dump. */
function readSchemaFile(path: string, kind?: "json" | "prisma" | "sql"): RawSchema {
  if (!existsSync(path)) throw new Error(`schema file not found: ${path}`);
  const isPrisma = kind === "prisma" || (!kind && (path.endsWith(".prisma") || statSync(path).isDirectory()));
  if (isPrisma) return parsePrismaSchema(readPrismaSource(path));
  if (kind === "sql" || (!kind && path.endsWith(".sql"))) return parseSqlDdl(readFileSync(path, "utf8"));
  if (kind === "json" || path.endsWith(".json")) return JSON.parse(readFileSync(path, "utf8")) as RawSchema;
  throw new Error(`cannot tell what kind of schema file ${path} is (expected .prisma, .sql or .json)`);
}

/**
 * Where the schema comes from, first match wins: a --from-* flag, --url,
 * the config's `connection.schemaFile`, then the configured env var.
 * `configDir` anchors a relative `schemaFile`.
 */
async function loadRawSchema(
  opts: SourceOpts,
  connection: ConnectionConfig = {},
  configDir = process.cwd(),
): Promise<RawSchema> {
  if (opts.fromJson) return readSchemaFile(resolve(opts.fromJson), "json");
  if (opts.fromPrisma) return readSchemaFile(resolve(opts.fromPrisma), "prisma");
  if (opts.fromSql) return readSchemaFile(resolve(opts.fromSql), "sql");
  if (!opts.url && connection.schemaFile) return readSchemaFile(resolve(configDir, connection.schemaFile));
  const envVar = connection.envVar ?? "DATABASE_URL";
  const url = opts.url ?? process.env[envVar];
  if (!url) {
    const hints = await detectLocalDbHints();
    throw new Error(
      [
        `no database URL: pass --url (postgres://, mysql:// or sqlite:<file>), set ${envVar} (a .env in cwd is read automatically), or read a file with --from-prisma / --from-sql / --from-json`,
        ...hints.map((h) => `detected: ${h}`),
      ].join("\n"),
    );
  }
  const schemas = opts.schema
    ? opts.schema.split(",").map((s) => s.trim()).filter(Boolean)
    : (connection.schema ?? "public");
  if (/^postgres(ql)?:/.test(url)) return introspectPostgres(url, schemas);
  if (/^mysql:/.test(url)) return introspectMysql(url);
  const sqlitePath = sqlitePathFromUrl(url);
  if (sqlitePath) return introspectSqlite(sqlitePath);
  throw new Error(
    `unsupported database URL: ${url.split(":")[0]}… (use postgres://, mysql://, or sqlite:<file>)`,
  );
}

function withSourceOptions(cmd: Command): Command {
  return cmd
    .option("--url <url>", "database URL: postgres://, mysql:// or sqlite:<file> (default: the configured env var, else $DATABASE_URL)")
    .option("--schema <names>", "PostgreSQL schema, or several separated by commas (default: from config, else public)")
    .option("--from-prisma <path>", "read a Prisma schema file or directory instead of a database")
    .option("--from-sql <path>", "read a SQL schema dump (CREATE TABLE …) instead of a database")
    .option("--from-json <path>", "read a schema.json snapshot saved by an earlier run instead of a database");
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

loadDotEnv();

const program = new Command();
program
  .name("super-er-diagram")
  .description(
    "Two-layer ER diagram: a columns-free overview + on-click table details, generated from your database.",
  )
  .version(PKG.version);

withSourceOptions(
  program
    .command("init")
    .description("introspect the database and write a draft config for review"),
)
  .option("--config <path>", "config file to write", CONFIG_BASENAMES[0])
  .option("--force", "overwrite an existing config", false)
  .action(async (opts: SourceOpts & { config: string; force: boolean }) => {
    const configPath = resolve(opts.config);
    if (existsSync(configPath) && !opts.force) {
      throw new Error(`${configPath} already exists (use --force to overwrite)`);
    }
    const raw = await loadRawSchema(opts);
    const title = raw.database ?? basename(process.cwd());
    const sourceFile = opts.fromPrisma ?? opts.fromSql;
    const schemaFile = sourceFile ? relative(dirname(configPath), resolve(sourceFile)) || "." : undefined;
    writeFileSync(configPath, renderDraftConfig(raw, title, schemaFile));
    console.log(`wrote ${configPath} (${raw.tables.length} tables)`);
    console.log("next: review domains/roles/descriptions, then run `super-er-diagram generate`");
  });

withSourceOptions(
  program
    .command("generate")
    .description("generate the static viewer site (index.html + assets + data.js)"),
)
  .option("--config <path>", "config file (default: auto-detect in cwd)")
  .option("--out <dir>", "output directory", "er-diagram")
  .option("--no-schema-json", "skip writing schema.json (the raw introspection snapshot) into the output")
  .action(async (opts: SourceOpts & { config?: string; out: string; schemaJson: boolean }) => {
    const configPath = opts.config ? resolve(opts.config) : findConfig(process.cwd());
    const config = configPath ? loadConfig(configPath) : {};
    if (!configPath) {
      console.warn("no config found — all tables land in 'uncategorized' (run `init` to draft one)");
    }

    const raw = await loadRawSchema(opts, config.connection, configPath ? dirname(configPath) : undefined);
    const schema = buildSchemaData(raw, config);
    if (!schema.TITLE) schema.TITLE = raw.database ?? basename(process.cwd());

    if (!existsSync(resolve(VIEWER_DIR, "index.html"))) {
      throw new Error(`viewer assets missing at ${VIEWER_DIR} (broken install?)`);
    }
    const outDir = resolve(opts.out);
    mkdirSync(outDir, { recursive: true });
    cpSync(VIEWER_DIR, outDir, { recursive: true });
    writeFileSync(resolve(outDir, "data.js"), emitDataJs(schema));
    if (opts.schemaJson) {
      writeFileSync(resolve(outDir, "schema.json"), JSON.stringify(raw, null, 2) + "\n");
    }

    const uncategorized = schema.TABLES.filter((t) => t.domain === "uncategorized").length;
    console.log(
      `generated ${outDir}: ${schema.TABLES.length} tables, ${schema.RELATIONS.length} FKs, ${schema.DOMAINS.length} domains`,
    );
    if (uncategorized > 0) {
      console.warn(`note: ${uncategorized} tables are uncategorized — update the config`);
    }
    console.log(`serve it with e.g.: npx serve ${opts.out}  (or python3 -m http.server)`);
    console.log(
      "note: the output contains your full schema structure (data.js" +
        (opts.schemaJson ? ", schema.json" : "") +
        ") — host it where your schema is allowed to be seen",
    );
  });

withSourceOptions(
  program
    .command("check")
    .description("verify the config still matches the database (exit 1 if it drifted)"),
)
  .option("--config <path>", "config file (default: auto-detect in cwd)")
  .option("--strict", "treat warnings (missing descriptions, unknown roles, …) as failures", false)
  .action(async (opts: SourceOpts & { config?: string; strict: boolean }) => {
    const configPath = opts.config ? resolve(opts.config) : findConfig(process.cwd());
    if (!configPath) throw new Error("no config found (run `init` to draft one)");
    const config = loadConfig(configPath);
    const raw = await loadRawSchema(opts, config.connection, configPath ? dirname(configPath) : undefined);
    const issues = checkConfig(raw, config);
    const errors = issues.filter((i) => i.level === "error");
    const warnings = issues.filter((i) => i.level === "warning");
    for (const i of errors) console.error(`error: ${i.message}`);
    for (const i of warnings) console.warn(`warning: ${i.message}`);
    const failed = errors.length > 0 || (opts.strict && warnings.length > 0);
    console.log(
      failed
        ? `check failed: ${count(errors.length, "error")}, ${count(warnings.length, "warning")} — update ${basename(configPath)}`
        : `check passed: ${raw.tables.length} tables match ${basename(configPath)}` +
            (warnings.length ? ` (${count(warnings.length, "warning")})` : ""),
    );
    if (failed) process.exitCode = 1;
  });

withSourceOptions(
  program
    .command("diff")
    .description("show what changed in the schema since a saved schema.json snapshot"),
)
  .option("--base <path>", "snapshot to compare against", "er-diagram/schema.json")
  .option("--config <path>", "config file (default: auto-detect in cwd)")
  .option("--format <format>", "text | markdown | json", "text")
  .option("--exit-code", "exit 1 when the schema changed", false)
  .action(
    async (opts: SourceOpts & { base: string; config?: string; format: string; exitCode: boolean }) => {
      if (!["text", "markdown", "json"].includes(opts.format)) {
        throw new Error(`unknown --format "${opts.format}" (text | markdown | json)`);
      }
      const basePath = resolve(opts.base);
      if (!existsSync(basePath)) {
        throw new Error(
          `${basePath} not found: pass --base <schema.json> (\`generate\` writes one into its output directory)`,
        );
      }
      const before = JSON.parse(readFileSync(basePath, "utf8")) as RawSchema;
      const configPath = opts.config ? resolve(opts.config) : findConfig(process.cwd());
      const config = configPath ? loadConfig(configPath) : {};
      const after = await loadRawSchema(opts, config.connection, configPath ? dirname(configPath) : undefined);
      const diff = diffRawSchemas(before, after, new Set([...DEFAULT_EXCLUDES, ...(config.exclude ?? [])]));
      process.stdout.write(
        opts.format === "json"
          ? JSON.stringify(diff, null, 2) + "\n"
          : opts.format === "markdown"
            ? formatDiffMarkdown(diff)
            : formatDiffText(diff),
      );
      if (opts.exitCode && !isEmptyDiff(diff)) process.exitCode = 1;
    },
  );

program.parseAsync().catch((err: unknown) => {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
