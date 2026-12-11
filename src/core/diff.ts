import type { RawColumn, RawForeignKey, RawSchema } from "./types.js";

export interface ColumnChange {
  name: string;
  /** Human-readable changes, e.g. "varchar(80) → text". */
  changes: string[];
}

export interface TableDiff {
  name: string;
  addedColumns: RawColumn[];
  removedColumns: RawColumn[];
  changedColumns: ColumnChange[];
  addedForeignKeys: RawForeignKey[];
  removedForeignKeys: RawForeignKey[];
}

export interface SchemaDiff {
  addedTables: Array<{ name: string; columnCount: number }>;
  removedTables: string[];
  changedTables: TableDiff[];
}

const fkKey = (fk: RawForeignKey) => `${fk.column} ${fk.refTable} ${fk.refColumn}`;
const fkText = (fk: RawForeignKey) => `${fk.column} → ${fk.refTable}.${fk.refColumn}`;

/**
 * Structural diff between two introspection snapshots. `ignore` names tables
 * left out on both sides (migration bookkeeping, config `exclude`).
 */
export function diffRawSchemas(
  before: RawSchema,
  after: RawSchema,
  ignore: ReadonlySet<string> = new Set(),
): SchemaDiff {
  const beforeTables = new Map(before.tables.filter((t) => !ignore.has(t.name)).map((t) => [t.name, t]));
  const afterTables = new Map(after.tables.filter((t) => !ignore.has(t.name)).map((t) => [t.name, t]));

  const fksByTable = (schema: RawSchema) => {
    const m = new Map<string, RawForeignKey[]>();
    for (const fk of schema.foreignKeys) {
      const list = m.get(fk.table) ?? [];
      list.push(fk);
      m.set(fk.table, list);
    }
    return m;
  };
  const beforeFks = fksByTable(before);
  const afterFks = fksByTable(after);

  const diff: SchemaDiff = { addedTables: [], removedTables: [], changedTables: [] };

  for (const [name, t] of afterTables) {
    if (!beforeTables.has(name)) diff.addedTables.push({ name, columnCount: t.columns.length });
  }
  for (const name of beforeTables.keys()) {
    if (!afterTables.has(name)) diff.removedTables.push(name);
  }

  for (const [name, a] of afterTables) {
    const b = beforeTables.get(name);
    if (!b) continue;
    const bCols = new Map(b.columns.map((c) => [c.name, c]));
    const aCols = new Map(a.columns.map((c) => [c.name, c]));

    const changedColumns: ColumnChange[] = [];
    for (const [colName, ac] of aCols) {
      const bc = bCols.get(colName);
      if (!bc) continue;
      const changes: string[] = [];
      if (bc.type !== ac.type) changes.push(`${bc.type} → ${ac.type}`);
      if (bc.nullable !== ac.nullable) changes.push(ac.nullable ? "not null → null" : "null → not null");
      if (bc.pk !== ac.pk) changes.push(ac.pk ? "now part of the primary key" : "no longer part of the primary key");
      if (changes.length) changedColumns.push({ name: colName, changes });
    }

    const bFk = new Map((beforeFks.get(name) ?? []).map((fk) => [fkKey(fk), fk]));
    const aFk = new Map((afterFks.get(name) ?? []).map((fk) => [fkKey(fk), fk]));

    const td: TableDiff = {
      name,
      addedColumns: a.columns.filter((c) => !bCols.has(c.name)),
      removedColumns: b.columns.filter((c) => !aCols.has(c.name)),
      changedColumns,
      addedForeignKeys: [...aFk].filter(([k]) => !bFk.has(k)).map(([, fk]) => fk),
      removedForeignKeys: [...bFk].filter(([k]) => !aFk.has(k)).map(([, fk]) => fk),
    };
    if (
      td.addedColumns.length ||
      td.removedColumns.length ||
      td.changedColumns.length ||
      td.addedForeignKeys.length ||
      td.removedForeignKeys.length
    ) {
      diff.changedTables.push(td);
    }
  }

  diff.addedTables.sort((x, y) => x.name.localeCompare(y.name));
  diff.removedTables.sort();
  diff.changedTables.sort((x, y) => x.name.localeCompare(y.name));
  return diff;
}

export function isEmptyDiff(diff: SchemaDiff): boolean {
  return !diff.addedTables.length && !diff.removedTables.length && !diff.changedTables.length;
}

const colText = (c: RawColumn) => `${c.name}  ${c.type}${c.nullable ? " null" : ""}${c.pk ? " pk" : ""}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function summary(diff: SchemaDiff): string {
  return [
    `${plural(diff.addedTables.length, "table")} added`,
    `${diff.removedTables.length} removed`,
    `${diff.changedTables.length} changed`,
  ].join(", ");
}

export function formatDiffText(diff: SchemaDiff): string {
  if (isEmptyDiff(diff)) return "no schema changes\n";
  const lines: string[] = [];
  for (const t of diff.addedTables) lines.push(`+ table ${t.name} (${plural(t.columnCount, "column")})`);
  for (const name of diff.removedTables) lines.push(`- table ${name}`);
  for (const t of diff.changedTables) {
    lines.push(`~ table ${t.name}`);
    for (const c of t.addedColumns) lines.push(`    + column ${colText(c)}`);
    for (const c of t.removedColumns) lines.push(`    - column ${c.name}`);
    for (const c of t.changedColumns) lines.push(`    ~ column ${c.name}  ${c.changes.join("; ")}`);
    for (const fk of t.addedForeignKeys) lines.push(`    + fk ${fkText(fk)}`);
    for (const fk of t.removedForeignKeys) lines.push(`    - fk ${fkText(fk)}`);
  }
  lines.push("", summary(diff), "");
  return lines.join("\n");
}

/** Markdown suited to a pull-request comment. */
export function formatDiffMarkdown(diff: SchemaDiff): string {
  if (isEmptyDiff(diff)) return "No schema changes.\n";
  const code = (s: string) => "`" + s + "`";
  const lines: string[] = [`**Schema changes** — ${summary(diff)}`, ""];
  if (diff.addedTables.length) {
    lines.push("### Added tables", "");
    for (const t of diff.addedTables) lines.push(`- ${code(t.name)} (${plural(t.columnCount, "column")})`);
    lines.push("");
  }
  if (diff.removedTables.length) {
    lines.push("### Removed tables", "");
    for (const name of diff.removedTables) lines.push(`- ${code(name)}`);
    lines.push("");
  }
  if (diff.changedTables.length) {
    lines.push("### Changed tables", "");
    for (const t of diff.changedTables) {
      lines.push(`- ${code(t.name)}`);
      for (const c of t.addedColumns) lines.push(`  - added column ${code(c.name)} (${c.type}${c.nullable ? ", nullable" : ""})`);
      for (const c of t.removedColumns) lines.push(`  - removed column ${code(c.name)}`);
      for (const c of t.changedColumns) lines.push(`  - changed column ${code(c.name)}: ${c.changes.join("; ")}`);
      for (const fk of t.addedForeignKeys) lines.push(`  - added foreign key ${code(fkText(fk))}`);
      for (const fk of t.removedForeignKeys) lines.push(`  - removed foreign key ${code(fkText(fk))}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
