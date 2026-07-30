// ============================================================
// Shared data contract.
//
// `SchemaData` is what the generated `data.js` assigns to `window.SCHEMA`
// and what the viewer renders. It stays backward-compatible with the
// original hand-written data.js files: `jp` is accepted as an alias for
// `label`, and TABLES_BY_ID / DOMAIN_BY_ID / LAYOUT_COLUMNS are optional
// (the viewer derives or defaults them).
// ============================================================

export const ROLES = ["hub", "tx", "child", "master", "log", "join"] as const;
export type Role = (typeof ROLES)[number];

export interface Domain {
  id: string;
  /** Display name. */
  label?: string;
  /** Legacy alias of `label`. */
  jp?: string;
  /** Short code shown in cluster headers, e.g. "IAM". */
  short?: string;
  color?: string;
  /** Render in neutral gray tones (e.g. admin/common domains). */
  neutral?: boolean;
}

export interface ColumnDef {
  name: string;
  type: string;
  pk?: boolean;
  /** Referenced table id when this column is a foreign key. */
  fk?: string;
  nullable?: boolean;
  note?: string;
}

export interface TableDef {
  id: string;
  label?: string;
  /** Legacy alias of `label`. */
  jp?: string;
  domain: string;
  role: Role | string;
  /** One-line description shown in the detail panel. */
  desc?: string;
  columns: ColumnDef[];
  rows?: number;
  sample?: Array<Record<string, unknown>>;
}

export interface Relation {
  from: string;
  to: string;
  column: string;
}

export interface SchemaData {
  /** Header title, e.g. "starup / example-ai". */
  TITLE?: string;
  DOMAINS: Domain[];
  TABLES: TableDef[];
  RELATIONS: Relation[];
  /**
   * FK column names whose arrows are suppressed in the diagram (typically
   * multi-tenant scope keys like organization_id). Panel links are kept.
   */
  HIDDEN_FK_COLS?: string[];
  /** Explicit cluster layout: outer array = columns, inner = domain ids top to bottom. */
  LAYOUT_COLUMNS?: string[][];
  TABLES_BY_ID?: Record<string, TableDef>;
  DOMAIN_BY_ID?: Record<string, Domain>;
  GENERATED_AT?: string;
}

// ---- raw introspection output (database-shaped, before config is applied) ----

export interface RawColumn {
  name: string;
  type: string;
  nullable: boolean;
  pk: boolean;
  comment?: string;
}

export interface RawTable {
  name: string;
  comment?: string;
  columns: RawColumn[];
}

export interface RawForeignKey {
  table: string;
  column: string;
  refTable: string;
  refColumn: string;
}

export interface RawSchema {
  dialect: "postgres" | "mysql";
  database?: string;
  schema?: string;
  tables: RawTable[];
  foreignKeys: RawForeignKey[];
  introspectedAt: string;
}
