import type { Domain, SchemaData, TableDef } from "../../src/core/types";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Layout {
  clusters: Record<string, Rect & { id: string }>;
  tablePos: Record<string, Rect & { domain: string }>;
  canvasW: number;
  canvasH: number;
}

// Fallback cluster layout when the schema carries no LAYOUT_COLUMNS: chunk
// domains (in declaration order) into up to 4 columns of roughly equal size.
function autoColumns(domains: Domain[]): string[][] {
  const ids = domains.map((d) => d.id);
  const numCols = Math.min(4, Math.max(1, Math.ceil(ids.length / 2)));
  const per = Math.ceil(ids.length / numCols);
  const cols: string[][] = [];
  for (let i = 0; i < ids.length; i += per) cols.push(ids.slice(i, i + per));
  return cols;
}

export function computeLayout(S: SchemaData): Layout {
    const DOMAINS = S.DOMAINS, TABLES = S.TABLES;
  const BOX_W = 184, BOX_H = 50, BOX_GAP_X = 30, BOX_GAP_Y = 22;
  const CLUSTER_PAD_X = 22, CLUSTER_PAD_Y = 38, CLUSTER_GAP_X = 90, CLUSTER_GAP_Y = 56;
  const CANVAS_PAD_TOP = 72, CANVAS_PAD_LEFT = 48, CANVAS_PAD_RIGHT = 48, CANVAS_PAD_BOTTOM = 120;

  // Schema-provided layout wins; unknown ids are dropped and unlisted
  // domains are appended to the last column so nothing silently disappears.
  const COLUMNS = (() => {
    const layout = S.LAYOUT_COLUMNS?.length ? S.LAYOUT_COLUMNS : autoColumns(DOMAINS);
    const known = new Set(DOMAINS.map((d) => d.id));
    const used = new Set<string>();
    const cols = layout.map((col) =>
      col.filter((id) => {
        if (known.has(id) && !used.has(id)) { used.add(id); return true; }
        return false;
      }),
    );
    const leftovers = DOMAINS.map((d) => d.id).filter((id) => !used.has(id));
    if (leftovers.length) (cols[cols.length - 1] || cols[0]).push(...leftovers);
    return cols.filter((c) => c.length);
  })();

  const clusters: Layout["clusters"] = {};
  const tablePos: Layout["tablePos"] = {};

  // Role-priority ordering within a cluster: hub → master → tx → child →
  // join → setting → log. "setting" is a name-based category matching the
  // badge, so it overrides the structural role. Ties break alphabetically.
  const ROLE_PRIO: Record<string, number> = { hub: 0, master: 1, tx: 2, child: 3, join: 4, setting: 5, log: 6 };
  const tableCategory = (t: TableDef) => (/settings/.test(t.id) ? "setting" : String(t.role));
  const orderTables = (domainTables: TableDef[]) =>
    [...domainTables].sort((a, b) => {
      const pa = ROLE_PRIO[tableCategory(a)] ?? 9;
      const pb = ROLE_PRIO[tableCategory(b)] ?? 9;
      if (pa !== pb) return pa - pb;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const meta: Record<string, { ts: TableDef[]; rows: number; w: number; h: number }> = {};
  for (const d of DOMAINS) {
    const ts = orderTables(TABLES.filter((t) => t.domain === d.id));
    const rows = Math.ceil(ts.length / 2);
    const w = CLUSTER_PAD_X * 2 + 2 * BOX_W + BOX_GAP_X;
    const h = CLUSTER_PAD_Y + rows * BOX_H + (rows - 1) * BOX_GAP_Y + 14;
    meta[d.id] = { ts, rows, w, h };
  }

  let xCursor = CANVAS_PAD_LEFT, maxColY = 0;
  const colXs: Array<{ x: number; w: number }> = [];
  for (const colDomains of COLUMNS) {
    const colW = Math.max(...colDomains.map((id) => meta[id].w));
    colXs.push({ x: xCursor, w: colW });
    xCursor += colW + CLUSTER_GAP_X;
  }
  const canvasW = xCursor - CLUSTER_GAP_X + CANVAS_PAD_RIGHT;

  for (let ci = 0; ci < COLUMNS.length; ci++) {
    const { x: cx, w: cw } = colXs[ci];
    let yCursor = CANVAS_PAD_TOP;
    for (const did of COLUMNS[ci]) {
      const m = meta[did];
      clusters[did] = { id: did, x: cx, y: yCursor, w: cw, h: m.h };
      m.ts.forEach((t, i) => {
        const tcol = i % 2, trow = Math.floor(i / 2);
        tablePos[t.id] = {
          x: cx + CLUSTER_PAD_X + tcol * (BOX_W + BOX_GAP_X),
          y: yCursor + CLUSTER_PAD_Y + trow * (BOX_H + BOX_GAP_Y),
          w: BOX_W, h: BOX_H, domain: did,
        };
      });
      yCursor += m.h + CLUSTER_GAP_Y;
    }
    if (yCursor > maxColY) maxColY = yCursor;
  }
  const canvasH = maxColY - CLUSTER_GAP_Y + CANVAS_PAD_BOTTOM;
  return { clusters, tablePos, canvasW, canvasH };
}

export function connector(a: Rect, b: Rect) {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = bc.x - ac.x, dy = bc.y - ac.y;
  let pts: Array<{ x: number; y: number }>, tx: number, ty: number;
  if (Math.abs(dx) > Math.abs(dy) * 0.8) {
    let sx: number, sy: number;
    if (dx > 0) { sx = a.x + a.w; sy = ac.y; tx = b.x; ty = bc.y; }
    else { sx = a.x; sy = ac.y; tx = b.x + b.w; ty = bc.y; }
    const mx = (sx + tx) / 2;
    pts = [{ x: sx, y: sy }, { x: mx, y: sy }, { x: mx, y: ty }, { x: tx, y: ty }];
  } else {
    let sx: number, sy: number;
    if (dy > 0) { sx = ac.x; sy = a.y + a.h; tx = bc.x; ty = b.y; }
    else { sx = ac.x; sy = a.y; tx = bc.x; ty = b.y + b.h; }
    const my = (sy + ty) / 2;
    pts = [{ x: sx, y: sy }, { x: sx, y: my }, { x: tx, y: my }, { x: tx, y: ty }];
  }
  return { d: roundedPath(pts, 12), tx, ty };
}

function roundedPath(pts: Array<{ x: number; y: number }>, r: number) {
  if (pts.length < 3) return "M " + pts.map((p) => p.x + " " + p.y).join(" L ");
  let d = "M " + pts[0].x + " " + pts[0].y;
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    const v1x = p1.x - p0.x, v1y = p1.y - p0.y; const l1 = Math.hypot(v1x, v1y) || 1;
    const v2x = p2.x - p1.x, v2y = p2.y - p1.y; const l2 = Math.hypot(v2x, v2y) || 1;
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const ax = p1.x - (v1x / l1) * rr, ay = p1.y - (v1y / l1) * rr;
    const bx = p1.x + (v2x / l2) * rr, by = p1.y + (v2y / l2) * rr;
    d += " L " + ax + " " + ay + " Q " + p1.x + " " + p1.y + " " + bx + " " + by;
  }
  const last = pts[pts.length - 1];
  d += " L " + last.x + " " + last.y;
  return d;
}
