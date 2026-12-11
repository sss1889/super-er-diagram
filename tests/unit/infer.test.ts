import { describe, expect, it } from "vitest";
import { inferForeignKeys } from "../../src/core/infer.js";
import { col, rawSchema, tbl } from "./helpers.js";

const targets = (raw: ReturnType<typeof rawSchema>) =>
  inferForeignKeys(raw).map((fk) => `${fk.table}.${fk.column}->${fk.refTable}.${fk.refColumn}`);

describe("inferForeignKeys", () => {
  it("matches *_id columns to singular and plural table names", () => {
    const raw = rawSchema({
      tables: [
        tbl("users"),
        tbl("categories"),
        tbl("boxes"),
        tbl("setting"),
        tbl("posts", ["id", "user_id", "category_id", "box_id", "setting_id", "external_id"]),
      ],
    });
    expect(targets(raw)).toEqual([
      "posts.user_id->users.id",
      "posts.category_id->categories.id",
      "posts.box_id->boxes.id",
      "posts.setting_id->setting.id",
    ]);
  });

  it("drops leading qualifiers and understands camelCase", () => {
    const raw = rawSchema({
      tables: [tbl("users"), tbl("order_items"), tbl("audits", ["id", "created_by_user_id", "orderItemId", "userID"])],
    });
    expect(targets(raw)).toEqual([
      "audits.created_by_user_id->users.id",
      "audits.orderItemId->order_items.id",
      "audits.userID->users.id",
    ]);
  });

  it("leaves declared foreign keys, composite-key targets and own primary keys alone", () => {
    const raw = rawSchema({
      tables: [
        tbl("users"),
        { name: "stocks", columns: [col("warehouse_id", { pk: true }), col("sku_id", { pk: true })] },
        { name: "profiles", columns: [col("profile_id", { pk: true }), col("user_id"), col("stock_id")] },
        tbl("posts", ["id", "user_id"]),
      ],
      foreignKeys: [{ table: "posts", column: "user_id", refTable: "users", refColumn: "id" }],
    });
    expect(targets(raw)).toEqual(["profiles.user_id->users.id"]);
  });

  it("points at the target's actual primary key column", () => {
    const raw = rawSchema({
      tables: [
        { name: "teams", columns: [col("team_id", { pk: true })] },
        tbl("players", ["id", "team_id"]),
      ],
    });
    expect(targets(raw)).toEqual(["players.team_id->teams.team_id"]);
  });

  it("falls back to the one table whose name ends with the word", () => {
    const raw = rawSchema({
      tables: [
        tbl("chat_sessions"),
        tbl("document_chunks"),
        tbl("message_chunks"),
        tbl("messages", ["id", "session_id", "chunk_id"]),
      ],
    });
    expect(targets(raw)).toEqual(["messages.session_id->chat_sessions.id"]);
  });
});
