import { describe, expect, it } from "vitest";
import { diffRawSchemas, formatDiffMarkdown, formatDiffText, isEmptyDiff } from "../../src/core/diff.js";
import { col, rawSchema, tbl } from "./helpers.js";

const fk = (table: string, column: string, refTable: string) => ({ table, column, refTable, refColumn: "id" });

describe("diffRawSchemas", () => {
  it("reports nothing for identical snapshots", () => {
    const raw = rawSchema({ tables: [tbl("users", ["id", "email"])] });
    const diff = diffRawSchemas(raw, raw);
    expect(isEmptyDiff(diff)).toBe(true);
    expect(formatDiffText(diff)).toBe("no schema changes\n");
  });

  it("finds added, removed and changed tables", () => {
    const before = rawSchema({
      tables: [
        tbl("users", ["id", "email", "fax"]),
        tbl("legacy"),
        { name: "posts", columns: [col("id"), col("user_id"), col("title", { type: "varchar(80)" })] },
      ],
      foreignKeys: [fk("posts", "user_id", "users")],
    });
    const after = rawSchema({
      tables: [
        tbl("users", ["id", "email", "phone"]),
        tbl("teams", ["id", "name"]),
        {
          name: "posts",
          columns: [col("id"), col("user_id"), col("team_id"), col("title", { type: "text", nullable: true })],
        },
      ],
      foreignKeys: [fk("posts", "team_id", "teams")],
    });

    const diff = diffRawSchemas(before, after);
    expect(diff.addedTables).toEqual([{ name: "teams", columnCount: 2 }]);
    expect(diff.removedTables).toEqual(["legacy"]);
    expect(diff.changedTables.map((t) => t.name)).toEqual(["posts", "users"]);

    const posts = diff.changedTables[0];
    expect(posts.addedColumns.map((c) => c.name)).toEqual(["team_id"]);
    expect(posts.changedColumns).toEqual([
      { name: "title", changes: ["varchar(80) → text", "not null → null"] },
    ]);
    expect(posts.addedForeignKeys.map((f) => f.column)).toEqual(["team_id"]);
    expect(posts.removedForeignKeys.map((f) => f.column)).toEqual(["user_id"]);

    const users = diff.changedTables[1];
    expect(users.addedColumns.map((c) => c.name)).toEqual(["phone"]);
    expect(users.removedColumns.map((c) => c.name)).toEqual(["fax"]);
  });

  it("ignores the given tables on both sides", () => {
    const before = rawSchema({ tables: [tbl("users")] });
    const after = rawSchema({ tables: [tbl("users"), tbl("alembic_version")] });
    expect(isEmptyDiff(diffRawSchemas(before, after, new Set(["alembic_version"])))).toBe(true);
  });

  it("renders text and markdown", () => {
    const before = rawSchema({ tables: [tbl("users", ["id"])] });
    const after = rawSchema({ tables: [tbl("users", ["id", "email"]), tbl("teams")] });
    const diff = diffRawSchemas(before, after);
    const text = formatDiffText(diff);
    expect(text).toContain("+ table teams (1 column)");
    expect(text).toContain("~ table users");
    expect(text).toContain("    + column email  bigint");
    expect(text).toContain("1 table added, 0 removed, 1 changed");
    const md = formatDiffMarkdown(diff);
    expect(md).toContain("### Added tables");
    expect(md).toContain("- `teams` (1 column)");
    expect(md).toContain("  - added column `email` (bigint)");
  });
});
