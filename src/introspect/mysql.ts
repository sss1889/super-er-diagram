import type { RawColumn, RawForeignKey, RawSchema, RawTable } from "../core/types.js";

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
              REFERENCED_TABLE_NAME AS ref_table, REFERENCED_COLUMN_NAME AS ref_column
       FROM information_schema.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`,
    )) as unknown as [
      Array<{ table_name: string; column_name: string; ref_table: string; ref_column: string }>,
    ];

    const colsByTable = new Map<string, RawColumn[]>();
    for (const r of colRows) {
      const list = colsByTable.get(r.table_name) ?? [];
      list.push({
        name: r.column_name,
        type: r.column_type,
        nullable: r.is_nullable === "YES",
        pk: r.column_key === "PRI",
        ...(r.comment ? { comment: r.comment } : {}),
      });
      colsByTable.set(r.table_name, list);
    }

    const tables: RawTable[] = tableRows.map((r) => ({
      name: r.name,
      ...(r.comment ? { comment: r.comment } : {}),
      columns: colsByTable.get(r.name) ?? [],
    }));

    const foreignKeys: RawForeignKey[] = fkRows.map((r) => ({
      table: r.table_name,
      column: r.column_name,
      refTable: r.ref_table,
      refColumn: r.ref_column,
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
