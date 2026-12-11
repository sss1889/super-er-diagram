import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RawSchema } from "../../src/core/types.js";
import { introspectPostgres } from "../../src/introspect/postgres.js";
import { buildSchemaData } from "../../src/core/build.js";

const URL = process.env.SERD_IT_PG_URL;

// Fixture exercising the introspection edge cases: comments, composite
// PK/FK, a partitioned table (child skipped, FK-to-child normalised to the
// parent) and a migration bookkeeping table (excluded by buildSchemaData).
const FIXTURE = `
  DROP SCHEMA IF EXISTS serd_it CASCADE;
  DROP SCHEMA IF EXISTS serd_it_billing CASCADE;
  CREATE SCHEMA serd_it;
  CREATE SCHEMA serd_it_billing;
  SET search_path TO serd_it;

  CREATE TABLE organizations (
    id   bigint PRIMARY KEY,
    name varchar(120) NOT NULL
  );
  COMMENT ON TABLE organizations IS 'Tenant root';
  COMMENT ON COLUMN organizations.name IS 'Display name';

  CREATE TABLE users (
    id              bigint PRIMARY KEY,
    organization_id bigint NOT NULL REFERENCES organizations (id),
    email           text
  );

  CREATE TABLE stock (
    warehouse_id bigint,
    sku_id       bigint,
    qty          integer NOT NULL,
    PRIMARY KEY (warehouse_id, sku_id)
  );

  CREATE TABLE reservations (
    id           bigint PRIMARY KEY,
    warehouse_id bigint,
    sku_id       bigint,
    FOREIGN KEY (warehouse_id, sku_id) REFERENCES stock (warehouse_id, sku_id)
  );

  CREATE TABLE events (
    id          bigint,
    occurred_on date,
    org_id      bigint REFERENCES organizations (id),
    PRIMARY KEY (id, occurred_on)
  ) PARTITION BY RANGE (occurred_on);
  CREATE TABLE events_p2026 PARTITION OF events
    FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');

  CREATE TABLE event_flags (
    event_id    bigint,
    occurred_on date,
    flag        text,
    FOREIGN KEY (event_id, occurred_on) REFERENCES events_p2026 (id, occurred_on)
  );

  CREATE TABLE alembic_version (version_num varchar(32) PRIMARY KEY);

  CREATE TYPE plan_kind AS ENUM ('free', 'pro', 'enterprise');
  CREATE TABLE profiles (
    id      bigint PRIMARY KEY,
    user_id bigint NOT NULL UNIQUE REFERENCES users (id),
    plan    plan_kind NOT NULL,
    handle  text,
    bio     text
  );
  CREATE INDEX profiles_plan_idx ON profiles (plan) INCLUDE (handle);
  CREATE UNIQUE INDEX profiles_handle_lower ON profiles (lower(handle));
  CREATE UNIQUE INDEX profiles_bio_partial ON profiles (bio) WHERE bio IS NOT NULL;

  CREATE TABLE serd_it_billing.invoices (
    id              bigint PRIMARY KEY,
    organization_id bigint NOT NULL REFERENCES organizations (id)
  );
  CREATE TABLE serd_it_billing.users (id bigint PRIMARY KEY);
`;

describe.skipIf(!URL)("postgres introspection (live database)", () => {
  let raw: RawSchema;

  beforeAll(async () => {
    const { default: pg } = await import("pg");
    const client = new pg.Client({ connectionString: URL });
    await client.connect();
    try {
      await client.query(FIXTURE);
    } finally {
      await client.end();
    }
    raw = await introspectPostgres(URL!, "serd_it");
  });

  afterAll(async () => {
    if (!URL) return;
    const { default: pg } = await import("pg");
    const client = new pg.Client({ connectionString: URL });
    await client.connect();
    try {
      await client.query("DROP SCHEMA IF EXISTS serd_it CASCADE");
      await client.query("DROP SCHEMA IF EXISTS serd_it_billing CASCADE");
    } finally {
      await client.end();
    }
  });

  it("lists partition parents but not partition children", () => {
    const names = raw.tables.map((t) => t.name);
    expect(names).toContain("events");
    expect(names).not.toContain("events_p2026");
    expect(names).toContain("alembic_version"); // raw keeps it; build excludes it
  });

  it("reads table and column comments", () => {
    const org = raw.tables.find((t) => t.name === "organizations")!;
    expect(org.comment).toBe("Tenant root");
    expect(org.columns.find((c) => c.name === "name")?.comment).toBe("Display name");
  });

  it("formats types and detects nullability and composite PKs", () => {
    const org = raw.tables.find((t) => t.name === "organizations")!;
    expect(org.columns.find((c) => c.name === "name")?.type).toBe("character varying(120)");
    expect(org.columns.find((c) => c.name === "name")?.nullable).toBe(false);
    const users = raw.tables.find((t) => t.name === "users")!;
    expect(users.columns.find((c) => c.name === "email")?.nullable).toBe(true);
    const stock = raw.tables.find((t) => t.name === "stock")!;
    expect(stock.columns.filter((c) => c.pk).map((c) => c.name).sort()).toEqual([
      "sku_id",
      "warehouse_id",
    ]);
  });

  it("pairs composite FK columns correctly", () => {
    const fks = raw.foreignKeys
      .filter((fk) => fk.table === "reservations")
      .map((fk) => `${fk.column}->${fk.refTable}.${fk.refColumn}`)
      .sort();
    expect(fks).toEqual(["sku_id->stock.sku_id", "warehouse_id->stock.warehouse_id"]);
  });

  it("normalises FK targets from partition children to the parent", () => {
    const fks = raw.foreignKeys.filter((fk) => fk.table === "event_flags");
    expect(fks).toHaveLength(2);
    for (const fk of fks) expect(fk.refTable).toBe("events");
  });

  it("feeds buildSchemaData without config: migration table excluded, FKs kept", () => {
    const schema = buildSchemaData(raw, {});
    const ids = schema.TABLES.map((t) => t.id);
    expect(ids).not.toContain("alembic_version");
    expect(ids).toContain("events");
    expect(
      schema.RELATIONS.some((r) => r.from === "users" && r.to === "organizations"),
    ).toBe(true);
  });

  it("reads indexes: key columns only, uniqueness, partial and expression keys", () => {
    const profiles = raw.tables.find((t) => t.name === "profiles")!;
    const byName = Object.fromEntries((profiles.indexes ?? []).map((ix) => [ix.name, ix]));
    expect(byName.profiles_pkey).toEqual({ name: "profiles_pkey", columns: ["id"], unique: true, primary: true });
    expect(byName.profiles_user_id_key).toEqual({ name: "profiles_user_id_key", columns: ["user_id"], unique: true });
    expect(byName.profiles_plan_idx).toEqual({ name: "profiles_plan_idx", columns: ["plan"], unique: false });
    expect(byName.profiles_handle_lower).toEqual({
      name: "profiles_handle_lower",
      columns: ["(expression)"],
      unique: true,
      partial: true,
    });
    expect(byName.profiles_bio_partial).toMatchObject({ columns: ["bio"], unique: true, partial: true });
  });

  it("reads enum values and names foreign-key constraints", () => {
    const profiles = raw.tables.find((t) => t.name === "profiles")!;
    const plan = profiles.columns.find((c) => c.name === "plan")!;
    expect(plan.type).toBe("plan_kind");
    expect(plan.enumValues).toEqual(["free", "pro", "enterprise"]);
    expect(raw.foreignKeys.find((fk) => fk.table === "profiles")?.constraint).toBe("profiles_user_id_fkey");
    const composite = raw.foreignKeys.filter((fk) => fk.table === "reservations").map((fk) => fk.constraint);
    expect(new Set(composite).size).toBe(1);
  });

  it("marks a unique foreign key as one-to-one", () => {
    const schema = buildSchemaData(raw, {});
    expect(schema.RELATIONS.find((r) => r.from === "profiles")?.unique).toBe(true);
    expect(schema.RELATIONS.find((r) => r.from === "users")?.unique).toBeUndefined();
  });

  it("introspects several schemas, qualifying tables outside the first", async () => {
    const multi = await introspectPostgres(URL!, ["serd_it", "serd_it_billing"]);
    expect(multi.schema).toBe("serd_it");
    expect(multi.schemas).toEqual(["serd_it", "serd_it_billing"]);
    const names = multi.tables.map((t) => t.name);
    expect(names).toContain("users");
    expect(names).toContain("serd_it_billing.users");
    expect(names).toContain("serd_it_billing.invoices");
    expect(names.indexOf("users")).toBeLessThan(names.indexOf("serd_it_billing.invoices"));
    expect(multi.tables.find((t) => t.name === "serd_it_billing.users")!.columns).toHaveLength(1);
    expect(multi.foreignKeys.find((fk) => fk.table === "serd_it_billing.invoices")).toMatchObject({
      column: "organization_id",
      refTable: "organizations",
    });
    expect(raw.schemas).toBeUndefined();
    expect(raw.tables.some((t) => t.name.includes("invoices"))).toBe(false);
  });
});
