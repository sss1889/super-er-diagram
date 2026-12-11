import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { renderDraftConfig } from "../../src/cli/draft.js";
import { rawSchema, tbl } from "./helpers.js";

describe("renderDraftConfig", () => {
  const raw = rawSchema({
    tables: [
      tbl("organizations"),
      tbl("users", ["id", "organization_id"]),
      tbl("projects", ["id", "organization_id"]),
      tbl("documents", ["id", "organization_id"]),
      tbl("sessions", ["id", "organization_id"]),
      tbl("messages", ["id", "organization_id"]),
      tbl("alembic_version", ["version_num"]),
    ],
    foreignKeys: ["users", "projects", "documents", "sessions", "messages"].map((t) => ({
      table: t,
      column: "organization_id",
      refTable: "organizations",
      refColumn: "id",
    })),
  });

  it("produces valid YAML listing every non-excluded table", () => {
    const text = renderDraftConfig(raw, 'acme "prod" db');
    const cfg = YAML.parse(text);
    expect(cfg.title).toBe('acme "prod" db');
    expect(Object.keys(cfg.tables)).toEqual([
      "organizations", "users", "projects", "documents", "sessions", "messages",
    ]);
    for (const tc of Object.values<any>(cfg.tables)) {
      expect(tc.domain).toBe("uncategorized");
      expect(typeof tc.role).toBe("string");
      expect(tc.description).toBe("");
    }
    expect(cfg.domains.uncategorized.neutral).toBe(true);
  });

  it("suggests tenant-like FK columns as hiddenFkColumns", () => {
    const cfg = YAML.parse(renderDraftConfig(raw, "t"));
    expect(cfg.hiddenFkColumns).toEqual(["organization_id"]);
  });

  it("suggests nothing when FKs are sparse", () => {
    const sparse = rawSchema({
      tables: [tbl("a"), tbl("b", ["id", "a_id"])],
      foreignKeys: [{ table: "b", column: "a_id", refTable: "a", refColumn: "id" }],
    });
    const cfg = YAML.parse(renderDraftConfig(sparse, "t"));
    expect(cfg.hiddenFkColumns).toEqual([]);
  });

  it("switches relation guessing on when the database declares almost no foreign keys", () => {
    const bare = rawSchema({
      tables: [tbl("users"), tbl("posts", ["id", "user_id"]), tbl("comments", ["id", "post_id", "user_id"])],
    });
    const cfg = YAML.parse(renderDraftConfig(bare, "t"));
    expect(cfg.inferForeignKeys).toBe(true);
    expect(cfg.tables.users.role).toBe("master");
    expect(YAML.parse(renderDraftConfig(raw, "t")).inferForeignKeys).toBeUndefined();
  });

  it("lists every schema and quotes qualified table names", () => {
    const multi = rawSchema({ schemas: ["public", "billing"], tables: [tbl("users"), tbl("billing.invoices")] });
    const cfg = YAML.parse(renderDraftConfig(multi, "t"));
    expect(cfg.connection.schema).toEqual(["public", "billing"]);
    expect(Object.keys(cfg.tables)).toEqual(["users", "billing.invoices"]);
  });
});
