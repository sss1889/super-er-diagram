import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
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
