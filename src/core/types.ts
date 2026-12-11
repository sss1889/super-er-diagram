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
  /** The `fk` target was guessed from the column name; the database has no constraint. */
  fkInferred?: boolean;
  nullable?: boolean;
  /** The column alone is covered by a unique index. */
  unique?: boolean;
  /** Allowed values when the column has an enum type. */
  enum?: string[];
  note?: string;
}

export interface IndexDef {
  name: string;
  columns: string[];
  unique?: boolean;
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
  /** Secondary indexes (the primary key is on the columns already). */
  indexes?: IndexDef[];
  rows?: number;
  sample?: Array<Record<string, unknown>>;
}

export interface Relation {
  from: string;
  to: string;
  column: string;
  /** The referencing columns are unique, so this is one-to-one rather than one-to-many. */
  unique?: boolean;
  /** Guessed from the column name; the database has no constraint. */
  inferred?: boolean;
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
  /** Allowed values when the column has an enum type. */
  enumValues?: string[];
}

export interface RawIndex {
  name: string;
  /** Key columns in index order; an expression key is listed as "(expression)". */
  columns: string[];
  unique: boolean;
  primary?: boolean;
  /** Partial or expression index: its uniqueness does not cover every row. */
  partial?: boolean;
}

export interface RawTable {
  /** Qualified as `schema.table` for tables outside the first introspected schema. */
  name: string;
  comment?: string;
  columns: RawColumn[];
  indexes?: RawIndex[];
}

export interface RawForeignKey {
  table: string;
  column: string;
  refTable: string;
  refColumn: string;
  /** Constraint name; groups the columns of a composite key. */
  constraint?: string;
}

export interface RawSchema {
  dialect: "postgres" | "mysql" | "sqlite";
  database?: string;
  schema?: string;
  /** Every introspected schema, first one first, when there is more than one. */
  schemas?: string[];
  tables: RawTable[];
  foreignKeys: RawForeignKey[];
  introspectedAt: string;
}
