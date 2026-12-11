import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { RawColumn, RawForeignKey, RawIndex, RawSchema, RawTable } from "../core/types.js";

/** Read a schema.prisma file, or every *.prisma file of a multi-file schema directory. */
export function readPrismaSource(path: string): string {
  if (!statSync(path).isDirectory()) return readFileSync(path, "utf8");
  const files = (readdirSync(path, { recursive: true }) as string[]).filter((f) => f.endsWith(".prisma")).sort();
  if (!files.length) throw new Error(`no .prisma files in ${path}`);
  return files.map((f) => readFileSync(join(path, f), "utf8")).join("\n");
}

interface Block {
  kind: string;
  name: string;
  doc: string;
  lines: Array<{ text: string; doc: string }>;
}

/** Split the source into `model` / `enum` / … blocks, keeping `///` docs and dropping `//` comments. */
function readBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  let doc: string[] = [];
  for (const rawLine of source.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (line.startsWith("///")) {
      doc.push(line.slice(3).trim());
      continue;
    }
    let trailingDoc = "";
    const comment = findComment(line);
    if (comment >= 0) {
      if (line.startsWith("///", comment)) trailingDoc = line.slice(comment + 3).trim();
      line = line.slice(0, comment).trim();
    }
    if (!line) {
      if (comment < 0) doc = [];
      continue;
    }
    if (!current) {
      const m = /^(model|enum|view|type|datasource|generator)\s+(\w+)\s*\{$/.exec(line);
      if (m) current = { kind: m[1], name: m[2], doc: doc.join(" "), lines: [] };
      doc = [];
      continue;
    }
    if (line === "}") {
      blocks.push(current);
      current = null;
    } else {
      current.lines.push({ text: line, doc: [...doc, trailingDoc].filter(Boolean).join(" ") });
    }
    doc = [];
  }
  return blocks;
}

/** Index of a `//` comment outside string literals, or -1. */
function findComment(line: string): number {
  let inString = false;
  for (let i = 0; i < line.length - 1; i++) {
    const ch = line[i];
    if (ch === "\\" && inString) i++;
    else if (ch === '"') inString = !inString;
    else if (!inString && ch === "/" && line[i + 1] === "/") return i;
  }
  return -1;
}

/** The balanced `(...)` argument text of `@name(...)` in an attribute string, or undefined. */
function attrArgs(attrs: string, name: string): string | undefined {
  const re = new RegExp(`(^|\\s)${name.replace(/[.@]/g, "\\$&")}(\\(|\\s|$)`);
  const m = re.exec(attrs);
  if (!m) return undefined;
  const open = m.index + m[0].length - 1;
  if (attrs[open] !== "(") return "";
  let depth = 0;
  let inString = false;
  for (let i = open; i < attrs.length; i++) {
    const ch = attrs[i];
    if (ch === "\\" && inString) i++;
    else if (ch === '"') inString = !inString;
    else if (!inString && ch === "(") depth++;
    else if (!inString && ch === ")" && --depth === 0) return attrs.slice(open + 1, i);
  }
  return attrs.slice(open + 1);
}

const str = (args: string | undefined, key?: string): string | undefined => {
  if (args == null) return undefined;
  const m = key ? new RegExp(`\\b${key}\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(args) : /^\s*"((?:[^"\\]|\\.)*)"/.exec(args);
  return m?.[1];
};

/** Field names of a `[a, b(sort: Desc)]` list, either named (`fields: [...]`) or leading. */
function list(args: string | undefined, key?: string): string[] {
  if (args == null) return [];
  const m = key ? new RegExp(`\\b${key}\\s*:\\s*\\[([^\\]]*)\\]`).exec(args) : /^\s*\[([^\]]*)\]/.exec(args);
  if (!m) return [];
  return m[1]
    .replace(/\([^)]*\)/g, "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const SCALARS = new Set(["String", "Boolean", "Int", "BigInt", "Float", "Decimal", "DateTime", "Json", "Bytes"]);
const DIALECTS: Record<string, RawSchema["dialect"]> = {
  postgresql: "postgres",
  postgres: "postgres",
  cockroachdb: "postgres",
  mysql: "mysql",
  sqlite: "sqlite",
};

interface Field {
  name: string;
  type: string;
  optional: boolean;
  isList: boolean;
  attrs: string;
  doc: string;
}

/**
 * Build a schema from Prisma schema source, without a database. Table and
 * column names follow `@@map` / `@map`, i.e. what the database would hold.
 */
export function parsePrismaSchema(source: string, name?: string): RawSchema {
  const blocks = readBlocks(source);
  const models = blocks.filter((b) => b.kind === "model");
  const tableOf = new Map<string, string>();
  for (const m of models) {
    const mapped = m.lines.map((l) => str(attrArgs(l.text, "@@map"))).find((v) => v != null);
    tableOf.set(m.name, mapped ?? m.name);
  }

  const enums = new Map<string, { name: string; values: string[] }>();
  for (const e of blocks.filter((b) => b.kind === "enum")) {
    const values: string[] = [];
    let mapped = e.name;
    for (const { text } of e.lines) {
      if (text.startsWith("@@")) {
        mapped = str(attrArgs(text, "@@map")) ?? mapped;
        continue;
      }
      const [value, ...rest] = text.split(/\s+/);
      values.push(str(attrArgs(rest.join(" "), "@map")) ?? value);
    }
    enums.set(e.name, { name: mapped, values });
  }

  const fieldsOf = new Map<string, Field[]>();
  for (const m of models) {
    const fields: Field[] = [];
    for (const { text, doc } of m.lines) {
      if (text.startsWith("@@")) continue;
      const fm = /^(\w+)\s+([\w.]+(?:\("[^"]*"\))?)(\[\]|\?)?\s*(.*)$/.exec(text);
      if (!fm) continue;
      fields.push({ name: fm[1], type: fm[2], optional: fm[3] === "?", isList: fm[3] === "[]", attrs: fm[4], doc });
    }
    fieldsOf.set(m.name, fields);
  }

  const columnOf = (model: string, field: string): string => {
    const f = fieldsOf.get(model)?.find((x) => x.name === field);
    return (f && str(attrArgs(f.attrs, "@map"))) ?? field;
  };

  const tables: RawTable[] = [];
  const foreignKeys: RawForeignKey[] = [];

  for (const m of models) {
    const table = tableOf.get(m.name)!;
    const fields = fieldsOf.get(m.name)!;
    const blockAttrs = m.lines.filter((l) => l.text.startsWith("@@")).map((l) => l.text);
    const compositeId = blockAttrs.map((a) => list(attrArgs(a, "@@id"))).find((l) => l.length) ?? [];

    const columns: RawColumn[] = [];
    const indexes: RawIndex[] = [];
    for (const f of fields) {
      const en = enums.get(f.type);
      const scalar = SCALARS.has(f.type) || f.type.startsWith("Unsupported") || !!en;
      if (!scalar || (f.isList && tableOf.has(f.type))) continue;
      const column = str(attrArgs(f.attrs, "@map")) ?? f.name;
      const native = /@db\.(\w+(?:\([^)]*\))?)/.exec(f.attrs)?.[1];
      const unsupported = /^Unsupported\("([^"]*)"\)$/.exec(f.type)?.[1];
      const pk = attrArgs(f.attrs, "@id") != null || compositeId.includes(f.name);
      columns.push({
        name: column,
        type: (en?.name ?? native ?? unsupported ?? f.type) + (f.isList ? "[]" : ""),
        nullable: f.optional && !pk,
        pk,
        ...(f.doc ? { comment: f.doc } : {}),
        ...(en ? { enumValues: en.values } : {}),
      });
      const unique = attrArgs(f.attrs, "@unique");
      if (unique != null) {
        indexes.push({ name: str(unique, "map") ?? `${table}_${column}_key`, columns: [column], unique: true });
      }
    }

    for (const a of blockAttrs) {
      for (const [attr, unique, suffix] of [["@@unique", true, "key"], ["@@index", false, "idx"]] as const) {
        const args = attrArgs(a, attr);
        const cols = list(args, "fields").length ? list(args, "fields") : list(args);
        if (!cols.length) continue;
        const mappedCols = cols.map((c) => columnOf(m.name, c));
        indexes.push({
          name: str(args, "map") ?? `${table}_${mappedCols.join("_")}_${suffix}`,
          columns: mappedCols,
          unique,
        });
      }
    }

    for (const f of fields) {
      if (!tableOf.has(f.type) || f.isList) continue;
      const rel = attrArgs(f.attrs, "@relation");
      const from = list(rel, "fields");
      const to = list(rel, "references");
      if (!from.length || from.length !== to.length) continue;
      const cols = from.map((c) => columnOf(m.name, c));
      const constraint = str(rel, "map") ?? `${table}_${cols.join("_")}_fkey`;
      from.forEach((_, i) => {
        foreignKeys.push({
          table,
          column: cols[i],
          refTable: tableOf.get(f.type)!,
          refColumn: columnOf(f.type, to[i]),
          constraint,
        });
      });
    }

    tables.push({
      name: table,
      ...(m.doc ? { comment: m.doc } : {}),
      columns,
      ...(indexes.length ? { indexes } : {}),
    });
  }

  addImplicitJoinTables(models.map((m) => m.name), fieldsOf, tableOf, tables, foreignKeys);

  const provider = blocks
    .filter((b) => b.kind === "datasource")
    .flatMap((b) => b.lines)
    .map((l) => /^provider\s*=\s*"(\w+)"/.exec(l.text)?.[1])
    .find(Boolean);

  return {
    dialect: DIALECTS[provider ?? ""] ?? "postgres",
    ...(name ? { database: name } : {}),
    tables,
    foreignKeys,
    introspectedAt: new Date().toISOString(),
  };
}

/**
 * Prisma stores an implicit many-to-many relation (list fields on both
 * sides, no `fields:`) in a `_AToB` table with columns A and B; add those.
 */
function addImplicitJoinTables(
  modelNames: string[],
  fieldsOf: Map<string, Field[]>,
  tableOf: Map<string, string>,
  tables: RawTable[],
  foreignKeys: RawForeignKey[],
) {
  const idOf = (model: string): { column: string; type: string } | undefined => {
    const f = fieldsOf.get(model)?.find((x) => attrArgs(x.attrs, "@id") != null);
    if (!f) return undefined;
    const table = tables.find((t) => t.name === tableOf.get(model));
    const column = str(attrArgs(f.attrs, "@map")) ?? f.name;
    return { column, type: table?.columns.find((c) => c.name === column)?.type ?? f.type };
  };
  const seen = new Set<string>();
  for (const model of modelNames) {
    for (const f of fieldsOf.get(model) ?? []) {
      if (!f.isList || !tableOf.has(f.type)) continue;
      const relName = str(attrArgs(f.attrs, "@relation")) ?? str(attrArgs(f.attrs, "@relation"), "name");
      const back = (fieldsOf.get(f.type) ?? []).find((o) => {
        if (o.type !== model || !o.isList) return false;
        if (f.type === model && o.name === f.name) return false;
        const oName = str(attrArgs(o.attrs, "@relation")) ?? str(attrArgs(o.attrs, "@relation"), "name");
        return oName === relName;
      });
      if (!back) continue;
      const [a, b] = [model, f.type].sort();
      const joinName = `_${relName ?? `${a}To${b}`}`;
      if (seen.has(joinName)) continue;
      seen.add(joinName);
      const idA = idOf(a), idB = idOf(b);
      if (!idA || !idB) continue;
      tables.push({
        name: joinName,
        columns: [
          { name: "A", type: idA.type, nullable: false, pk: false },
          { name: "B", type: idB.type, nullable: false, pk: false },
        ],
        indexes: [{ name: `${joinName}_AB_unique`, columns: ["A", "B"], unique: true }],
      });
      foreignKeys.push(
        { table: joinName, column: "A", refTable: tableOf.get(a)!, refColumn: idA.column, constraint: `${joinName}_A_fkey` },
        { table: joinName, column: "B", refTable: tableOf.get(b)!, refColumn: idB.column, constraint: `${joinName}_B_fkey` },
      );
    }
  }
}

