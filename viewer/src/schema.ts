import type { Domain, Relation, SchemaData, TableDef } from "../../src/core/types";

declare global {
  interface Window {
    SCHEMA?: SchemaData;
  }
}

export interface Neighbours {
  [tableId: string]: { in: Relation[]; out: Relation[] };
}

/** `window.SCHEMA` with the optional maps filled in and FK neighbours indexed. */
export interface LiveSchema extends SchemaData {
  TABLES_BY_ID: Record<string, TableDef>;
  DOMAIN_BY_ID: Record<string, Domain>;
  NEIGHBOURS: Neighbours;
  HIDDEN: Set<string>;
}

export function toLiveSchema(S: SchemaData): LiveSchema {
  const NEIGHBOURS: Neighbours = {};
  for (const t of S.TABLES) NEIGHBOURS[t.id] = { in: [], out: [] };
  for (const r of S.RELATIONS) {
    NEIGHBOURS[r.from]?.out.push(r);
    if (NEIGHBOURS[r.to]) NEIGHBOURS[r.to].in.push(r);
  }
  return {
    ...S,
    TABLES_BY_ID: S.TABLES_BY_ID ?? Object.fromEntries(S.TABLES.map((t) => [t.id, t])),
    DOMAIN_BY_ID: S.DOMAIN_BY_ID ?? Object.fromEntries(S.DOMAINS.map((d) => [d.id, d])),
    NEIGHBOURS,
    HIDDEN: new Set(S.HIDDEN_FK_COLS ?? []),
  };
}
