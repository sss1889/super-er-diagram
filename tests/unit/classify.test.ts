import { describe, expect, it } from "vitest";
import { guessHiddenFkColumns, guessRole } from "../../src/core/classify.js";

describe("guessRole", () => {
  const base = { incoming: 0, outgoing: 0, columnCount: 5 };

  it("classifies log-suffixed names as log regardless of FKs", () => {
    for (const name of ["usage_logs", "audit_log", "price_histories", "login_history", "tool_events", "access_audits"]) {
      expect(guessRole(name, { ...base, incoming: 9, outgoing: 9 })).toBe("log");
    }
  });

  it("classifies a small two-FK leaf table as join", () => {
    expect(guessRole("memberships", { incoming: 0, outgoing: 2, columnCount: 4 })).toBe("join");
    // too wide to be a pure junction table
    expect(guessRole("memberships", { incoming: 0, outgoing: 2, columnCount: 12 })).not.toBe("join");
  });

  it("classifies by FK shape: hub, master, child, tx", () => {
    expect(guessRole("organizations", { incoming: 3, outgoing: 0, columnCount: 6 })).toBe("hub");
    expect(guessRole("plans", { incoming: 0, outgoing: 0, columnCount: 6 })).toBe("master");
    expect(guessRole("api_keys", { incoming: 0, outgoing: 1, columnCount: 6 })).toBe("child");
    expect(guessRole("orders", { incoming: 1, outgoing: 2, columnCount: 8 })).toBe("tx");
  });
});

describe("guessHiddenFkColumns", () => {
  const fk = (column: string, refTable: string) => ({ column, refTable });

  it("suggests a column present on most tables pointing at one target", () => {
    const fks = Array.from({ length: 6 }, () => fk("organization_id", "organizations"));
    expect(guessHiddenFkColumns(fks, 8)).toEqual(["organization_id"]);
  });

  it("ignores columns below the threshold or with mixed targets", () => {
    const few = Array.from({ length: 4 }, () => fk("organization_id", "organizations"));
    expect(guessHiddenFkColumns(few, 8)).toEqual([]);

    const mixed = [
      ...Array.from({ length: 5 }, () => fk("owner_id", "users")),
      fk("owner_id", "teams"),
    ];
    expect(guessHiddenFkColumns(mixed, 8)).toEqual([]);
  });
});
