import type { RawColumn, RawForeignKey, RawIndex, RawSchema, RawTable } from "../core/types.js";

/**
 * Introspect a PostgreSQL database via pg_catalog.
 * Partition parents ('p') are treated as tables; partition children are
 * skipped, and FK targets pointing at a partition child are normalised to
 * the parent.
 *
 * With several schemas, tables of the first one keep their bare name and
 * the others are named `schema.table`, so adding a schema later does not
 * rename what an existing config already classifies.
 */
export async function introspectPostgres(
  url: string,
  schemaNames: string | string[] = "public",
): Promise<RawSchema> {
  const schemas = [...new Set(Array.isArray(schemaNames) ? schemaNames : [schemaNames])];
  const qualify = (nsp: string, rel: string) => (nsp === schemas[0] ? rel : `${nsp}.${rel}`);

  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const tablesRes = await client.query<{ nspname: string; relname: string; comment: string | null }>(
      `SELECT n.nspname, c.relname, obj_description(c.oid, 'pg_class') AS comment
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname::text = ANY($1::text[]) AND c.relkind IN ('r', 'p') AND NOT c.relispartition
       ORDER BY array_position($1::text[], n.nspname::text), c.relname`,
      [schemas],
    );

    const colsRes = await client.query<{
      nspname: string;
      table_name: string;
      column_name: string;
      data_type: string;
      not_null: boolean;
      comment: string | null;
      enum_values: string[] | null;
    }>(
      `SELECT n.nspname,
              c.relname AS table_name,
              a.attname AS column_name,
              format_type(a.atttypid, a.atttypmod) AS data_type,
              a.attnotnull AS not_null,
              col_description(a.attrelid, a.attnum) AS comment,
              CASE WHEN t.typtype = 'e' THEN ARRAY(
                SELECT e.enumlabel::text FROM pg_enum e
                WHERE e.enumtypid = t.oid ORDER BY e.enumsortorder
              ) END AS enum_values
       FROM pg_attribute a
       JOIN pg_class c ON c.oid = a.attrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_type t ON t.oid = a.atttypid
       WHERE n.nspname::text = ANY($1::text[]) AND c.relkind IN ('r', 'p') AND NOT c.relispartition
         AND a.attnum > 0 AND NOT a.attisdropped
       ORDER BY c.relname, a.attnum`,
      [schemas],
    );

    // Key columns only (INCLUDE columns are not part of the key); an
    // expression key has no attribute and comes back as NULL.
    const indexRes = await client.query<{
      nspname: string;
      table_name: string;
      index_name: string;
      is_unique: boolean;
      is_primary: boolean;
      is_partial: boolean;
      columns: Array<string | null>;
    }>(
      `SELECT n.nspname,
              c.relname AS table_name,
              ic.relname AS index_name,
              i.indisunique AS is_unique,
              i.indisprimary AS is_primary,
              i.indpred IS NOT NULL AS is_partial,
              ARRAY(
                SELECT a.attname::text
                FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
                LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum AND k.attnum > 0
                WHERE k.ord <= i.indnkeyatts
                ORDER BY k.ord
              ) AS columns
       FROM pg_index i
       JOIN pg_class c ON c.oid = i.indrelid
       JOIN pg_class ic ON ic.oid = i.indexrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname::text = ANY($1::text[]) AND c.relkind IN ('r', 'p') AND NOT c.relispartition
       ORDER BY c.relname, ic.relname`,
      [schemas],
    );

    // FK pairs; a target that is a partition child resolves to its parent.
    const fkRes = await client.query<{
      nspname: string;
      table_name: string;
      column_name: string;
      ref_nspname: string;
      ref_table: string;
      ref_column: string;
      constraint_name: string;
    }>(
      `SELECT n.nspname,
              src_c.relname AS table_name,
              src_a.attname AS column_name,
              COALESCE(parent_n.nspname, tgt_n.nspname) AS ref_nspname,
              COALESCE(parent_c.relname, tgt_c.relname) AS ref_table,
              tgt_a.attname AS ref_column,
              con.conname AS constraint_name
       FROM pg_constraint con
       JOIN pg_class src_c ON src_c.oid = con.conrelid
       JOIN pg_namespace n ON n.oid = src_c.relnamespace
       JOIN pg_class tgt_c ON tgt_c.oid = con.confrelid
       JOIN pg_namespace tgt_n ON tgt_n.oid = tgt_c.relnamespace
       LEFT JOIN pg_inherits inh ON tgt_c.relispartition AND inh.inhrelid = tgt_c.oid
       LEFT JOIN pg_class parent_c ON parent_c.oid = inh.inhparent
       LEFT JOIN pg_namespace parent_n ON parent_n.oid = parent_c.relnamespace
       CROSS JOIN LATERAL unnest(con.conkey, con.confkey) AS k(src_att, tgt_att)
       JOIN pg_attribute src_a ON src_a.attrelid = con.conrelid AND src_a.attnum = k.src_att
       JOIN pg_attribute tgt_a ON tgt_a.attrelid = con.confrelid AND tgt_a.attnum = k.tgt_att
       WHERE con.contype = 'f' AND n.nspname::text = ANY($1::text[]) AND NOT src_c.relispartition`,
      [schemas],
    );

    const indexesByTable = new Map<string, RawIndex[]>();
    const pks = new Set<string>();
    for (const r of indexRes.rows) {
      const table = qualify(r.nspname, r.table_name);
      const hasExpression = r.columns.some((c) => c == null);
      if (r.is_primary) for (const c of r.columns) pks.add(`${table}\0${c}`);
      const list = indexesByTable.get(table) ?? [];
      list.push({
        name: r.index_name,
        columns: r.columns.map((c) => c ?? "(expression)"),
        unique: r.is_unique,
        ...(r.is_primary ? { primary: true } : {}),
        ...(r.is_partial || hasExpression ? { partial: true } : {}),
      });
      indexesByTable.set(table, list);
    }

    const colsByTable = new Map<string, RawColumn[]>();
    for (const r of colsRes.rows) {
      const table = qualify(r.nspname, r.table_name);
      const list = colsByTable.get(table) ?? [];
      // format_type qualifies types outside the search_path; a type living in
      // the table's own schema reads better bare.
      const type = r.data_type.startsWith(`${r.nspname}.`) ? r.data_type.slice(r.nspname.length + 1) : r.data_type;
      list.push({
        name: r.column_name,
        type,
        nullable: !r.not_null,
        pk: pks.has(`${table}\0${r.column_name}`),
        ...(r.comment ? { comment: r.comment } : {}),
        ...(r.enum_values?.length ? { enumValues: r.enum_values } : {}),
      });
      colsByTable.set(table, list);
    }

    const tables: RawTable[] = tablesRes.rows.map((r) => {
      const name = qualify(r.nspname, r.relname);
      const indexes = indexesByTable.get(name);
      return {
        name,
        ...(r.comment ? { comment: r.comment } : {}),
        columns: colsByTable.get(name) ?? [],
        ...(indexes ? { indexes } : {}),
      };
    });

    const foreignKeys: RawForeignKey[] = fkRes.rows.map((r) => ({
      table: qualify(r.nspname, r.table_name),
      column: r.column_name,
      refTable: qualify(r.ref_nspname, r.ref_table),
      refColumn: r.ref_column,
      constraint: r.constraint_name,
    }));

    return {
      dialect: "postgres",
      database: client.database ?? undefined,
      schema: schemas[0],
      ...(schemas.length > 1 ? { schemas } : {}),
      tables,
      foreignKeys,
      introspectedAt: new Date().toISOString(),
    };
  } finally {
    await client.end();
  }
}
