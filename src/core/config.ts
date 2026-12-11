import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import YAML from "yaml";

export interface DomainConfig {
  /** Display name, e.g. "組織・ユーザー" or "Identity & Access". */
  name?: string;
  /** Short code shown in cluster headers. Defaults to the uppercased id. */
  short?: string;
  color?: string;
  neutral?: boolean;
}

export interface TableConfig {
  domain?: string;
  role?: string;
  /** One-line description shown in the detail panel. */
  description?: string;
  /** Display name (native-language label under the table id). */
  label?: string;
}

export interface ConnectionConfig {
  /** Informative; the URL scheme is authoritative at connect time. */
  dialect?: "postgres" | "mysql" | "sqlite";
  /**
   * PostgreSQL schema name (default "public"), or a list of them. Tables
   * outside the first one are named `schema.table`.
   */
  schema?: string | string[];
  /** Environment variable holding the database URL (default "DATABASE_URL"). */
  envVar?: string;
  /**
   * Read the schema from this file instead of a database: a Prisma schema
   * (file or directory), a SQL dump or a schema.json snapshot. Relative to
   * the config file.
   */
  schemaFile?: string;
}

export interface ErdConfig {
  /** Header title, e.g. "starup / example-ai". */
  title?: string;
  /**
   * Non-secret connection metadata. Credentials never belong here — the URL
   * itself lives in the environment (or .env, loaded automatically).
   */
  connection?: ConnectionConfig;
  /** FK columns drawn without arrows (tenant scope keys etc.). */
  hiddenFkColumns?: string[];
  /**
   * Guess foreign keys from `*_id` column names where the database declares
   * none. Guessed relations are drawn dashed.
   */
  inferForeignKeys?: boolean;
  /** Table names to exclude entirely (in addition to built-in migration tables). */
  exclude?: string[];
  /** Explicit cluster layout: outer array = columns, inner = domain ids. */
  columns?: string[][];
  /** Domain id → definition. Insertion order defines display order. */
  domains?: Record<string, DomainConfig>;
  /** Table name → classification. */
  tables?: Record<string, TableConfig>;
}

export const CONFIG_BASENAMES = [
  "super-er-diagram.config.yaml",
  "super-er-diagram.config.yml",
  "super-er-diagram.config.json",
];

export function findConfig(cwd: string): string | null {
  for (const name of CONFIG_BASENAMES) {
    const p = resolve(cwd, name);
    if (existsSync(p)) return p;
  }
  return null;
}

export function loadConfig(path: string): ErdConfig {
  const text = readFileSync(path, "utf8");
  const parsed = path.endsWith(".json") ? JSON.parse(text) : YAML.parse(text);
  if (parsed == null) return {};
  if (typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${path}: config root must be a mapping`);
  }
  return validateConfig(parsed as ErdConfig, path);
}

function validateConfig(cfg: ErdConfig, path: string): ErdConfig {
  const fail = (msg: string): never => {
    throw new Error(`${path}: ${msg}`);
  };
  if (cfg.connection?.dialect && !["postgres", "mysql", "sqlite"].includes(cfg.connection.dialect)) {
    fail(`\`connection.dialect\` must be "postgres", "mysql" or "sqlite", got "${cfg.connection.dialect}"`);
  }
  const schema = cfg.connection?.schema;
  if (schema != null && typeof schema !== "string" && !(Array.isArray(schema) && schema.every((s) => typeof s === "string") && schema.length > 0)) {
    fail("`connection.schema` must be a schema name or a non-empty list of names");
  }
  if (cfg.connection?.schemaFile != null && typeof cfg.connection.schemaFile !== "string") {
    fail("`connection.schemaFile` must be a path");
  }
  if (cfg.inferForeignKeys != null && typeof cfg.inferForeignKeys !== "boolean") {
    fail("`inferForeignKeys` must be true or false");
  }
  if (cfg.columns) {
    if (!Array.isArray(cfg.columns) || cfg.columns.some((c) => !Array.isArray(c))) {
      fail("`columns` must be an array of arrays of domain ids");
    }
    const knownDomains = new Set(Object.keys(cfg.domains ?? {}));
    for (const id of cfg.columns.flat()) {
      if (!knownDomains.has(id)) fail(`\`columns\` references unknown domain "${id}"`);
    }
  }
  if (cfg.tables) {
    const knownDomains = new Set(Object.keys(cfg.domains ?? {}));
    for (const [table, tc] of Object.entries(cfg.tables)) {
      if (tc?.domain && knownDomains.size > 0 && !knownDomains.has(tc.domain)) {
        fail(`table "${table}" references unknown domain "${tc.domain}"`);
      }
    }
  }
  return cfg;
}
