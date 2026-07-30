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
  CREATE SCHEMA serd_it;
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
});
