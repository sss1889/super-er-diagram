import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildSchemaData } from "../../src/core/build.js";
import { parseSqlDdl } from "../../src/introspect/sql.js";

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), "utf8");

describe("parseSqlDdl: pg_dump", () => {
  const raw = parseSqlDdl(fixture("pg_dump.sql"), "shop");
  const table = (name: string) => raw.tables.find((t) => t.name === name)!;

  it("finds the tables and nothing else", () => {
    expect(raw.dialect).toBe("postgres");
    expect(raw.tables.map((t) => t.name)).toEqual(["customers", "orders", "order items", "shipments"]);
  });

  it("reads columns, types, nullability, keys and comments", () => {
    const customers = table("customers");
    expect(customers.comment).toBe("People who buy; things");
    expect(customers.columns).toEqual([
      { name: "id", type: "bigint", nullable: false, pk: true },
      { name: "email", type: "character varying(255)", nullable: false, pk: false, comment: "Login address" },
      { name: "nickname", type: "text", nullable: true, pk: false },
      { name: "created_at", type: "timestamp with time zone", nullable: false, pk: false },
    ]);
    expect(table("orders").columns.map((c) => c.name)).toEqual(["id", "customer_id", "status", "total"]);
    expect(table("orders").columns.find((c) => c.name === "total")?.type).toBe("numeric(10,2)");
    expect(table("order items").columns.filter((c) => c.pk).map((c) => c.name)).toEqual(["order_id", "line_no"]);
    expect(table("shipments").columns.find((c) => c.name === "id")).toEqual({
      name: "id",
      type: "bigint",
      nullable: false,
      pk: true,
    });
  });

  it("resolves enum types", () => {
    expect(table("orders").columns.find((c) => c.name === "status")).toEqual({
      name: "status",
      type: "order_status",
      nullable: false,
      pk: false,
      enumValues: ["pending", "paid", "it's shipped"],
    });
  });

  it("reads indexes, with partial and expression ones marked", () => {
    expect(table("customers").indexes).toEqual([
      { name: "customers_email_key", columns: ["email"], unique: true },
      { name: "customers_nick_lower", columns: ["(expression)"], unique: true, partial: true },
    ]);
    expect(table("orders").indexes).toEqual([
      { name: "orders_customer_idx", columns: ["customer_id", "status"], unique: false },
    ]);
    expect(table("shipments").indexes).toEqual([
      { name: "shipments_tracking_key", columns: ["tracking"], unique: true, partial: true },
      { name: "shipments_order_key", columns: ["order_id"], unique: true },
    ]);
  });

  it("reads foreign keys, composite ones included", () => {
    const fks = raw.foreignKeys.map((fk) => `${fk.table}.${fk.column}->${fk.refTable}.${fk.refColumn} [${fk.constraint}]`);
    expect(fks).toEqual([
      "orders.customer_id->customers.id [orders_customer_id_fkey]",
      "order items.order_id->orders.id [order_items_order_id_fkey]",
      "shipments.order_id->order items.order_id [shipments_line_fkey]",
      "shipments.line_no->order items.line_no [shipments_line_fkey]",
    ]);
    const schema = buildSchemaData(raw, {});
    expect(schema.RELATIONS.filter((r) => r.from === "shipments").every((r) => r.unique)).toBe(true);
    expect(schema.RELATIONS.find((r) => r.from === "orders")?.unique).toBeUndefined();
  });
});

describe("parseSqlDdl: mysqldump", () => {
  const raw = parseSqlDdl(fixture("mysqldump.sql"));
  const table = (name: string) => raw.tables.find((t) => t.name === name)!;

  it("reads tables, comments, enums and keys", () => {
    expect(raw.dialect).toBe("mysql");
    expect(raw.tables.map((t) => t.name)).toEqual(["customers", "orders"]);
    const customers = table("customers");
    expect(customers.comment).toBe("People who buy");
    expect(customers.columns).toEqual([
      { name: "id", type: "bigint unsigned", nullable: false, pk: true },
      { name: "email", type: "varchar(255)", nullable: false, pk: false, comment: "Login, unique" },
      { name: "plan", type: "enum('free','pro')", nullable: false, pk: false, enumValues: ["free", "pro"] },
      { name: "note", type: "text", nullable: true, pk: false },
    ]);
    expect(customers.indexes).toEqual([
      { name: "uq_customers_email", columns: ["email"], unique: true },
      { name: "idx_customers_plan", columns: ["plan", "email"], unique: false },
    ]);
  });

  it("reads inline and ALTER TABLE constraints", () => {
    expect(table("orders").columns.map((c) => c.name)).toEqual(["id", "customer_id", "total"]);
    expect(table("orders").indexes?.map((ix) => ix.name)).toEqual(["fk_orders_customer", "uq_orders_total"]);
    expect(raw.foreignKeys.map((fk) => `${fk.table}.${fk.column}->${fk.refTable}.${fk.refColumn} [${fk.constraint}]`)).toEqual([
      "orders.customer_id->customers.id [fk_orders_customer]",
      "orders.id->orders.id [fk_self]",
    ]);
  });
});

describe("parseSqlDdl: hand-written and sqlite DDL", () => {
  it("reads inline constraints and column-less references", () => {
    const raw = parseSqlDdl(`
      CREATE TABLE IF NOT EXISTS authors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        bio
      );
      create table posts (
        id integer primary key,
        author_id integer not null references authors on delete cascade,
        editor_id integer references authors(id),
        title varchar(80) default 'a, b (c)' check (length(title) > 0),
        unique (author_id, title),
        foreign key (editor_id) references authors
      );
    `);
    expect(raw.dialect).toBe("sqlite");
    expect(raw.tables[0].columns).toEqual([
      { name: "id", type: "integer", nullable: false, pk: true },
      { name: "name", type: "text", nullable: false, pk: false },
      { name: "bio", type: "any", nullable: true, pk: false },
    ]);
    expect(raw.tables[0].indexes).toEqual([{ name: "authors_name_key", columns: ["name"], unique: true }]);
    expect(raw.tables[1].columns.map((c) => `${c.name}:${c.type}`)).toEqual([
      "id:integer",
      "author_id:integer",
      "editor_id:integer",
      "title:varchar(80)",
    ]);
    expect(raw.tables[1].indexes).toEqual([{ name: "posts_author_id_title_key", columns: ["author_id", "title"], unique: true }]);
    expect(raw.foreignKeys.map((fk) => `${fk.column}->${fk.refTable}.${fk.refColumn}`)).toEqual([
      "author_id->authors.id",
      "editor_id->authors.id",
      "editor_id->authors.id",
    ]);
  });

  it("returns an empty schema for SQL without tables", () => {
    expect(parseSqlDdl("SELECT 1; -- nothing here").tables).toEqual([]);
  });
});
