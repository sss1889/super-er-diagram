import { beforeAll, describe, expect, it } from "vitest";
import type { RawSchema } from "../../src/core/types.js";
import { introspectMysql } from "../../src/introspect/mysql.js";

const URL = process.env.SERD_IT_MYSQL_URL;

const FIXTURE = [
  "DROP TABLE IF EXISTS users",
  "DROP TABLE IF EXISTS organizations",
  `CREATE TABLE organizations (
     id   bigint PRIMARY KEY,
     name varchar(120) NOT NULL COMMENT 'Display name'
   ) COMMENT='Tenant root'`,
  `CREATE TABLE users (
     id              bigint PRIMARY KEY,
     organization_id bigint NOT NULL,
     plan            enum('free','pro') NOT NULL DEFAULT 'free',
     email           varchar(190),
     nickname        varchar(60),
     CONSTRAINT fk_users_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
     UNIQUE KEY uq_users_email (email),
     KEY idx_users_org_plan (organization_id, plan)
   )`,
];

describe.skipIf(!URL)("mysql introspection (live database)", () => {
  let raw: RawSchema;

  beforeAll(async () => {
    const mysql = await import("mysql2/promise");
    const conn = await mysql.createConnection(URL!);
    try {
      for (const stmt of FIXTURE) await conn.query(stmt);
    } finally {
      await conn.end();
    }
    raw = await introspectMysql(URL!);
  });

  it("reads table and column comments", () => {
    const org = raw.tables.find((t) => t.name === "organizations")!;
    expect(org.comment).toBe("Tenant root");
    expect(org.columns.find((c) => c.name === "name")?.comment).toBe("Display name");
  });

  it("keeps full MySQL column types (enum) and nullability", () => {
    const users = raw.tables.find((t) => t.name === "users")!;
    expect(users.columns.find((c) => c.name === "plan")?.type).toBe("enum('free','pro')");
    expect(users.columns.find((c) => c.name === "email")?.nullable).toBe(true);
    expect(users.columns.find((c) => c.name === "id")?.pk).toBe(true);
  });

  it("resolves foreign keys", () => {
    const fk = raw.foreignKeys.find((f) => f.table === "users");
    expect(fk).toMatchObject({
      column: "organization_id",
      refTable: "organizations",
      refColumn: "id",
    });
  });

  it("reads enum values, indexes and constraint names", () => {
    const users = raw.tables.find((t) => t.name === "users")!;
    expect(users.columns.find((c) => c.name === "plan")?.enumValues).toEqual(["free", "pro"]);
    const byName = Object.fromEntries((users.indexes ?? []).map((ix) => [ix.name, ix]));
    expect(byName.PRIMARY).toEqual({ name: "PRIMARY", columns: ["id"], unique: true, primary: true });
    expect(byName.uq_users_email).toEqual({ name: "uq_users_email", columns: ["email"], unique: true });
    expect(byName.idx_users_org_plan).toEqual({
      name: "idx_users_org_plan",
      columns: ["organization_id", "plan"],
      unique: false,
    });
    expect(raw.foreignKeys.find((f) => f.table === "users")?.constraint).toBe("fk_users_org");
  });
});
