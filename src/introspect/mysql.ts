import type { RawColumn, RawForeignKey, RawIndex, RawSchema, RawTable } from "../core/types.js";

/** Values of an `enum('a','b')` column type; quotes inside a value are doubled. */
export function parseEnumValues(columnType: string): string[] | undefined {
  const m = /^enum\((.*)\)$/is.exec(columnType);
  if (!m) return undefined;
  return [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map((v) => v[1].replace(/''/g, "'"));
}

/** Introspect a MySQL/MariaDB database via information_schema. */
export async function introspectMysql(url: string): Promise<RawSchema> {
  const mysql = await import("mysql2/promise");
  const conn = await mysql.createConnection(url);
  try {
    const [tableRows] = (await conn.query(
      `SELECT TABLE_NAME AS name, TABLE_COMMENT AS comment
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
       ORDER BY TABLE_NAME`,
    )) as unknown as [Array<{ name: string; comment: string | null }>];

    const [colRows] = (await conn.query(
      `SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name, COLUMN_TYPE AS column_type,
              IS_NULLABLE AS is_nullable, COLUMN_KEY AS column_key, COLUMN_COMMENT AS comment
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
       ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    )) as unknown as [
      Array<{
        table_name: string;
        column_name: string;
        column_type: string;
        is_nullable: string;
        column_key: string;
        comment: string | null;
      }>,
    ];

    const [fkRows] = (await conn.query(
      `SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name,
              REFERENCED_TABLE_NAME AS ref_table, REFERENCED_COLUMN_NAME AS ref_column,
              CONSTRAINT_NAME AS constraint_name
       FROM information_schema.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`,
    )) as unknown as [
      Array<{
        table_name: string;
        column_name: string;
        ref_table: string;
        ref_column: string;
        constraint_name: string;
      }>,
    ];

    // One row per key part; a functional key part has no column name.
    const [indexRows] = (await conn.query(
      `SELECT TABLE_NAME AS table_name, INDEX_NAME AS index_name, NON_UNIQUE AS non_unique,
              COLUMN_NAME AS column_name
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE()
       ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`,
    )) as unknown as [
      Array<{ table_name: string; index_name: string; non_unique: number | string; column_name: string | null }>,
    ];

    const indexesByTable = new Map<string, Map<string, RawIndex>>();
    for (const r of indexRows) {
      const byName = indexesByTable.get(r.table_name) ?? new Map<string, RawIndex>();
      const ix = byName.get(r.index_name) ?? {
        name: r.index_name,
        columns: [],
        unique: Number(r.non_unique) === 0,
        ...(r.index_name === "PRIMARY" ? { primary: true } : {}),
      };
      ix.columns.push(r.column_name ?? "(expression)");
      if (r.column_name == null) ix.partial = true;
      byName.set(r.index_name, ix);
      indexesByTable.set(r.table_name, byName);
    }

    const colsByTable = new Map<string, RawColumn[]>();
    for (const r of colRows) {
      const list = colsByTable.get(r.table_name) ?? [];
      const enumValues = parseEnumValues(r.column_type);
      list.push({
        name: r.column_name,
        type: r.column_type,
        nullable: r.is_nullable === "YES",
        pk: r.column_key === "PRI",
        ...(r.comment ? { comment: r.comment } : {}),
        ...(enumValues?.length ? { enumValues } : {}),
      });
      colsByTable.set(r.table_name, list);
    }

    const tables: RawTable[] = tableRows.map((r) => {
      const indexes = indexesByTable.get(r.name);
      return {
        name: r.name,
        ...(r.comment ? { comment: r.comment } : {}),
        columns: colsByTable.get(r.name) ?? [],
        ...(indexes ? { indexes: [...indexes.values()] } : {}),
      };
    });

    const foreignKeys: RawForeignKey[] = fkRows.map((r) => ({
      table: r.table_name,
      column: r.column_name,
      refTable: r.ref_table,
      refColumn: r.ref_column,
      constraint: r.constraint_name,
    }));

    return {
      dialect: "mysql",
      database: conn.config.database ?? undefined,
      tables,
      foreignKeys,
      introspectedAt: new Date().toISOString(),
    };
  } finally {
    await conn.end();
  }
}
