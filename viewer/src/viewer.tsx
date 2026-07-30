// ============================================================
// super-er-diagram viewer — GitHub-repo style UI.
//
// Layout: dark repo header · left tables tree · center ER diagram
//         · right About / detail panel · footer status strip.
//
// The viewer is fully schema-driven: title, hidden FK columns and the
// cluster layout all come from `window.SCHEMA` (see src/core/types.ts).
// Legacy hand-written data.js files (with `jp` labels and no layout
// hints) render unchanged.
// ============================================================
import React from "react";
import type { Domain, Relation, SchemaData, TableDef } from "../../src/core/types";

declare global {
  interface Window {
    SCHEMA?: SchemaData;
  }
}

const SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif";
const MONO =
  "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

const domainLabel = (d: Domain): string => d.label ?? d.jp ?? d.id;
const tableLabel = (t: TableDef): string => t.label ?? t.jp ?? "";

// ---- small inline icons (GitHub Octicons) ----
const svg = (size: number, color: string, d: string, viewBox = "0 0 16 16") => (
  <svg width={size} height={size} viewBox={viewBox} fill={color}>
    <path d={d} />
  </svg>
);
const Icon = {
  table: (c: string) => svg(14, c, "M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v12.5A1.75 1.75 0 0 1 14.25 16H1.75A1.75 1.75 0 0 1 0 14.25Zm1.5 0v2.5h13v-2.5a.25.25 0 0 0-.25-.25H1.75a.25.25 0 0 0-.25.25Zm6 4v2.5h7v-2.5Zm7 4h-7v2.5h6.75a.25.25 0 0 0 .25-.25Zm-8.5 2.5v-2.5h-5v2.25c0 .138.112.25.25.25Zm-5-4h5v-2.5h-5Z"),
  db: (c: string, s?: number) => svg(s || 14, c, "M3.75 2h8.5c.966 0 1.75.784 1.75 1.75v8.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2ZM3.5 6.5v5.75c0 .138.112.25.25.25H6.5v-6Zm0-1.5h3V3.5H3.75a.25.25 0 0 0-.25.25Zm4.5 0h4.5V3.75a.25.25 0 0 0-.25-.25H8Zm4.5 1.5H8v6h4.25a.25.25 0 0 0 .25-.25Z"),
  link: (c: string, s?: number) => svg(s || 14, c, "M7.775 3.275a.75.75 0 0 0 1.06 1.06l1.25-1.25a2 2 0 1 1 2.83 2.83l-2.5 2.5a2 2 0 0 1-2.83 0 .75.75 0 0 0-1.06 1.06 3.5 3.5 0 0 0 4.95 0l2.5-2.5a3.5 3.5 0 0 0-4.95-4.95l-1.25 1.25Zm-4.69 9.64a2 2 0 0 1 0-2.83l2.5-2.5a2 2 0 0 1 2.83 0 .75.75 0 0 0 1.06-1.06 3.5 3.5 0 0 0-4.95 0l-2.5 2.5a3.5 3.5 0 0 0 4.95 4.95l1.25-1.25a.75.75 0 0 0-1.06-1.06l-1.25 1.25a2 2 0 0 1-2.83 0Z"),
  cube: (c: string, s?: number) => svg(s || 14, c, "M8 1.5 14 5v6l-6 3.5L2 11V5Zm0 1.732L3.5 5.866v4.268L8 12.768l4.5-2.634V5.866Z"),
  tables: (c: string) => svg(16, c, "M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v12.5A1.75 1.75 0 0 1 14.25 16H1.75A1.75 1.75 0 0 1 0 14.25Zm6 9.75v3.25h8.25a.25.25 0 0 0 .25-.25V11.5Zm-1.5 0H1.5v3a.25.25 0 0 0 .25.25H4.5Zm10-1.5V6h-4v4Zm-5.5 0V6h-3v4Zm-4.5 0V6h-3v4Zm10-5.5v-3a.25.25 0 0 0-.25-.25H10V4.5Zm-6 0v-3H1.75a.25.25 0 0 0-.25.25v2.75Zm1.5 0h3v-3h-3Z"),
  search: (c: string) => svg(14, c, "M10.68 11.74a6 6 0 0 1-7.922-8.982 6 6 0 0 1 8.982 7.922l3.04 3.04a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215ZM11.5 7a4.499 4.499 0 1 0-8.997 0A4.499 4.499 0 0 0 11.5 7Z"),
  folder: (c: string) => svg(15, c, "M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Z"),
  caret: (c: string) => svg(12, c, "M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z"),
  chevL: (c: string) => svg(16, c, "M9.78 12.78a.75.75 0 0 1-1.06 0L4.47 8.53a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 1 1 1.06 1.06L6.06 8l3.72 3.72a.75.75 0 0 1 0 1.06Z"),
  chevR: (c: string) => svg(16, c, "M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z"),
  close: (c: string) => svg(16, c, "M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"),
  star: (c: string) => svg(12, c, "M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"),
};

interface Chip {
  label: string;
  note: string;
  fg: string;
  bg: string;
  bd: string;
}
const ROLE_META: Record<string, Chip> = {
  hub:    { label: "hub",    note: "central table", fg: "#8250df", bg: "#fbefff", bd: "#d8b9ff" },
  tx:     { label: "tx",     note: "transaction",   fg: "#0969da", bg: "#ddf4ff", bd: "#54aeff66" },
  child:  { label: "child",  note: "child table",   fg: "#59636e", bg: "#f6f8fa", bd: "#d1d9e0" },
  master: { label: "master", note: "master data",   fg: "#1a7f37", bg: "#dafbe1", bd: "#4ac26b66" },
  log:    { label: "log",    note: "log / history", fg: "#9a6700", bg: "#fff8c5", bd: "#d4a72c66" },
  join:   { label: "join",   note: "junction table", fg: "#bc4c00", bg: "#fff1e5", bd: "#fb8f4466" },
};

// Tables whose name contains "settings" show a dedicated "setting" badge,
// overriding the structural role chip (the underlying role is kept for layout).
const SETTING_CHIP: Chip = { label: "setting", note: "settings table", fg: "#1b7f8c", bg: "#d4f1f4", bd: "#7cd4de" };
function roleChip(t: TableDef): Chip {
  if (/settings/.test(t.id)) return SETTING_CHIP;
  return ROLE_META[t.role] || { label: String(t.role), note: "", fg: "#59636e", bg: "#f6f8fa", bd: "#d1d9e0" };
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

interface Neighbours {
  [tableId: string]: { in: Relation[]; out: Relation[] };
}
interface LiveSchema extends SchemaData {
  TABLES_BY_ID: Record<string, TableDef>;
  DOMAIN_BY_ID: Record<string, Domain>;
  NEIGHBOURS: Neighbours;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Layout {
  clusters: Record<string, Rect & { id: string }>;
  tablePos: Record<string, Rect & { domain: string }>;
  canvasW: number;
  canvasH: number;
}

interface State {
  selected: string | null;
  hover: string | null;
  search: string;
  zoom: number;
  leftOpen: boolean;
  rightOpen: boolean;
  panelWidth: number;
  openDomains: Set<string> | null;
  ready: boolean;
}

export class Viewer extends React.Component<Record<string, never>, State> {
  schema: LiveSchema | null = null;
  layoutData: Layout | null = null;
  hidden: Set<string> = new Set();
  scrollEl: HTMLDivElement | null = null;
  private _pi: ReturnType<typeof setInterval> | null = null;
  private _mm: ((ev: MouseEvent) => void) | null = null;
  private _mu: (() => void) | null = null;

  state: State = {
    selected: null,
    hover: null,
    search: "",
    zoom: 1,
    leftOpen: this._readLeft(),
    rightOpen: this._readRight(),
    panelWidth: this._readWidth(),
    openDomains: null,
    ready: false,
  };

  _readLeft() { try { return localStorage.getItem("serd.leftOpen") !== "0"; } catch { return true; } }
  _readRight() { try { return localStorage.getItem("serd.aboutOpen") !== "0"; } catch { return true; } }
  _readWidth() {
    try {
      const v = parseInt(localStorage.getItem("serd.panelW") || "", 10);
      if (Number.isFinite(v) && v >= 360 && v <= 960) return v;
    } catch { /* ignore */ }
    return 480;
  }

  componentDidMount() {
    // data.js loads from a separate <script>; poll briefly until it lands.
    if (window.SCHEMA) { this._initSchema(); return; }
    let n = 0;
    this._pi = setInterval(() => {
      n++;
      if (window.SCHEMA) { clearInterval(this._pi!); this._pi = null; this._initSchema(); }
      else if (n > 150) { clearInterval(this._pi!); this._pi = null; }
    }, 30);
  }

  _initSchema() {
    const S = window.SCHEMA!;
    const NEIGHBOURS: Neighbours = {};
    for (const t of S.TABLES) NEIGHBOURS[t.id] = { in: [], out: [] };
    for (const r of S.RELATIONS) {
      NEIGHBOURS[r.from]?.out.push(r);
      if (NEIGHBOURS[r.to]) NEIGHBOURS[r.to].in.push(r);
    }
    this.schema = {
      ...S,
      TABLES_BY_ID: S.TABLES_BY_ID ?? Object.fromEntries(S.TABLES.map((t) => [t.id, t])),
      DOMAIN_BY_ID: S.DOMAIN_BY_ID ?? Object.fromEntries(S.DOMAINS.map((d) => [d.id, d])),
      NEIGHBOURS,
    };
    this.hidden = new Set(S.HIDDEN_FK_COLS ?? []);
    this.layoutData = this._computeLayout();
    this.setState({ ready: true, openDomains: new Set(S.DOMAINS.map((d) => d.id)) });
  }

  componentWillUnmount() {
    if (this._pi) clearInterval(this._pi);
    if (this._mm) window.removeEventListener("mousemove", this._mm);
    if (this._mu) window.removeEventListener("mouseup", this._mu);
  }

  _computeLayout(): Layout {
    const S = this.schema!;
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

  connector(a: Rect, b: Rect) {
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
    return { d: this._roundedPath(pts, 12), tx, ty };
  }

  _roundedPath(pts: Array<{ x: number; y: number }>, r: number) {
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

  buildDiagram() {
    const S = this.schema;
    if (!S || !this.layoutData) return null;
    const { DOMAIN_BY_ID, TABLES, RELATIONS } = S;
    const { clusters, tablePos, canvasW, canvasH } = this.layoutData;
    const { selected, hover, zoom } = this.state;
    const HIDDEN = this.hidden;
    const focus = selected || hover;
    let focusNeighbours: Set<string> | null = null;
    if (focus) {
      focusNeighbours = new Set([focus]);
      for (const r of RELATIONS) {
        if (HIDDEN.has(r.column)) continue;
        if (r.from === focus) focusNeighbours.add(r.to);
        if (r.to === focus) focusNeighbours.add(r.from);
      }
    }

    const defs = (
      <defs>
        <pattern id="er-dots" width={24} height={24} patternUnits="userSpaceOnUse">
          <circle cx={0} cy={0} r={0.7} fill="#d0d7de" />
        </pattern>
        <marker id="er-arrow-focus" viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#0969da" />
        </marker>
      </defs>
    );

    const clusterEls = Object.values(clusters).map((c) => {
      const d = DOMAIN_BY_ID[c.id];
      const count = TABLES.filter((t) => t.domain === c.id).length;
      return (
        <g key={c.id}>
          <rect x={c.x} y={c.y} width={c.w} height={c.h} rx={8} fill={d.color} fillOpacity={0.05} stroke={d.color} strokeOpacity={0.45} strokeWidth={1} />
          <g transform={`translate(${c.x + 22} ${c.y + 17})`}>
            <text style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, fill: d.color }}>{domainLabel(d)}</text>
            <text x={c.w - 44} y={0} textAnchor="end" style={{ fontFamily: MONO, fontSize: 10, fill: "#59636e", letterSpacing: ".04em" }}>
              {(d.short ?? d.id.slice(0, 3).toUpperCase()) + " · " + count + " tables"}
            </text>
          </g>
        </g>
      );
    });

    const backArrows = (
      <g style={{ pointerEvents: "none" }}>
        {RELATIONS.map((r, i) => {
          if (HIDDEN.has(r.column)) return null;
          const a = tablePos[r.from], b = tablePos[r.to];
          if (!a || !b) return null;
          if (focus && (r.from === focus || r.to === focus)) return null;
          const dim = focus ? 0.05 : 0.28;
          const stroke = DOMAIN_BY_ID[b.domain]?.color ?? "#59636e";
          const { d } = this.connector(a, b);
          return <path key={i} d={d} fill="none" stroke={stroke} strokeWidth={0.9} strokeOpacity={dim} />;
        })}
      </g>
    );

    const focusArrows = focus ? (
      <g style={{ pointerEvents: "none" }}>
        {RELATIONS.filter((r) => (r.from === focus || r.to === focus) && !HIDDEN.has(r.column)).map((r, i) => {
          const a = tablePos[r.from], b = tablePos[r.to];
          if (!a || !b) return null;
          const { d } = this.connector(a, b);
          return <path key={i} d={d} fill="none" stroke="#0969da" strokeWidth={1.8} strokeOpacity={0.95} markerEnd="url(#er-arrow-focus)" />;
        })}
      </g>
    ) : null;

    const nodeEls = TABLES.map((t) => {
      const p = tablePos[t.id];
      if (!p) return null;
      const dim = focusNeighbours ? !focusNeighbours.has(t.id) : false;
      return this._nodeCard(t, p, hover === t.id, selected === t.id, dim);
    });

    return (
      <div className="scroll" ref={(el) => { this.scrollEl = el; }} style={{ width: "100%", height: "100%", overflow: "auto", position: "relative" }}>
        <div style={{ width: canvasW * zoom, height: canvasH * zoom, position: "relative", marginLeft: "auto", marginRight: "auto" }}>
          <svg
            width={canvasW * zoom} height={canvasH * zoom} viewBox={`0 0 ${canvasW} ${canvasH}`}
            style={{ position: "absolute", left: 0, top: 0, background: "#ffffff", cursor: selected ? "pointer" : "default" }}
            onClick={() => this.setState({ selected: null })}
          >
            {defs}
            <rect x={0} y={0} width={canvasW} height={canvasH} fill="url(#er-dots)" />
            {clusterEls}
            {backArrows}
            {focusArrows}
          </svg>
          <div style={{ position: "absolute", left: 0, top: 0, width: canvasW, height: canvasH, transform: `scale(${zoom})`, transformOrigin: "top left", pointerEvents: "none" }}>
            {nodeEls}
          </div>
        </div>
      </div>
    );
  }

  _nodeCard(t: TableDef, p: Rect, isHover: boolean, isSel: boolean, dim: boolean) {
    const rc = roleChip(t);
    const border = isSel || isHover ? "#0969da" : "#d1d9e0";
    const shadow = isHover || isSel ? "0 1px 4px rgba(31,35,40,.16)" : "0 1px 0 rgba(31,35,40,.04)";
    // Insert zero-width spaces after underscores so long ids wrap cleanly at
    // token boundaries (then clamp to 2 lines).
    const idWrapped = t.id.replace(/_/g, "_​");
    const label = tableLabel(t);
    return (
      <div
        key={t.id}
        title={t.id + (label ? " · " + label : "")}
        onMouseEnter={() => this.setState({ hover: t.id })}
        onMouseLeave={() => this.setState({ hover: null })}
        onClick={(e) => { e.stopPropagation(); this.setState({ selected: t.id }); }}
        style={{ position: "absolute", left: p.x, top: p.y, width: p.w, height: p.h, boxSizing: "border-box", pointerEvents: "auto", cursor: "pointer", display: "flex", alignItems: "center", gap: 8, padding: "0 9px", border: `1px solid ${border}`, borderRadius: 6, background: isSel ? "#ddf4ff" : "#ffffff", boxShadow: shadow, opacity: dim ? 0.22 : 1, transition: "opacity 120ms" }}
      >
        <div style={{ minWidth: 0, flex: 1, overflow: "hidden" }}>
          <div style={{ fontFamily: MONO, fontSize: 11.5, fontWeight: t.role === "hub" ? 700 : 600, color: "#1f2328", lineHeight: 1.25, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere", wordBreak: "break-word" }}>
            {idWrapped}
          </div>
          {label && (
            <div style={{ fontSize: 10, color: "#818b98", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>{label}</div>
          )}
        </div>
        <span style={{ alignSelf: "flex-start", marginTop: 1, fontSize: 9, fontWeight: 600, lineHeight: "15px", padding: "0 6px", borderRadius: 999, whiteSpace: "nowrap", flexShrink: 0, color: rc.fg, background: rc.bg, border: `1px solid ${rc.bd}` }}>
          {rc.label}
        </span>
      </div>
    );
  }

  startResize(e: React.MouseEvent) {
    const startX = e.clientX, startW = this.state.panelWidth;
    e.preventDefault();
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
    this._mm = (ev: MouseEvent) => {
      const next = Math.max(360, Math.min(960, startW + (startX - ev.clientX)));
      this.setState({ panelWidth: next });
    };
    this._mu = () => {
      if (this._mm) window.removeEventListener("mousemove", this._mm);
      if (this._mu) window.removeEventListener("mouseup", this._mu);
      this._mm = null;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      try { localStorage.setItem("serd.panelW", String(this.state.panelWidth)); } catch { /* ignore */ }
    };
    window.addEventListener("mousemove", this._mm);
    window.addEventListener("mouseup", this._mu);
  }

  zoomFit() {
    const el = this.scrollEl;
    const svgEl = el?.querySelector("svg");
    if (!el || !svgEl) { this.setState({ zoom: 1 }); return; }
    const vb = (svgEl.getAttribute("viewBox") || "0 0 1 1").split(" ").map(Number);
    const fit = Math.min((el.clientWidth - 14) / vb[2], (el.clientHeight - 14) / vb[3]);
    this.setState({ zoom: Math.max(0.4, Math.min(2.5, fit)) });
  }

  toggleLeft() { const v = !this.state.leftOpen; try { localStorage.setItem("serd.leftOpen", v ? "1" : "0"); } catch { /* ignore */ } this.setState({ leftOpen: v }); }
  toggleRight() { const v = !this.state.rightOpen; try { localStorage.setItem("serd.aboutOpen", v ? "1" : "0"); } catch { /* ignore */ } this.setState({ rightOpen: v }); }
  toggleDomain(id: string) { const s = new Set(this.state.openDomains); if (s.has(id)) s.delete(id); else s.add(id); this.setState({ openDomains: s }); }

  // ============================================================
  // render
  // ============================================================
  render() {
    const S = this.schema;
    const ready = this.state.ready && !!S;

    const tablesCount = ready ? S!.TABLES.length : 0;
    const fkCount = ready ? S!.RELATIONS.length : 0;
    const domainCount = ready ? S!.DOMAINS.length : 0;

    const title = (ready && S!.TITLE) || "super-er-diagram";
    const slash = title.indexOf("/");
    const titleEl = slash > 0 ? (
      <>
        <span style={{ color: "#9198a1" }}>{title.slice(0, slash).trim()}</span>
        <span style={{ color: "#6e7781" }}>/</span>
        <span style={{ fontWeight: 600 }}>{title.slice(slash + 1).trim()}</span>
      </>
    ) : (
      <span style={{ fontWeight: 600 }}>{title}</span>
    );

    const selected = this.state.selected;
    const hasSelection = ready && !!selected && !!S!.TABLES_BY_ID[selected];
    const hasAbout = ready && !hasSelection && this.state.rightOpen;
    const rightCollapsed = !hasSelection && !this.state.rightOpen;
    const rightWpx = hasSelection ? `${this.state.panelWidth}px` : this.state.rightOpen ? "316px" : "36px";

    return (
      <div style={{ height: "100vh", width: "100%", display: "flex", flexDirection: "column", overflow: "hidden", background: "#f6f8fa", color: "#1f2328", fontFamily: SANS, fontSize: 14, WebkitFontSmoothing: "antialiased" }}>
        {/* ───────── HEADER: slim dark bar ───────── */}
        <header style={{ flexShrink: 0, height: 56, background: "#1f2328", display: "flex", alignItems: "center", gap: 12, padding: "0 20px", color: "#ffffff" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 15 }}>{titleEl}</div>
          <div style={{ flex: 1 }} />
          <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 12, color: "#9198a1", fontFamily: MONO }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{Icon.db("#7d8590")}{tablesCount} tables</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{Icon.link("#7d8590")}{fkCount} FKs</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{Icon.cube("#7d8590")}{domainCount} domains</span>
          </div>
        </header>

        {/* ───────── MAIN SPLIT ───────── */}
        <div style={{ flex: 1, minHeight: 0, display: "flex", background: "#ffffff" }}>
          {/* LEFT: tables tree */}
          {this.state.leftOpen ? this._renderSidebar() : (
            <div onClick={() => this.toggleLeft()} title="Open sidebar" className="hb-soft" style={{ width: 36, flexShrink: 0, borderRight: "1px solid #d1d9e0", background: "#ffffff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#59636e" }}>
              {Icon.chevR("currentColor")}
            </div>
          )}

          {/* CENTER: ER diagram */}
          <section style={{ flex: 1, minWidth: 0, position: "relative", overflow: "hidden", background: "#ffffff" }}>
            {ready ? this.buildDiagram() : (
              <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#818b98", fontSize: 13 }}>
                loading schema… (is data.js present?)
              </div>
            )}

            {/* zoom controls */}
            <div style={{ position: "absolute", top: 14, left: 14, zIndex: 5, display: "inline-flex", alignItems: "center", background: "#ffffff", border: "1px solid #d1d9e0", borderRadius: 6, boxShadow: "0 1px 0 rgba(31,35,40,.04)", overflow: "hidden", fontSize: 12 }}>
              <span onClick={() => this.setState((s) => ({ zoom: Math.max(0.4, s.zoom - 0.15) }))} style={{ padding: "5px 10px", cursor: "pointer", borderRight: "1px solid #d1d9e0", color: "#1f2328" }}>−</span>
              <span style={{ fontFamily: MONO, fontSize: 11, color: "#59636e", padding: "0 8px", minWidth: 46, textAlign: "center", borderRight: "1px solid #d1d9e0" }}>{Math.round(this.state.zoom * 100)}%</span>
              <span onClick={() => this.setState((s) => ({ zoom: Math.min(2.5, s.zoom + 0.15) }))} style={{ padding: "5px 10px", cursor: "pointer", borderRight: "1px solid #d1d9e0", color: "#1f2328" }}>+</span>
              <span onClick={() => this.zoomFit()} style={{ padding: "5px 10px", cursor: "pointer", borderRight: "1px solid #d1d9e0", color: "#1f2328" }}>fit</span>
              <span onClick={() => this.setState({ zoom: 1 })} style={{ padding: "5px 10px", cursor: "pointer", color: "#1f2328" }}>1:1</span>
            </div>

            {/* hover chip */}
            {ready && this.state.hover && !selected && (
              <div style={{ position: "absolute", top: 14, right: 14, background: "#1f2328", color: "#fff", fontSize: 12, padding: "6px 12px", borderRadius: 6, boxShadow: "0 3px 6px rgba(140,149,159,0.15)", display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontFamily: MONO, fontSize: 11 }}>{this.state.hover}</span>
                <span style={{ color: "#9198a1" }}>{tableLabel(S!.TABLES_BY_ID[this.state.hover] ?? ({} as TableDef))}</span>
                <span style={{ color: "#6e7781" }}>click for details →</span>
              </div>
            )}
          </section>

          {/* RIGHT: About (default) / Detail (selected) / collapsed */}
          <aside style={{ width: rightWpx, flexShrink: 0, borderLeft: "1px solid #d1d9e0", background: "#ffffff", position: "relative", display: "flex", flexDirection: "column", minHeight: 0 }}>
            {hasAbout && this._renderAbout(tablesCount, fkCount, domainCount)}
            {hasSelection && this._renderDetail(S!.TABLES_BY_ID[selected!])}
            {rightCollapsed && (
              <div onClick={() => this.toggleRight()} title="Open About" className="hb-soft" style={{ width: "100%", height: "100%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#59636e" }}>
                {Icon.chevL("currentColor")}
              </div>
            )}
          </aside>
        </div>

        {/* ───────── FOOTER ───────── */}
        <footer style={{ flexShrink: 0, borderTop: "1px solid #d1d9e0", padding: "8px 16px", display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#59636e", background: "#f6f8fa", fontFamily: MONO }}>
          <span>{tablesCount} tables</span><span style={{ color: "#c8d1da" }}>·</span>
          <span>{fkCount} FKs</span><span style={{ color: "#c8d1da" }}>·</span>
          <span>{domainCount} domains</span>
          <span style={{ flex: 1 }} />
          {ready && S!.GENERATED_AT && <span>generated {S!.GENERATED_AT.slice(0, 10)}</span>}
        </footer>
      </div>
    );
  }

  _renderSidebar() {
    const S = this.schema;
    const ready = this.state.ready && !!S;
    const q = this.state.search.trim().toLowerCase();
    const selected = this.state.selected;
    const groups = !ready ? [] : S!.DOMAINS.map((d) => {
      const all = S!.TABLES.filter((t) => t.domain === d.id);
      const tables = all.filter(
        (t) => !q || t.id.includes(q) || tableLabel(t).toLowerCase().includes(q) || (t.desc ?? "").toLowerCase().includes(q),
      );
      return { d, tables };
    }).filter((g) => !q || g.tables.length > 0);

    return (
      <aside className="scroll" style={{ width: 284, flexShrink: 0, borderRight: "1px solid #d1d9e0", overflow: "auto", background: "#ffffff" }}>
        <div style={{ padding: "12px 12px 10px", borderBottom: "1px solid #d1d9e0", position: "sticky", top: 0, background: "#ffffff", zIndex: 2 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            {Icon.tables("#59636e")}
            <span style={{ fontSize: 14, fontWeight: 600 }}>Tables</span>
            <div style={{ flex: 1 }} />
            <span onClick={() => this.toggleLeft()} title="Collapse sidebar" className="hb-inset" style={{ width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6, cursor: "pointer", color: "#59636e" }}>
              {Icon.chevL("currentColor")}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, background: "#ffffff", border: "1px solid #d1d9e0", borderRadius: 6, padding: "5px 8px" }}>
            {Icon.search("#59636e")}
            <input type="text" placeholder="Go to table…" value={this.state.search} onChange={(e) => this.setState({ search: e.target.value })} style={{ flex: 1, border: "none", outline: "none", background: "transparent", fontSize: 13, color: "#1f2328", fontFamily: "inherit" }} />
          </div>
        </div>

        {groups.map(({ d, tables }) => {
          const open = this.state.openDomains?.has(d.id);
          return (
            <div key={d.id}>
              <div onClick={() => this.toggleDomain(d.id)} className="hb-soft" style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 12px", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#1f2328" }}>
                <span style={{ display: "inline-flex", width: 12, flexShrink: 0, color: "#59636e", transform: open ? "rotate(90deg)" : "rotate(0deg)" }}>{Icon.caret("currentColor")}</span>
                <span style={{ display: "inline-flex", flexShrink: 0, color: d.color }}>{Icon.folder("currentColor")}</span>
                <span style={{ whiteSpace: "nowrap" }}>{domainLabel(d)}</span>
                <div style={{ flex: 1 }} />
                <span style={{ background: "#afb8c133", color: "#59636e", fontSize: 12, fontWeight: 500, lineHeight: "18px", padding: "0 7px", borderRadius: 999 }}>{tables.length}</span>
              </div>
              {open && tables.map((t) => {
                const isSel = selected === t.id;
                return (
                  <div key={t.id} onClick={() => this.setState({ selected: t.id })} onMouseEnter={() => this.setState({ hover: t.id })} onMouseLeave={() => this.setState({ hover: null })}
                    className={"tbl-item" + (isSel ? " is-sel" : "")}
                    style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 12px 5px 31px", fontSize: 13, cursor: "pointer", borderLeft: "2px solid", borderLeftColor: isSel ? "#0969da" : "transparent", background: isSel ? "#ddf4ff" : undefined }}>
                    <span style={{ display: "inline-flex", flexShrink: 0, color: isSel ? "#0969da" : d.color }}>{Icon.table("currentColor")}</span>
                    <span style={{ fontFamily: MONO, fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, color: isSel ? "#0969da" : "#1f2328", fontWeight: isSel ? 600 : 400 }}>{t.id}</span>
                    {t.role === "hub" && (
                      <span title="hub table" style={{ marginLeft: "auto", flexShrink: 0, display: "inline-flex", color: "#9a6700" }}>{Icon.star("currentColor")}</span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
        <div style={{ height: 120 }} />
      </aside>
    );
  }

  _renderAbout(tablesCount: number, fkCount: number, domainCount: number) {
    const S = this.schema!;
    const total = S.TABLES.length || 1;
    const shares = S.DOMAINS.map((d) => {
      const count = S.TABLES.filter((t) => t.domain === d.id).length;
      const pct = (count / total) * 100;
      return { id: d.id, label: domainLabel(d), color: d.color, count, pct, pctLabel: pct.toFixed(1) };
    });

    return (
      <div className="scroll" style={{ overflow: "auto", padding: "18px 18px 40px" }}>
        <div style={{ display: "flex", alignItems: "center", margin: "0 0 8px" }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "#1f2328" }}>About</h3>
          <div style={{ flex: 1 }} />
          <span onClick={() => this.toggleRight()} title="Collapse About" className="hb-inset" style={{ width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6, cursor: "pointer", color: "#59636e" }}>
            {Icon.chevR("currentColor")}
          </span>
        </div>

        <div style={{ borderTop: "1px solid #d1d9e0", paddingTop: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#1f2328", marginBottom: 8 }}>Domains</div>
          <div style={{ display: "flex", height: 8, borderRadius: 6, overflow: "hidden", marginBottom: 12, background: "#eaeef2" }}>
            {shares.map((s) => (
              <span key={s.id} title={s.label} style={{ width: `${s.pct}%`, background: s.color }} />
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {shares.map((s) => (
              <span key={s.id} style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12, color: "#424a53", whiteSpace: "nowrap" }}>
                <span style={{ width: 9, height: 9, borderRadius: "50%", flexShrink: 0, background: s.color }} />
                <span style={{ fontWeight: 500 }}>{s.label}</span>
                <span style={{ color: "#818b98" }}>{s.count} tables</span>
                <span style={{ marginLeft: "auto", color: "#818b98", fontFamily: MONO, fontSize: 11 }}>{s.pctLabel}%</span>
              </span>
            ))}
          </div>
        </div>

        <div style={{ borderTop: "1px solid #d1d9e0", marginTop: 16, paddingTop: 14, display: "flex", flexDirection: "column", gap: 10, fontSize: 13, color: "#424a53" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>{Icon.db("#59636e", 16)}<strong style={{ color: "#1f2328", fontWeight: 600 }}>{tablesCount}</strong> tables</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>{Icon.link("#59636e", 16)}<strong style={{ color: "#1f2328", fontWeight: 600 }}>{fkCount}</strong> foreign keys</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>{Icon.cube("#59636e", 16)}<strong style={{ color: "#1f2328", fontWeight: 600 }}>{domainCount}</strong> domains</span>
        </div>
      </div>
    );
  }

  _renderDetail(t: TableDef) {
    const S = this.schema!;
    const d = S.DOMAIN_BY_ID[t.domain] ?? ({ id: t.domain, color: "#59636e" } as Domain);
    const rb = roleChip(t);
    const outs = S.NEIGHBOURS[t.id]?.out ?? [];
    const ins = S.NEIGHBOURS[t.id]?.in ?? [];
    const hasSample = !!t.sample && t.sample.length > 0;
    const thStyle: React.CSSProperties = { textAlign: "left", padding: "7px 10px", fontFamily: SANS, fontWeight: 600, fontSize: 11, color: "#59636e", background: "#f6f8fa", borderBottom: "1px solid #d1d9e0" };
    const tdBase: React.CSSProperties = { textAlign: "left", padding: "7px 10px", borderBottom: "1px solid #d1d9e0", verticalAlign: "top", wordBreak: "break-word" };
    const h4: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: "#1f2328", margin: "22px 0 8px", paddingBottom: 6, borderBottom: "1px solid #d1d9e0" };
    const refDot = (id: string) => (S.DOMAIN_BY_ID[S.TABLES_BY_ID[id]?.domain ?? ""] ?? {}).color || "#59636e";
    const label = tableLabel(t);

    return (
      <React.Fragment>
        <div onMouseDown={(e) => this.startResize(e)} title="Drag to resize" style={{ position: "absolute", left: -3, top: 0, bottom: 0, width: 6, cursor: "ew-resize", zIndex: 31 }} />
        <span onClick={() => this.setState({ selected: null })} title="Close" className="hb-inset" style={{ position: "absolute", top: 14, right: 16, width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#59636e", cursor: "pointer", borderRadius: 6, zIndex: 32 }}>
          {Icon.close("currentColor")}
        </span>
        <div style={{ padding: "18px 20px 14px", borderBottom: "1px solid #d1d9e0", background: "#f6f8fa" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 500, padding: "1px 8px", borderRadius: 999, border: "1px solid", borderColor: d.color, color: d.color, background: "#ffffff", whiteSpace: "nowrap" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0, background: d.color }} />
              {(d.short ?? d.id.slice(0, 3).toUpperCase()) + " · " + domainLabel(d)}
            </span>
            <span title={rb.note} style={{ display: "inline-flex", alignItems: "center", fontSize: 11, fontWeight: 500, lineHeight: "18px", padding: "0 7px", borderRadius: 999, color: rb.fg, background: rb.bg, border: "1px solid", borderColor: rb.bd }}>{rb.label}</span>
          </div>
          <h3 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 600, letterSpacing: "-0.01em", color: "#1f2328" }}>{label || t.id}</h3>
          <div style={{ fontFamily: MONO, fontSize: 12, color: "#59636e" }}>
            <span style={{ color: "#1f2328" }}>{t.id}</span> · {t.columns.length} cols
          </div>
        </div>

        <div className="scroll" style={{ overflow: "auto", flex: 1, padding: "18px 20px 56px", fontSize: 13, lineHeight: 1.6, minHeight: 0 }}>
          {t.desc && <p style={{ margin: "0 0 4px", fontSize: 14, lineHeight: 1.55, color: "#1f2328" }}>{t.desc}</p>}

          <h4 style={h4}>Columns</h4>
          <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: MONO, fontSize: 12, tableLayout: "fixed", border: "1px solid #d1d9e0", borderRadius: 6, overflow: "hidden" }}>
            <colgroup><col style={{ width: "42%" }} /><col style={{ width: "26%" }} /><col style={{ width: "32%" }} /></colgroup>
            <thead><tr><th style={thStyle}>name</th><th style={thStyle}>type</th><th style={thStyle}>note</th></tr></thead>
            <tbody>
              {t.columns.map((c) => (
                <tr key={c.name}>
                  <td style={{ ...tdBase, color: "#1f2328", fontWeight: c.pk ? 600 : 400 }}>
                    {c.name}
                    {c.pk && <span style={{ display: "inline-block", fontFamily: SANS, fontWeight: 500, fontSize: 9.5, lineHeight: "14px", padding: "0 5px", borderRadius: 999, marginLeft: 6, color: "#9a6700", background: "#fff8c5", border: "1px solid #d4a72c66" }}>PK</span>}
                    {c.fk && <span style={{ display: "inline-block", fontFamily: SANS, fontWeight: 500, fontSize: 9.5, lineHeight: "14px", padding: "0 5px", borderRadius: 999, marginLeft: 6, color: "#0969da", background: "#ddf4ff", border: "1px solid #54aeff66" }}>FK</span>}
                  </td>
                  <td style={{ ...tdBase, color: "#59636e" }}>{c.type}</td>
                  <td style={{ ...tdBase, color: "#818b98" }}>
                    {c.fk ? (
                      <span onClick={() => this.setState({ selected: c.fk! })} style={{ cursor: "pointer", color: "#0969da" }}>→ {c.fk}</span>
                    ) : (
                      c.note || ""
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {hasSample && (
            <React.Fragment>
              <h4 style={h4}>Sample rows</h4>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: MONO, fontSize: 11, background: "#ffffff", border: "1px solid #d1d9e0", borderRadius: 6, overflow: "hidden" }}>
                  <thead><tr>{Object.keys(t.sample![0]).map((k) => <th key={k} style={{ padding: "5px 8px", borderBottom: "1px solid #d1d9e0", borderRight: "1px solid #d1d9e0", textAlign: "left", whiteSpace: "nowrap", background: "#f6f8fa", fontWeight: 600, color: "#59636e" }}>{k}</th>)}</tr></thead>
                  <tbody>
                    {t.sample!.map((row, i) => (
                      <tr key={i}>{Object.values(row).map((v, j) => <td key={j} style={{ padding: "5px 8px", borderBottom: "1px solid #d1d9e0", borderRight: "1px solid #d1d9e0", textAlign: "left", whiteSpace: "nowrap", color: "#424a53" }}>{String(v)}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </React.Fragment>
          )}

          <h4 style={h4}>References ({outs.length}) → other tables</h4>
          {outs.length > 0 ? (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, fontFamily: MONO, fontSize: 12, border: "1px solid #d1d9e0", borderRadius: 6, overflow: "hidden" }}>
              {outs.map((r, i) => (
                <li key={i} onClick={() => this.setState({ selected: r.to })} style={{ padding: "8px 10px", borderBottom: i === outs.length - 1 ? "none" : "1px solid #d1d9e0", display: "flex", justifyContent: "space-between", gap: 12, cursor: "pointer", wordBreak: "break-all" }}>
                  <span><span style={{ color: refDot(r.to) }}>●</span> {r.to}</span>
                  <span style={{ color: "#818b98", fontSize: 11, flexShrink: 0, whiteSpace: "nowrap" }}>via {r.column}</span>
                </li>
              ))}
            </ul>
          ) : <div style={{ color: "#59636e", fontFamily: MONO, fontSize: 11 }}>(none)</div>}

          <h4 style={h4}>Referenced by ({ins.length}) — incoming FKs</h4>
          {ins.length > 0 ? (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, fontFamily: MONO, fontSize: 12, border: "1px solid #d1d9e0", borderRadius: 6, overflow: "hidden" }}>
              {ins.map((r, i) => (
                <li key={i} onClick={() => this.setState({ selected: r.from })} style={{ padding: "8px 10px", borderBottom: i === ins.length - 1 ? "none" : "1px solid #d1d9e0", display: "flex", justifyContent: "space-between", gap: 12, cursor: "pointer", wordBreak: "break-all" }}>
                  <span><span style={{ color: refDot(r.from) }}>●</span> {r.from}</span>
                  <span style={{ color: "#818b98", fontSize: 11, flexShrink: 0, whiteSpace: "nowrap" }}>via {r.column}</span>
                </li>
              ))}
            </ul>
          ) : <div style={{ color: "#59636e", fontFamily: MONO, fontSize: 11 }}>(none)</div>}
          <div style={{ height: 60 }} />
        </div>
      </React.Fragment>
    );
  }
}
