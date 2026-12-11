import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { buildSchemaData } from "../../src/core/build.js";
import type { RawSchema } from "../../src/core/types.js";
import { introspectSqlite, loadSqlite, sqlitePathFromUrl } from "../../src/introspect/sqlite.js";
import { evalDataJs } from "./helpers.js";

describe("sqlitePathFromUrl", () => {
  it("understands the common SQLite URL spellings", () => {
    expect(sqlitePathFromUrl("sqlite:app.db")).toBe(resolve("app.db"));
    expect(sqlitePathFromUrl("sqlite:///data/app.db")).toBe(resolve("data/app.db"));
    expect(sqlitePathFromUrl("sqlite:////var/data/app.db")).toBe("/var/data/app.db");
    expect(sqlitePathFromUrl("file:./dev.db?mode=ro")).toBe(resolve("dev.db"));
    expect(sqlitePathFromUrl("./db.sqlite3")).toBe(resolve("db.sqlite3"));
  });
  it("leaves other URLs alone", () => {
    expect(sqlitePathFromUrl("postgres://u:p@localhost/app.db")).toBeNull();
    expect(sqlitePathFromUrl("mysql://localhost/shop")).toBeNull();
    expect(sqlitePathFromUrl("notes.txt")).toBeNull();
  });
});

// node:sqlite ships with Node.js 22.5+; older runtimes get a clear error instead.
const sqlite = loadSqlite();

describe.skipIf(sqlite)("sqlite introspection without node:sqlite", () => {
  it("explains the Node.js requirement", async () => {
    const root = fileURLToPath(new URL("../..", import.meta.url));
    await expect(introspectSqlite(join(root, "package.json"))).rejects.toThrow(/Node\.js 22\.5 or newer/);
  });
});

describe.skipIf(!sqlite)("sqlite introspection", () => {
  let file: string;
  let raw: RawSchema;

  beforeAll(async () => {
    file = join(mkdtempSync(join(tmpdir(), "serd-sqlite-")), "shop.sqlite3");
    const db = new sqlite!.DatabaseSync(file);
    db.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, nickname TEXT);
      CREATE TABLE profiles (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE REFERENCES users);
      CREATE TABLE stock (warehouse_id INTEGER, sku_id INTEGER, qty INT NOT NULL, PRIMARY KEY (warehouse_id, sku_id));
      CREATE TABLE reservations (
        id INTEGER PRIMARY KEY,
        user_id INTEGER REFERENCES users (id),
        warehouse_id INTEGER,
        sku_id INTEGER,
        note,
        FOREIGN KEY (warehouse_id, sku_id) REFERENCES stock
      );
      CREATE INDEX reservations_user ON reservations (user_id);
      CREATE UNIQUE INDEX users_nick ON users (lower(nickname));
      CREATE TABLE schema_migrations (version TEXT PRIMARY KEY);
    `);
    db.close();
    raw = await introspectSqlite(file);
  });

  it("lists tables with columns, types, nullability and primary keys", () => {
    expect(raw.dialect).toBe("sqlite");
    expect(raw.database).toBe("shop");
    expect(raw.tables.map((t) => t.name)).toEqual(["profiles", "reservations", "schema_migrations", "stock", "users"]);
    const users = raw.tables.find((t) => t.name === "users")!;
    expect(users.columns).toEqual([
      { name: "id", type: "integer", nullable: false, pk: true },
      { name: "email", type: "text", nullable: false, pk: false },
      { name: "nickname", type: "text", nullable: true, pk: false },
    ]);
    const stock = raw.tables.find((t) => t.name === "stock")!;
    expect(stock.columns.filter((c) => c.pk).map((c) => c.name)).toEqual(["warehouse_id", "sku_id"]);
    const reservations = raw.tables.find((t) => t.name === "reservations")!;
    expect(reservations.columns.find((c) => c.name === "note")?.type).toBe("any");
  });

  it("resolves foreign keys, including ones that name no parent column", () => {
    const fks = raw.foreignKeys.map((fk) => `${fk.table}.${fk.column}->${fk.refTable}.${fk.refColumn}`).sort();
    expect(fks).toEqual([
      "profiles.user_id->users.id",
      "reservations.sku_id->stock.sku_id",
      "reservations.user_id->users.id",
      "reservations.warehouse_id->stock.warehouse_id",
    ]);
    const composite = raw.foreignKeys.filter((fk) => fk.refTable === "stock").map((fk) => fk.constraint);
    expect(new Set(composite).size).toBe(1);
  });

  it("reads indexes and feeds one-to-one detection", () => {
    const users = raw.tables.find((t) => t.name === "users")!;
    expect(users.indexes?.find((ix) => ix.name === "users_nick")).toEqual({
      name: "users_nick",
      columns: ["(expression)"],
      unique: true,
      partial: true,
    });
    const schema = buildSchemaData(raw, {});
    expect(schema.TABLES.map((t) => t.id)).not.toContain("schema_migrations");
    expect(schema.RELATIONS.find((r) => r.from === "profiles")?.unique).toBe(true);
    expect(schema.RELATIONS.find((r) => r.from === "reservations" && r.column === "user_id")?.unique).toBeUndefined();
    expect(schema.TABLES.find((t) => t.id === "users")!.columns.find((c) => c.name === "email")?.unique).toBe(true);
  });

  it("drives init and generate from a sqlite: URL", () => {
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const cli = join(root, "dist/cli/index.js");
    const cwd = mkdtempSync(join(tmpdir(), "serd-sqlite-cli-"));
    execFileSync("node", [cli, "init", "--url", `sqlite:${file}`], { cwd, stdio: "ignore" });
    const config = readFileSync(join(cwd, "super-er-diagram.config.yaml"), "utf8");
    expect(config).toContain("dialect: sqlite");
    expect(config).not.toContain("schema: public");
    execFileSync("node", [cli, "generate", "--url", file, "--out", "out"], { cwd, stdio: "ignore" });
    const S = evalDataJs(readFileSync(join(cwd, "out/data.js"), "utf8")).SCHEMA;
    expect(S.TITLE).toBe("shop");
    expect(S.TABLES).toHaveLength(4);
    expect(S.RELATIONS).toHaveLength(4);
  });
});
