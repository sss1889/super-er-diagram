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
