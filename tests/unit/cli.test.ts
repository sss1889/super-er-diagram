import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { evalDataJs } from "./helpers.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const cli = join(root, "dist/cli/index.js");
const exampleDir = join(root, "examples/fictional");

describe("CLI generate (from-json, fictional example)", () => {
  let out: string;

  beforeAll(() => {
    if (!existsSync(cli) || !existsSync(join(root, "dist/viewer/index.html"))) {
      execFileSync("npm", ["run", "build"], { cwd: root, stdio: "ignore" });
    }
    out = mkdtempSync(join(tmpdir(), "serd-out-"));
    execFileSync("node", [cli, "generate", "--from-json", "schema.json", "--out", out], {
      cwd: exampleDir,
      stdio: "ignore",
    });
  }, 120_000);

  it("writes the static site next to the data", () => {
    for (const f of ["index.html", "data.js", "schema.json", "assets"]) {
      expect(existsSync(join(out, f)), f).toBe(true);
    }
  });

  it("bakes the configured schema into data.js", () => {
    const win = evalDataJs(readFileSync(join(out, "data.js"), "utf8"));
    const S = win.SCHEMA;
    expect(S.TITLE).toBe("starup / example-ai");
    expect(S.TABLES).toHaveLength(23);
    expect(S.RELATIONS).toHaveLength(31);
    expect(S.DOMAINS).toHaveLength(5);
    expect(S.HIDDEN_FK_COLS).toEqual(["organization_id"]);
    expect(S.LAYOUT_COLUMNS).toEqual([["iam"], ["document", "chat"], ["agent", "billing"]]);
    expect(S.TABLES_BY_ID.projects.label).toBe("プロジェクト");
  });
});

describe("CLI generate --no-schema-json", () => {
  it("omits the raw snapshot from the output", () => {
    const out = mkdtempSync(join(tmpdir(), "serd-nosj-"));
    execFileSync(
      "node",
      [cli, "generate", "--from-json", "schema.json", "--out", out, "--no-schema-json"],
      { cwd: exampleDir, stdio: "ignore" },
    );
    expect(existsSync(join(out, "data.js"))).toBe(true);
    expect(existsSync(join(out, "schema.json"))).toBe(false);
  });
});

function run(args: string[], cwd = exampleDir): { status: number; stdout: string; stderr: string } {
  const r = spawnSync("node", [cli, ...args], { cwd, encoding: "utf8" });
  return { status: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

describe("CLI check", () => {
  it("passes for the fictional example", () => {
    const r = run(["check", "--from-json", "schema.json", "--strict"]);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("check passed: 23 tables");
  });

  it("exits 1 when a table is missing from the config", () => {
    const dir = mkdtempSync(join(tmpdir(), "serd-check-"));
    const raw = JSON.parse(readFileSync(join(exampleDir, "schema.json"), "utf8"));
    raw.tables.push({ name: "brand_new", columns: [] });
    writeFileSync(join(dir, "schema.json"), JSON.stringify(raw));
    const r = run([
      "check",
      "--from-json",
      join(dir, "schema.json"),
      "--config",
      join(exampleDir, "super-er-diagram.config.yaml"),
    ]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('table "brand_new" is in the database but not in the config');
  });
});

describe("CLI diff", () => {
  it("reports no changes against the same snapshot", () => {
    const r = run(["diff", "--base", "schema.json", "--from-json", "schema.json", "--exit-code"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("no schema changes\n");
  });

  it("prints the changes and honours --exit-code", () => {
    const dir = mkdtempSync(join(tmpdir(), "serd-diff-"));
    const raw = JSON.parse(readFileSync(join(exampleDir, "schema.json"), "utf8"));
    raw.tables.push({ name: "brand_new", columns: [{ name: "id", type: "bigint", nullable: false, pk: true }] });
    writeFileSync(join(dir, "after.json"), JSON.stringify(raw));
    const args = ["diff", "--base", "schema.json", "--from-json", join(dir, "after.json")];
    expect(run(args).status).toBe(0);
    const r = run([...args, "--exit-code", "--format", "markdown"]);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("- `brand_new` (1 column)");
  });
});

describe("CLI file sources", () => {
  const fixtures = join(root, "tests/fixtures");

  it("drafts a config from a Prisma schema and regenerates from the recorded file", () => {
    const dir = mkdtempSync(join(tmpdir(), "serd-prisma-"));
    mkdirSync(join(dir, "prisma"));
    copyFileSync(join(fixtures, "schema.prisma"), join(dir, "prisma/schema.prisma"));
    expect(run(["init", "--from-prisma", "prisma/schema.prisma"], dir).status).toBe(0);
    const config = readFileSync(join(dir, "super-er-diagram.config.yaml"), "utf8");
    expect(config).toContain('schemaFile: "prisma/schema.prisma"');
    expect(config).not.toContain("envVar");

    // no flags and no DATABASE_URL: the config alone says where the schema is
    const r = run(["generate", "--out", "out"], dir);
    expect(r.status).toBe(0);
    const S = evalDataJs(readFileSync(join(dir, "out/data.js"), "utf8")).SCHEMA;
    expect(S.TABLES.map((t: { id: string }) => t.id)).toContain("_CategoryToPost");
    expect(S.RELATIONS).toHaveLength(6);
  });

  it("reads a SQL dump", () => {
    const out = mkdtempSync(join(tmpdir(), "serd-sql-"));
    const r = run(["generate", "--from-sql", join(fixtures, "pg_dump.sql"), "--out", out], out);
    expect(r.status).toBe(0);
    const S = evalDataJs(readFileSync(join(out, "data.js"), "utf8")).SCHEMA;
    expect(S.TABLES).toHaveLength(4);
    expect(S.RELATIONS).toHaveLength(4);
  });

  it("reports a missing schema file", () => {
    const r = run(["generate", "--from-sql", "nope.sql"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("schema file not found");
  });
});
