import type { RawForeignKey, RawSchema } from "../core/types.js";
import { inferForeignKeys } from "../core/infer.js";
import { DEFAULT_EXCLUDES, UNCATEGORIZED_DOMAIN } from "../core/build.js";
import { guessHiddenFkColumns, guessRole } from "../core/classify.js";

const q = (s: string) => JSON.stringify(s); // JSON strings are valid YAML scalars

/**
 * Render a draft config for a freshly introspected schema. The draft is a
 * complete, working config: every table is listed with a heuristic role and
 * an empty description, waiting for review (see skills/super-er-diagram).
 */
export function renderDraftConfig(raw: RawSchema, title: string, schemaFile?: string): string {
  const tables = raw.tables.filter((t) => !DEFAULT_EXCLUDES.has(t.name));
  const names = new Set(tables.map((t) => t.name));
  const within = (fk: RawForeignKey) => names.has(fk.table) && names.has(fk.refTable);
  const declared = raw.foreignKeys.filter(within);
  const guessed = inferForeignKeys(raw).filter(within);
  // With (almost) no declared constraints the diagram would have no arrows;
  // switch the name-based guess on when it clearly finds more.
  const infer = guessed.length > 0 && declared.length * 4 < guessed.length;
  const fks = infer ? [...declared, ...guessed] : declared;

  const stats = new Map<string, { incoming: number; outgoing: number }>();
  for (const t of tables) stats.set(t.name, { incoming: 0, outgoing: 0 });
  for (const fk of fks) {
    stats.get(fk.table)!.outgoing++;
    if (fk.table !== fk.refTable) stats.get(fk.refTable)!.incoming++;
  }
  const hidden = guessHiddenFkColumns(fks, tables.length);

  const lines: string[] = [
    "# super-er-diagram config — draft generated from the live schema.",
    "#",
    "# Review checklist (a human or an AI assistant should fill this in):",
    "#   1. domains:  define 4–9 business domains and give each table one.",
    "#      Insertion order = display order. `columns:` (optional) pins the",
    "#      cluster grid layout; omit it for an automatic layout.",
    "#   2. tables:   fix the heuristic `role` guesses (hub | tx | child |",
    "#      master | log | join) and write a one-line `description`.",
    "#   3. hiddenFkColumns:  tenant-scope FK columns whose arrows would",
    "#      bury the diagram. Detail-panel links are kept.",
    "#",
    `title: ${q(title)}`,
    "",
    ...(schemaFile
      ? [
          "# The schema is read from this file (relative to this config), not from a database.",
          "connection:",
          `  schemaFile: ${q(schemaFile)}`,
          "",
        ]
      : [
          "# Non-secret connection metadata; the URL itself stays in the",
          "# environment variable below (a .env in cwd is loaded automatically).",
          "connection:",
          `  dialect: ${raw.dialect}`,
          ...(raw.dialect === "postgres"
            ? [`  schema: ${raw.schemas && raw.schemas.length > 1 ? `[${raw.schemas.join(", ")}]` : (raw.schema ?? "public")}`]
            : []),
          "  envVar: DATABASE_URL",
          "",
        ]),
    hidden.length
      ? `hiddenFkColumns: [${hidden.join(", ")}]  # auto-suggested tenant keys — review`
      : "hiddenFkColumns: []",
    "",
    ...(infer
      ? [
          `# Only ${declared.length} foreign-key constraints are declared, so relations are guessed`,
          "# from *_id column names (drawn dashed). Set to false to show declared ones only.",
          "inferForeignKeys: true",
          "",
        ]
      : []),
    "domains:",
    `  ${UNCATEGORIZED_DOMAIN}: { name: "Uncategorized", neutral: true }`,
    "",
    "tables:",
  ];

  for (const t of tables) {
    const s = stats.get(t.name)!;
    const role = guessRole(t.name, { ...s, columnCount: t.columns.length });
    lines.push(`  ${/^[A-Za-z_][A-Za-z0-9_]*$/.test(t.name) ? t.name : q(t.name)}:`);
    lines.push(`    domain: ${UNCATEGORIZED_DOMAIN}`);
    lines.push(`    role: ${role}  # guess (in:${s.incoming} out:${s.outgoing})`);
    lines.push(`    description: ${q(t.comment ?? "")}`);
  }
  lines.push("");
  return lines.join("\n");
}
