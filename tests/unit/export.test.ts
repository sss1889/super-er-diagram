import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildSchemaData } from "../../src/core/build.js";
import { loadConfig } from "../../src/core/config.js";
import { diagramSvg, exportFilename, wrapId } from "../../viewer/src/export.js";
import { computeLayout } from "../../viewer/src/layout.js";
import { toLiveSchema } from "../../viewer/src/schema.js";

const example = fileURLToPath(new URL("../../examples/fictional/", import.meta.url));

describe("diagram export", () => {
  const raw = JSON.parse(readFileSync(example + "schema.json", "utf8"));
  const schema = toLiveSchema(buildSchemaData(raw, loadConfig(example + "super-er-diagram.config.yaml")));
  const svg = diagramSvg(schema, computeLayout(schema));

  it("draws every table and domain", () => {
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    for (const t of schema.TABLES) expect(svg, t.id).toContain(">" + t.id.split("_")[0]);
    for (const d of schema.DOMAINS) expect(svg).toContain(d.label!);
  });

  it("skips arrows for hidden FK columns", () => {
    const drawn = schema.RELATIONS.filter((r) => !schema.HIDDEN.has(r.column)).length;
    expect(drawn).toBeLessThan(schema.RELATIONS.length);
    expect(svg.match(/<path /g)).toHaveLength(drawn);
  });

  it("escapes markup in names", () => {
    const s = toLiveSchema({
      TITLE: "a <b> & c",
      DOMAINS: [{ id: "d", label: "D & E", color: "#123456" }],
      TABLES: [{ id: "t", domain: "d", role: "hub", columns: [] }],
      RELATIONS: [],
    });
    const out = diagramSvg(s, computeLayout(s));
    expect(out).toContain("a &lt;b&gt; &amp; c");
    expect(out).toContain("D &amp; E");
  });
});

describe("wrapId", () => {
  it("keeps short ids on one line", () => {
    expect(wrapId("users", 16)).toEqual(["users"]);
  });
  it("breaks after underscores", () => {
    expect(wrapId("message_citations", 12)).toEqual(["message_", "citations"]);
  });
  it("truncates past two lines", () => {
    const lines = wrapId("very_long_table_name_with_many_parts", 10);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith("…")).toBe(true);
    expect(lines.every((l) => l.length <= 10)).toBe(true);
  });
});

describe("exportFilename", () => {
  it("slugs the title", () => {
    expect(exportFilename("acme / shop-api", "svg")).toBe("acme-shop-api.svg");
    expect(exportFilename(undefined, "png")).toBe("er-diagram.png");
    expect(exportFilename("日本語", "png")).toBe("er-diagram.png");
  });
});
