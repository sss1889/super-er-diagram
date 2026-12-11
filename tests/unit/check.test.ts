import { describe, expect, it } from "vitest";
import { checkConfig } from "../../src/core/check.js";
import { rawSchema, tbl } from "./helpers.js";

const domains = { iam: { name: "Identity" } };

describe("checkConfig", () => {
  it("passes when every table is classified and described", () => {
    const raw = rawSchema({ tables: [tbl("users"), tbl("alembic_version")] });
    const issues = checkConfig(raw, {
      domains,
      tables: { users: { domain: "iam", role: "hub", description: "People." } },
    });
    expect(issues).toEqual([]);
  });

  it("flags tables missing from the config and tables left uncategorized", () => {
    const raw = rawSchema({ tables: [tbl("users"), tbl("teams")] });
    const issues = checkConfig(raw, {
      domains: { ...domains, uncategorized: {} },
      tables: { users: { domain: "uncategorized", description: "People." } },
    });
    expect(issues).toEqual([
      { level: "error", message: 'table "users" has no domain yet' },
      { level: "error", message: 'table "teams" is in the database but not in the config' },
    ]);
  });

  it("flags config entries for tables that no longer exist", () => {
    const raw = rawSchema({ tables: [tbl("users", ["id"], { comment: "People." })] });
    const issues = checkConfig(raw, {
      domains,
      tables: { users: { domain: "iam" }, ghosts: { domain: "iam" } },
    });
    expect(issues).toEqual([
      { level: "error", message: 'table "ghosts" is in the config but no longer in the database' },
    ]);
  });

  it("warns about soft problems without failing", () => {
    const raw = rawSchema({ tables: [tbl("users")] });
    const issues = checkConfig(raw, {
      domains,
      hiddenFkColumns: ["organization_id"],
      exclude: ["nope"],
      tables: { users: { domain: "iam", role: "boss" } },
    });
    expect(issues.every((i) => i.level === "warning")).toBe(true);
    expect(issues.map((i) => i.message)).toEqual([
      'table "users" has an unknown role "boss" (expected hub | tx | child | master | log | join)',
      'table "users" has no description',
      '`exclude` lists "nope", which is not in the database',
      '`hiddenFkColumns` lists "organization_id", which is not a foreign-key column',
    ]);
  });
});
