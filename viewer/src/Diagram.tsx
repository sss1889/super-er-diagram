// Center pane: domain clusters, FK arrows and one card per table.
import React, { useRef, useState } from "react";
import type { TableDef } from "../../src/core/types";
import { connector, type Layout, type Rect } from "./layout";
import type { LiveSchema } from "./schema";
import { GUESSED_DASH, MONO, SANS, domainLabel, roleChip, tableLabel } from "./theme";

interface Props {
  schema: LiveSchema;
  layout: Layout;
  selected: string | null;
  hover: string | null;
  zoom: number;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  scrollRef: React.RefObject<HTMLDivElement>;
}

export function Diagram({ schema: S, layout, selected, hover, zoom, onSelect, onHover, scrollRef }: Props) {
  // Dragging the background pans. A drag must not count as the click that
  // clears the selection, so remember whether the pointer actually moved.
  const draggedRef = useRef(false);
  const [panning, setPanning] = useState(false);
  const startPan = (e: React.MouseEvent) => {
    const el = scrollRef.current;
    if (!el || e.button !== 0 || (e.target as Element).closest("[data-table]")) return;
    const startX = e.clientX, startY = e.clientY, left = el.scrollLeft, top = el.scrollTop;
    draggedRef.current = false;
    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX, dy = ev.clientY - startY;
      if (!draggedRef.current && Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!draggedRef.current) { draggedRef.current = true; setPanning(true); }
      el.scrollLeft = left - dx;
      el.scrollTop = top - dy;
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      setPanning(false);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };
  const { DOMAIN_BY_ID, TABLES, RELATIONS } = S;
  const { clusters, tablePos, canvasW, canvasH } = layout;
  const HIDDEN = S.HIDDEN;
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
        const { d } = connector(a, b);
        return <path key={i} d={d} fill="none" stroke={stroke} strokeWidth={0.9} strokeOpacity={dim} strokeDasharray={r.inferred ? GUESSED_DASH : undefined} />;
      })}
    </g>
  );

  const focusArrows = focus ? (
    <g style={{ pointerEvents: "none" }}>
      {RELATIONS.filter((r) => (r.from === focus || r.to === focus) && !HIDDEN.has(r.column)).map((r, i) => {
        const a = tablePos[r.from], b = tablePos[r.to];
        if (!a || !b) return null;
        const { d } = connector(a, b);
        return <path key={i} d={d} fill="none" stroke="#0969da" strokeWidth={1.8} strokeOpacity={0.95} strokeDasharray={r.inferred ? GUESSED_DASH : undefined} markerEnd="url(#er-arrow-focus)" />;
      })}
    </g>
  ) : null;

  const nodeEls = TABLES.map((t) => {
    const p = tablePos[t.id];
    if (!p) return null;
    const dim = focusNeighbours ? !focusNeighbours.has(t.id) : false;
    return nodeCard(t, p, hover === t.id, selected === t.id, dim, onSelect, onHover);
  });

  return (
    <div className="scroll" ref={scrollRef} onMouseDown={startPan} style={{ width: "100%", height: "100%", overflow: "auto", position: "relative", userSelect: panning ? "none" : undefined }}>
      <div style={{ width: canvasW * zoom, height: canvasH * zoom, position: "relative", marginLeft: "auto", marginRight: "auto" }}>
        <svg
          width={canvasW * zoom} height={canvasH * zoom} viewBox={`0 0 ${canvasW} ${canvasH}`}
          style={{ position: "absolute", left: 0, top: 0, background: "#ffffff", cursor: panning ? "grabbing" : "grab" }}
          onClick={() => { if (!draggedRef.current) onSelect(null); }}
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

function nodeCard(
  t: TableDef,
  p: Rect,
  isHover: boolean,
  isSel: boolean,
  dim: boolean,
  onSelect: (id: string | null) => void,
  onHover: (id: string | null) => void,
) {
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
      data-table={t.id}
      title={t.id + (label ? " · " + label : "")}
      onMouseEnter={() => onHover(t.id)}
      onMouseLeave={() => onHover(null)}
      onClick={(e) => { e.stopPropagation(); onSelect(t.id); }}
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
