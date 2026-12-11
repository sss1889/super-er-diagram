import { existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { RawColumn, RawForeignKey, RawIndex, RawSchema, RawTable } from "../core/types.js";

// The slice of node:sqlite used here (the module has no types in the
// @types/node this package builds against).
interface Statement {
  all(...params: unknown[]): Array<Record<string, unknown>>;
}
interface Database {
  prepare(sql: string): Statement;
  exec(sql: string): void;
  close(): void;
}
export interface SqliteModule {
  DatabaseSync: new (path: string, options?: { readOnly?: boolean }) => Database;
}

/**
 * Path of the database file named by a SQLite URL, or null for other URLs.
 * Accepts `sqlite:app.db`, the SQLAlchemy forms `sqlite:///relative.db` and
 * `sqlite:////absolute.db`, Prisma's `file:./dev.db`, and a bare path ending
 * in .db / .sqlite / .sqlite3.
 */
export function sqlitePathFromUrl(url: string): string | null {
  if (/^sqlite:/i.test(url)) {
    let rest = url.slice("sqlite:".length).replace(/\?.*$/, "");
    if (rest.startsWith("///")) rest = rest.slice(3);
    else if (rest.startsWith("//")) rest = rest.slice(2);
    return rest ? resolve(decodeURIComponent(rest)) : null;
  }
  if (/^file:\/\//i.test(url)) return fileURLToPath(url);
  if (/^file:/i.test(url)) return resolve(url.slice(5).replace(/\?.*$/, ""));
  if (/\.(db|sqlite3?)$/i.test(url) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) return resolve(url);
  return null;
}

/** Node's built-in SQLite driver, or undefined on a runtime that lacks it. */
export function loadSqlite(): SqliteModule | undefined {
  const getBuiltin = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  // Node 22 announces the module as experimental on load; that is noise in CLI output.
  const emitWarning = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    if (String(warning).includes("SQLite is an experimental feature")) return;
    (emitWarning as (...args: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    return getBuiltin?.("node:sqlite") as SqliteModule | undefined;
  } finally {
    process.emitWarning = emitWarning;
  }
}

/** Introspect a SQLite database file with Node's built-in driver (Node.js 22.5+). */
export async function introspectSqlite(path: string): Promise<RawSchema> {
  if (!existsSync(path)) throw new Error(`SQLite database not found: ${path}`);
  const sqlite = loadSqlite();
  if (!sqlite) {
    throw new Error(
      `reading SQLite needs Node.js 22.5 or newer (this is ${process.version}); ` +
        "upgrade Node, or export the schema with another tool and use --from-json",
    );
  }

  const db = new sqlite.DatabaseSync(path, { readOnly: true });
  try {
    const tableNames = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name")
      .all()
      .map((r) => String(r.name));

    const columnsOf = db.prepare("SELECT name, type, \"notnull\" AS not_null, pk FROM pragma_table_info(?) ORDER BY cid");
    const indexesOf = db.prepare("SELECT name, \"unique\" AS is_unique, origin, partial FROM pragma_index_list(?) ORDER BY name");
    const indexColumnsOf = db.prepare("SELECT name FROM pragma_index_info(?) ORDER BY seqno");
    const foreignKeysOf = db.prepare("SELECT id, \"table\" AS ref_table, \"from\" AS col, \"to\" AS ref_col FROM pragma_foreign_key_list(?) ORDER BY id, seq");

    const tables: RawTable[] = tableNames.map((name) => {
      const columns: RawColumn[] = columnsOf.all(name).map((r) => ({
        name: String(r.name),
        type: String(r.type || "").toLowerCase() || "any",
        nullable: Number(r.not_null) === 0 && Number(r.pk) === 0,
        pk: Number(r.pk) > 0,
      }));
      const indexes: RawIndex[] = indexesOf.all(name).map((r) => {
        const cols = indexColumnsOf.all(String(r.name)).map((c) => (c.name == null ? null : String(c.name)));
        return {
          name: String(r.name),
          columns: cols.map((c) => c ?? "(expression)"),
          unique: Number(r.is_unique) === 1,
          ...(r.origin === "pk" ? { primary: true } : {}),
          ...(Number(r.partial) === 1 || cols.includes(null) ? { partial: true } : {}),
        };
      });
      return { name, columns, ...(indexes.length ? { indexes } : {}) };
    });

    // `REFERENCES parent` without a column means the parent's primary key.
    const pkOf = new Map(
      tables.map((t) => [t.name.toLowerCase(), t.columns.filter((c) => c.pk).map((c) => c.name)]),
    );
    const nameOf = new Map(tables.map((t) => [t.name.toLowerCase(), t.name]));
    const foreignKeys: RawForeignKey[] = [];
    for (const name of tableNames) {
      const seqById = new Map<number, number>();
      for (const r of foreignKeysOf.all(name)) {
        const id = Number(r.id);
        const seq = seqById.get(id) ?? 0;
        seqById.set(id, seq + 1);
        const refKey = String(r.ref_table).toLowerCase();
        const refColumn = r.ref_col == null ? pkOf.get(refKey)?.[seq] : String(r.ref_col);
        foreignKeys.push({
          table: name,
          column: String(r.col),
          refTable: nameOf.get(refKey) ?? String(r.ref_table),
          refColumn: refColumn ?? "rowid",
          constraint: `fk_${id}`,
        });
      }
    }

    return {
      dialect: "sqlite",
      database: basename(path).replace(/\.(db|sqlite3?)$/i, ""),
      tables,
      foreignKeys,
      introspectedAt: new Date().toISOString(),
    };
  } finally {
    db.close();
  }
}
