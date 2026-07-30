import type { Role } from "./types.js";

/**
 * Heuristic role guess used to draft the config. The draft is meant to be
 * reviewed (typically by an AI assistant + a human), so the rules only need
 * to be a reasonable starting point, not authoritative.
 */
export function guessRole(
  name: string,
  stats: { incoming: number; outgoing: number; columnCount: number },
): Role {
  if (/(_logs?|_histories?|_history|_events?|_audits?)$/.test(name)) return "log";
  if (stats.incoming === 0 && stats.outgoing === 2 && stats.columnCount <= 6) return "join";
  if (stats.incoming >= 3) return "hub";
  if (stats.outgoing === 0) return "master";
  if (stats.incoming === 0) return "child";
  return "tx";
}

/**
 * FK columns that look like tenant scope keys: present on a large share of
 * tables and all pointing at the same target. Suggested as hiddenFkColumns
 * in the draft config.
 */
export function guessHiddenFkColumns(
  foreignKeys: Array<{ column: string; refTable: string }>,
  tableCount: number,
): string[] {
  const byColumn = new Map<string, { count: number; targets: Set<string> }>();
  for (const fk of foreignKeys) {
    const e = byColumn.get(fk.column) ?? { count: 0, targets: new Set<string>() };
    e.count++;
    e.targets.add(fk.refTable);
    byColumn.set(fk.column, e);
  }
  const out: string[] = [];
  for (const [column, e] of byColumn) {
    if (e.targets.size === 1 && e.count >= Math.max(5, tableCount * 0.5)) out.push(column);
  }
  return out.sort();
}
