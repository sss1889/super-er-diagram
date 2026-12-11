import { describe, expect, it } from "vitest";
import { buildSchemaData, emitDataJs, UNCATEGORIZED_DOMAIN } from "../../src/core/build.js";
import { col, evalDataJs, rawSchema, tbl } from "./helpers.js";

describe("buildSchemaData", () => {
  it("drops migration bookkeeping tables and their FKs", () => {
    const raw = rawSchema({
      tables: [tbl("users"), tbl("alembic_version", ["version_num"]), tbl("schema_migrations")],
      foreignKeys: [
        { table: "alembic_version", column: "version_num", refTable: "users", refColumn: "id" },
      ],
    });
    const schema = buildSchemaData(raw, {});
    expect(schema.TABLES.map((t) => t.id)).toEqual(["users"]);
    expect(schema.RELATIONS).toEqual([]);
  });

  it("applies config domain / role / description / label", () => {
    const raw = rawSchema({ tables: [tbl("users")] });
    const schema = buildSchemaData(raw, {
      domains: { iam: { name: "Identity", short: "IAM", color: "#123456" } },
      tables: { users: { domain: "iam", role: "hub", description: "People.", label: "ユーザー" } },
    });
    const t = schema.TABLES[0];
    expect(t.domain).toBe("iam");
    expect(t.role).toBe("hub");
    expect(t.desc).toBe("People.");
    expect(t.label).toBe("ユーザー");
    expect(schema.DOMAINS[0]).toMatchObject({ id: "iam", label: "Identity", short: "IAM", color: "#123456" });
  });

  it("falls back to heuristics and table comments without config", () => {
    const raw = rawSchema({
      tables: [tbl("users", ["id"], { comment: "from db comment" }), tbl("audit_logs", ["id", "user_id"])],
      foreignKeys: [{ table: "audit_logs", column: "user_id", refTable: "users", refColumn: "id" }],
    });
    const schema = buildSchemaData(raw, {});
    const byId = Object.fromEntries(schema.TABLES.map((t) => [t.id, t]));
    expect(byId.users.desc).toBe("from db comment");
    expect(byId.audit_logs.role).toBe("log");
  });

  it("adds an uncategorized domain only when needed", () => {
    const raw = rawSchema({ tables: [tbl("users")] });
    const bare = buildSchemaData(raw, {});
    expect(bare.DOMAINS.map((d) => d.id)).toEqual([UNCATEGORIZED_DOMAIN]);
    expect(bare.TABLES[0].domain).toBe(UNCATEGORIZED_DOMAIN);

    const categorized = buildSchemaData(raw, {
      domains: { iam: { name: "IAM" } },
      tables: { users: { domain: "iam" } },
    });
    expect(categorized.DOMAINS.map((d) => d.id)).toEqual(["iam"]);
  });

  it("keeps relations between known tables only and skips self-FKs", () => {
    const raw = rawSchema({
      tables: [
        tbl("users"),
        tbl("messages", ["id", "user_id", "parent_id"], {
          columns: [col("id"), col("user_id"), col("parent_id")],
        }),
      ],
      foreignKeys: [
        { table: "messages", column: "user_id", refTable: "users", refColumn: "id" },
        { table: "messages", column: "parent_id", refTable: "messages", refColumn: "id" },
        { table: "messages", column: "ghost_id", refTable: "not_a_table", refColumn: "id" },
      ],
    });
    const schema = buildSchemaData(raw, {});
    expect(schema.RELATIONS).toEqual([{ from: "messages", to: "users", column: "user_id" }]);
    // the self-FK still shows on the column itself
    const messages = schema.TABLES.find((t) => t.id === "messages")!;
    expect(messages.columns.find((c) => c.name === "parent_id")?.fk).toBe("messages");
  });

  it("passes hiddenFkColumns through and emits LAYOUT_COLUMNS only when configured", () => {
    const raw = rawSchema({ tables: [tbl("users")] });
    const plain = buildSchemaData(raw, { hiddenFkColumns: ["organization_id"] });
    expect(plain.HIDDEN_FK_COLS).toEqual(["organization_id"]);
    expect(plain.LAYOUT_COLUMNS).toBeUndefined();

    const laid = buildSchemaData(raw, {
      domains: { iam: { name: "IAM" } },
      tables: { users: { domain: "iam" } },
      columns: [["iam"]],
    });
    expect(laid.LAYOUT_COLUMNS).toEqual([["iam"]]);
  });
});

describe("buildSchemaData: indexes, enums and guessed relations", () => {
  const fk = (table: string, column: string, refTable: string, constraint?: string) => ({
    table,
    column,
    refTable,
    refColumn: "id",
    ...(constraint ? { constraint } : {}),
  });

  it("marks relations whose referencing columns are unique as one-to-one", () => {
    const raw = rawSchema({
      tables: [
        tbl("users"),
        tbl("profiles", ["id", "user_id"], {
          indexes: [
            { name: "profiles_pkey", columns: ["id"], unique: true, primary: true },
            { name: "profiles_user_id_key", columns: ["user_id"], unique: true },
          ],
        }),
        tbl("posts", ["id", "user_id"], {
          indexes: [{ name: "posts_user_id_idx", columns: ["user_id"], unique: false }],
        }),
        tbl("drafts", ["id", "user_id"], {
          indexes: [{ name: "drafts_one_open", columns: ["user_id"], unique: true, partial: true }],
        }),
      ],
      foreignKeys: [fk("profiles", "user_id", "users"), fk("posts", "user_id", "users"), fk("drafts", "user_id", "users")],
    });
    const schema = buildSchemaData(raw, {});
    const rel = Object.fromEntries(schema.RELATIONS.map((r) => [r.from, r]));
    expect(rel.profiles.unique).toBe(true);
    expect(rel.posts.unique).toBeUndefined();
    expect(rel.drafts.unique).toBeUndefined();

    const profiles = schema.TABLES.find((t) => t.id === "profiles")!;
    expect(profiles.columns.find((c) => c.name === "user_id")?.unique).toBe(true);
    expect(profiles.columns.find((c) => c.name === "id")?.unique).toBeUndefined();
    expect(profiles.indexes).toEqual([{ name: "profiles_user_id_key", columns: ["user_id"], unique: true }]);
    expect(schema.TABLES.find((t) => t.id === "users")!.indexes).toBeUndefined();
  });

  it("judges a composite foreign key as a whole", () => {
    const raw = rawSchema({
      tables: [
        { name: "stock", columns: [col("warehouse_id", { pk: true }), col("sku_id", { pk: true })] },
        tbl("counts", ["id", "warehouse_id", "sku_id"], {
          indexes: [{ name: "counts_key", columns: ["warehouse_id", "sku_id"], unique: true }],
        }),
        tbl("moves", ["id", "warehouse_id", "sku_id"], {
          indexes: [{ name: "moves_wh", columns: ["warehouse_id", "sku_id", "id"], unique: true }],
        }),
      ],
      foreignKeys: [
        { table: "counts", column: "warehouse_id", refTable: "stock", refColumn: "warehouse_id", constraint: "c1" },
        { table: "counts", column: "sku_id", refTable: "stock", refColumn: "sku_id", constraint: "c1" },
        { table: "moves", column: "warehouse_id", refTable: "stock", refColumn: "warehouse_id", constraint: "m1" },
        { table: "moves", column: "sku_id", refTable: "stock", refColumn: "sku_id", constraint: "m1" },
      ],
    });
    const schema = buildSchemaData(raw, {});
    expect(schema.RELATIONS.filter((r) => r.from === "counts").every((r) => r.unique)).toBe(true);
    expect(schema.RELATIONS.filter((r) => r.from === "moves").some((r) => r.unique)).toBe(false);
  });

  it("passes enum values through to the columns", () => {
    const raw = rawSchema({
      tables: [{ name: "users", columns: [col("id"), col("plan", { type: "plan_kind", enumValues: ["free", "pro"] })] }],
    });
    const schema = buildSchemaData(raw, {});
    expect(schema.TABLES[0].columns[1]).toEqual({ name: "plan", type: "plan_kind", enum: ["free", "pro"] });
  });

  it("guesses relations from column names only when asked to", () => {
    const raw = rawSchema({
      tables: [tbl("users"), tbl("teams"), tbl("posts", ["id", "user_id", "team_id"])],
      foreignKeys: [fk("posts", "team_id", "teams")],
    });
    expect(buildSchemaData(raw, {}).RELATIONS).toEqual([{ from: "posts", to: "teams", column: "team_id" }]);

    const schema = buildSchemaData(raw, { inferForeignKeys: true });
    expect(schema.RELATIONS).toEqual([
      { from: "posts", to: "teams", column: "team_id" },
      { from: "posts", to: "users", column: "user_id", inferred: true },
    ]);
    const posts = schema.TABLES.find((t) => t.id === "posts")!;
    expect(posts.columns.find((c) => c.name === "user_id")).toMatchObject({ fk: "users", fkInferred: true });
    expect(posts.columns.find((c) => c.name === "team_id")?.fkInferred).toBeUndefined();
    // guessed relations count toward the role heuristics too
    expect(schema.TABLES.find((t) => t.id === "users")!.role).toBe("master");
  });
});

describe("emitDataJs", () => {
  it("emits a script that derives lookup maps onto window.SCHEMA", () => {
    const raw = rawSchema({
      tables: [tbl("users"), tbl("posts", ["id", "user_id"])],
      foreignKeys: [{ table: "posts", column: "user_id", refTable: "users", refColumn: "id" }],
    });
    const schema = buildSchemaData(raw, {});
    const win = evalDataJs(emitDataJs(schema));
    expect(win.SCHEMA.TABLES).toHaveLength(2);
    expect(win.SCHEMA.TABLES_BY_ID.posts.columns.find((c: any) => c.name === "user_id").fk).toBe("users");
    expect(win.SCHEMA.DOMAIN_BY_ID[UNCATEGORIZED_DOMAIN]).toBeTruthy();
  });
});
