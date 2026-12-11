import type { RawSchema } from "./types.js";
import { ROLES } from "./types.js";
import type { ErdConfig } from "./config.js";
import { DEFAULT_EXCLUDES, UNCATEGORIZED_DOMAIN } from "./build.js";
import { inferForeignKeys } from "./infer.js";

export interface CheckIssue {
  /** Errors fail `check`; warnings only fail it under `--strict`. */
  level: "error" | "warning";
  message: string;
}

/**
 * Compare the config with the schema it classifies. The config is the only
 * hand-maintained part, so this is what drifts when migrations land.
 */
export function checkConfig(raw: RawSchema, config: ErdConfig): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const excluded = new Set([...DEFAULT_EXCLUDES, ...(config.exclude ?? [])]);
  const tables = raw.tables.filter((t) => !excluded.has(t.name));
  const tableNames = new Set(tables.map((t) => t.name));
  const allNames = new Set(raw.tables.map((t) => t.name));
  const domainIds = new Set(Object.keys(config.domains ?? {}));

  for (const t of tables) {
    const tc = config.tables?.[t.name];
    if (!tc) {
      issues.push({ level: "error", message: `table "${t.name}" is in the database but not in the config` });
      continue;
    }
    if (!tc.domain || tc.domain === UNCATEGORIZED_DOMAIN || !domainIds.has(tc.domain)) {
      issues.push({ level: "error", message: `table "${t.name}" has no domain yet` });
    }
    if (tc.role && !(ROLES as readonly string[]).includes(tc.role)) {
      issues.push({
        level: "warning",
        message: `table "${t.name}" has an unknown role "${tc.role}" (expected ${ROLES.join(" | ")})`,
      });
    }
    if (!tc.description && !t.comment) {
      issues.push({ level: "warning", message: `table "${t.name}" has no description` });
    }
  }

  for (const name of Object.keys(config.tables ?? {})) {
    if (!allNames.has(name)) {
      issues.push({ level: "error", message: `table "${name}" is in the config but no longer in the database` });
    } else if (!tableNames.has(name)) {
      issues.push({ level: "warning", message: `table "${name}" is classified in the config but also excluded` });
    }
  }

  for (const name of config.exclude ?? []) {
    if (!allNames.has(name)) {
      issues.push({ level: "warning", message: `\`exclude\` lists "${name}", which is not in the database` });
    }
  }

  const fkColumns = new Set(
    [...raw.foreignKeys, ...(config.inferForeignKeys ? inferForeignKeys(raw) : [])].map((fk) => fk.column),
  );
  for (const column of config.hiddenFkColumns ?? []) {
    if (!fkColumns.has(column)) {
      issues.push({
        level: "warning",
        message: `\`hiddenFkColumns\` lists "${column}", which is not a foreign-key column`,
      });
    }
  }

  return issues;
}
