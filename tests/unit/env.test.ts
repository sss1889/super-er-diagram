import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadDotEnv, parseDotEnv } from "../../src/cli/env.js";

describe("parseDotEnv", () => {
  it("parses plain, quoted and exported assignments", () => {
    const vars = parseDotEnv(
      [
        "# comment",
        "DATABASE_URL=postgres://u:p@localhost:5432/db",
        'QUOTED="hello world"',
        "SINGLE='keep # this'",
        "export EXPORTED=1",
        "INLINE=value # trailing comment",
        "not a var line",
        "",
      ].join("\n"),
    );
    expect(vars).toEqual({
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      QUOTED: "hello world",
      SINGLE: "keep # this",
      EXPORTED: "1",
      INLINE: "value",
    });
  });
});

describe("loadDotEnv", () => {
  it("fills gaps but never overrides existing environment", () => {
    const dir = mkdtempSync(join(tmpdir(), "serd-env-"));
    writeFileSync(join(dir, ".env"), "SERD_TEST_NEW=from_file\nSERD_TEST_SET=from_file\n");
    process.env.SERD_TEST_SET = "from_env";
    delete process.env.SERD_TEST_NEW;
    try {
      loadDotEnv(dir);
      expect(process.env.SERD_TEST_NEW).toBe("from_file");
      expect(process.env.SERD_TEST_SET).toBe("from_env");
    } finally {
      delete process.env.SERD_TEST_NEW;
      delete process.env.SERD_TEST_SET;
    }
  });

  it("is a no-op without a .env file", () => {
    const dir = mkdtempSync(join(tmpdir(), "serd-noenv-"));
    expect(() => loadDotEnv(dir)).not.toThrow();
  });
});
