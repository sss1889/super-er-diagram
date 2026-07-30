import type { RawColumn, RawSchema, RawTable } from "../../src/core/types.js";

export function col(name: string, over: Partial<RawColumn> = {}): RawColumn {
  return { name, type: "bigint", nullable: false, pk: name === "id", ...over };
}

export function tbl(name: string, columns: string[] = ["id"], over: Partial<RawTable> = {}): RawTable {
  return { name, columns: columns.map((c) => col(c)), ...over };
}

export function rawSchema(over: Partial<RawSchema> = {}): RawSchema {
  return {
    dialect: "postgres",
    database: "testdb",
    schema: "public",
    tables: [],
    foreignKeys: [],
    introspectedAt: "2026-07-30T00:00:00.000Z",
    ...over,
  };
}

/** Evaluate a generated data.js and return the window stub it wrote to. */
export function evalDataJs(code: string): { SCHEMA?: any } {
  const windowStub: { SCHEMA?: any } = {};
  new Function("window", code)(windowStub);
  return windowStub;
}
