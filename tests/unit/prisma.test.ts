import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildSchemaData } from "../../src/core/build.js";
import { parsePrismaSchema } from "../../src/introspect/prisma.js";

const source = readFileSync(fileURLToPath(new URL("../fixtures/schema.prisma", import.meta.url)), "utf8");

describe("parsePrismaSchema", () => {
  const raw = parsePrismaSchema(source, "blog");
  const table = (name: string) => raw.tables.find((t) => t.name === name)!;

  it("names tables and columns as the database does", () => {
    expect(raw.dialect).toBe("postgres");
    expect(raw.database).toBe("blog");
    expect(raw.tables.map((t) => t.name)).toEqual(["users", "profiles", "posts", "Category", "Comment", "_CategoryToPost"]);
    expect(table("users").columns.map((c) => c.name)).toEqual(["id", "email", "name", "role", "created_at"]);
  });

  it("reads types, nullability, keys, docs and enums", () => {
    const users = table("users");
    expect(users.comment).toBe("People who can sign in.");
    expect(users.columns).toEqual([
      { name: "id", type: "Int", nullable: false, pk: true },
      { name: "email", type: "VarChar(255)", nullable: false, pk: false, comment: "Login address" },
      { name: "name", type: "String", nullable: true, pk: false, comment: "Shown next to posts" },
      { name: "role", type: "user_role", nullable: false, pk: false, enumValues: ["admin", "author", "READER"] },
      { name: "created_at", type: "Timestamptz(6)", nullable: false, pk: false },
    ]);
    expect(table("posts").columns.find((c) => c.name === "embedding")).toEqual({
      name: "embedding",
      type: "vector(1536)",
      nullable: true,
      pk: false,
    });
    expect(table("Comment").columns.filter((c) => c.pk).map((c) => c.name)).toEqual(["postId", "authorId"]);
    expect(table("profiles").columns.find((c) => c.name === "bio")?.type).toBe("String");
  });

  it("reads unique constraints and indexes", () => {
    expect(table("users").indexes).toEqual([{ name: "users_email_key", columns: ["email"], unique: true }]);
    expect(table("profiles").indexes).toEqual([{ name: "profiles_user_key", columns: ["user_id"], unique: true }]);
    expect(table("posts").indexes).toEqual([
      { name: "posts_author_id_title_idx", columns: ["author_id", "title"], unique: false },
    ]);
    expect(table("Comment").indexes).toEqual([{ name: "comment_body_once", columns: ["postId", "body"], unique: true }]);
  });

  it("turns relations into foreign keys on mapped names", () => {
    const fks = raw.foreignKeys.map((fk) => `${fk.table}.${fk.column}->${fk.refTable}.${fk.refColumn} [${fk.constraint}]`);
    expect(fks).toEqual([
      "profiles.user_id->users.id [profiles_user_id_fkey]",
      "posts.author_id->users.id [posts_author_id_fkey]",
      "Comment.postId->posts.id [Comment_postId_fkey]",
      "Comment.authorId->users.id [comment_author]",
      "_CategoryToPost.A->Category.id [_CategoryToPost_A_fkey]",
      "_CategoryToPost.B->posts.id [_CategoryToPost_B_fkey]",
    ]);
  });

  it("feeds the builder: one-to-one and the implicit join table", () => {
    const schema = buildSchemaData(raw, {});
    expect(schema.RELATIONS.find((r) => r.from === "profiles")?.unique).toBe(true);
    expect(schema.RELATIONS.find((r) => r.from === "posts")?.unique).toBeUndefined();
    expect(schema.TABLES.find((t) => t.id === "_CategoryToPost")?.role).toBe("join");
  });

  it("maps the datasource provider to a dialect", () => {
    expect(parsePrismaSchema('datasource db {\n  provider = "mysql"\n}\n').dialect).toBe("mysql");
    expect(parsePrismaSchema('datasource db {\n  provider = "sqlite"\n}\n').dialect).toBe("sqlite");
    expect(parsePrismaSchema("model A {\n  id Int @id\n}\n").dialect).toBe("postgres");
  });
});
