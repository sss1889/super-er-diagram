#!/usr/bin/env node
import { Command } from "commander";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename, resolve } from "node:path";
import type { RawSchema } from "../core/types.js";
import { buildSchemaData, emitDataJs } from "../core/build.js";
import { CONFIG_BASENAMES, findConfig, loadConfig, type ConnectionConfig } from "../core/config.js";
import { introspectPostgres } from "../introspect/postgres.js";
import { introspectMysql } from "../introspect/mysql.js";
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
}

async function loadRawSchema(opts: SourceOpts, connection: ConnectionConfig = {}): Promise<RawSchema> {
  if (opts.fromJson) {
    return JSON.parse(readFileSync(resolve(opts.fromJson), "utf8")) as RawSchema;
  }
  const envVar = connection.envVar ?? "DATABASE_URL";
  const url = opts.url ?? process.env[envVar];
  if (!url) {
    const hints = await detectLocalDbHints();
    throw new Error(
      [
        `no database URL: pass --url, set ${envVar} (a .env in cwd is read automatically), or use --from-json <schema.json>`,
        ...hints.map((h) => `detected: ${h}`),
      ].join("\n"),
    );
  }
  const schemaName = opts.schema ?? connection.schema ?? "public";
  if (/^postgres(ql)?:/.test(url)) return introspectPostgres(url, schemaName);
  if (/^mysql:/.test(url)) return introspectMysql(url);
  throw new Error(`unsupported database URL scheme: ${url.split(":")[0]}:// (postgres/mysql only)`);
}

loadDotEnv();

const program = new Command();
program
  .name("super-er-diagram")
  .description(
    "Two-layer ER diagram: a columns-free overview + on-click table details, generated from your database.",
  )
  .version(PKG.version);

program
  .command("init")
  .description("introspect the database and write a draft config for review")
  .option("--url <url>", "database URL (postgres:// or mysql://; falls back to $DATABASE_URL)")
  .option("--schema <name>", "PostgreSQL schema name (default: public)")
  .option("--from-json <path>", "read a previously saved schema.json instead of a live database")
  .option("--config <path>", "config file to write", CONFIG_BASENAMES[0])
  .option("--force", "overwrite an existing config", false)
  .action(async (opts: SourceOpts & { config: string; force: boolean }) => {
    const configPath = resolve(opts.config);
    if (existsSync(configPath) && !opts.force) {
      throw new Error(`${configPath} already exists (use --force to overwrite)`);
    }
    const raw = await loadRawSchema(opts);
    const title = raw.database ?? basename(process.cwd());
    writeFileSync(configPath, renderDraftConfig(raw, title));
    console.log(`wrote ${configPath} (${raw.tables.length} tables)`);
    console.log("next: review domains/roles/descriptions, then run `super-er-diagram generate`");
  });

program
  .command("generate")
  .description("generate the static viewer site (index.html + assets + data.js)")
  .option("--url <url>", "database URL (postgres:// or mysql://; falls back to the configured env var)")
  .option("--schema <name>", "PostgreSQL schema name (default: from config, else public)")
  .option("--from-json <path>", "read a previously saved schema.json instead of a live database")
  .option("--config <path>", "config file (default: auto-detect in cwd)")
  .option("--out <dir>", "output directory", "er-diagram")
  .option("--no-schema-json", "skip writing schema.json (the raw introspection snapshot) into the output")
  .action(async (opts: SourceOpts & { config?: string; out: string; schemaJson: boolean }) => {
    const configPath = opts.config ? resolve(opts.config) : findConfig(process.cwd());
    const config = configPath ? loadConfig(configPath) : {};
    if (!configPath) {
      console.warn("no config found — all tables land in 'uncategorized' (run `init` to draft one)");
    }

    const raw = await loadRawSchema(opts, config.connection);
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

program.parseAsync().catch((err: unknown) => {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
