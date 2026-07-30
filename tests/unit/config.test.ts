import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findConfig, loadConfig } from "../../src/core/config.js";

const dir = mkdtempSync(join(tmpdir(), "serd-config-"));
function write(name: string, text: string): string {
  const p = join(dir, name);
  writeFileSync(p, text);
  return p;
}

describe("loadConfig", () => {
  it("parses YAML", () => {
    const p = write(
      "a.yaml",
      ["title: \"acme / shop\"", "hiddenFkColumns: [tenant_id]", "domains:", "  iam: { name: IAM }"].join("\n"),
    );
    const cfg = loadConfig(p);
    expect(cfg.title).toBe("acme / shop");
    expect(cfg.hiddenFkColumns).toEqual(["tenant_id"]);
    expect(cfg.domains?.iam.name).toBe("IAM");
  });

  it("parses JSON", () => {
    const p = write("a.json", JSON.stringify({ title: "t", tables: { users: { role: "hub" } } }));
    expect(loadConfig(p).tables?.users.role).toBe("hub");
  });

  it("returns {} for an empty file", () => {
    expect(loadConfig(write("empty.yaml", ""))).toEqual({});
  });

  it("rejects a non-mapping root", () => {
    expect(() => loadConfig(write("list.yaml", "- a\n- b\n"))).toThrow(/must be a mapping/);
  });

  it("rejects columns referencing unknown domains", () => {
    const p = write("cols.yaml", ["domains:", "  iam: { name: IAM }", "columns:", "  - [iam, ghost]"].join("\n"));
    expect(() => loadConfig(p)).toThrow(/unknown domain "ghost"/);
  });

  it("rejects tables referencing unknown domains when domains are declared", () => {
    const p = write(
      "tbl.yaml",
      ["domains:", "  iam: { name: IAM }", "tables:", "  users: { domain: ghost }"].join("\n"),
    );
    expect(() => loadConfig(p)).toThrow(/table "users" references unknown domain "ghost"/);
  });
});

describe("findConfig", () => {
  it("finds the default basename in a directory", () => {
    const d = mkdtempSync(join(tmpdir(), "serd-find-"));
    expect(findConfig(d)).toBeNull();
    writeFileSync(join(d, "super-er-diagram.config.yaml"), "title: x\n");
    expect(findConfig(d)).toBe(join(d, "super-er-diagram.config.yaml"));
  });
});
