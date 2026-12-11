// Left pane: searchable tables tree grouped by domain.
import React from "react";
import type { TableDef } from "../../src/core/types";
import { Icon } from "./icons";
import type { LiveSchema } from "./schema";
import { MONO, domainLabel, tableLabel } from "./theme";

/** Names of the columns whose name or note contains `q` (lowercased). */
function matchingColumns(t: TableDef, q: string): string[] {
  return t.columns
    .filter((c) => c.name.toLowerCase().includes(q) || (c.note ?? "").toLowerCase().includes(q))
    .map((c) => c.name);
}

interface Props {
  schema: LiveSchema | null;
  search: string;
  selected: string | null;
  openDomains: Set<string> | null;
  onSearch: (q: string) => void;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onToggleDomain: (id: string) => void;
  onCollapse: () => void;
}

export function Sidebar({ schema: S, search, selected, openDomains, onSearch, onSelect, onHover, onToggleDomain, onCollapse }: Props) {
  const ready = !!S;
  const q = search.trim().toLowerCase();
  const groups = !ready ? [] : S!.DOMAINS.map((d) => {
    const all = S!.TABLES.filter((t) => t.domain === d.id);
    const tables = all
      .map((t) => ({ t, hits: q ? matchingColumns(t, q) : [] }))
      .filter(
        ({ t, hits }) =>
          !q ||
          hits.length > 0 ||
          t.id.toLowerCase().includes(q) ||
          tableLabel(t).toLowerCase().includes(q) ||
          (t.desc ?? "").toLowerCase().includes(q),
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
          <span onClick={onCollapse} title="Collapse sidebar" className="hb-inset" style={{ width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6, cursor: "pointer", color: "#59636e" }}>
            {Icon.chevL("currentColor")}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, background: "#ffffff", border: "1px solid #d1d9e0", borderRadius: 6, padding: "5px 8px" }}>
          {Icon.search("#59636e")}
          <input type="text" placeholder="Search tables and columns…" value={search} onChange={(e) => onSearch(e.target.value)} style={{ flex: 1, border: "none", outline: "none", background: "transparent", fontSize: 13, color: "#1f2328", fontFamily: "inherit" }} />
        </div>
      </div>

      {groups.map(({ d, tables }) => {
        const open = openDomains?.has(d.id);
        return (
          <div key={d.id}>
            <div onClick={() => onToggleDomain(d.id)} className="hb-soft" style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 12px", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#1f2328" }}>
              <span style={{ display: "inline-flex", width: 12, flexShrink: 0, color: "#59636e", transform: open ? "rotate(90deg)" : "rotate(0deg)" }}>{Icon.caret("currentColor")}</span>
              <span style={{ display: "inline-flex", flexShrink: 0, color: d.color }}>{Icon.folder("currentColor")}</span>
              <span style={{ whiteSpace: "nowrap" }}>{domainLabel(d)}</span>
              <div style={{ flex: 1 }} />
              <span style={{ background: "#afb8c133", color: "#59636e", fontSize: 12, fontWeight: 500, lineHeight: "18px", padding: "0 7px", borderRadius: 999 }}>{tables.length}</span>
            </div>
            {open && tables.map(({ t, hits }) => {
              const isSel = selected === t.id;
              return (
                <div key={t.id} onClick={() => onSelect(t.id)} onMouseEnter={() => onHover(t.id)} onMouseLeave={() => onHover(null)}
                  className={"tbl-item" + (isSel ? " is-sel" : "")}
                  style={{ padding: "5px 12px 5px 31px", fontSize: 13, cursor: "pointer", borderLeft: "2px solid", borderLeftColor: isSel ? "#0969da" : "transparent", background: isSel ? "#ddf4ff" : undefined }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ display: "inline-flex", flexShrink: 0, color: isSel ? "#0969da" : d.color }}>{Icon.table("currentColor")}</span>
                    <span style={{ fontFamily: MONO, fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, color: isSel ? "#0969da" : "#1f2328", fontWeight: isSel ? 600 : 400 }}>{t.id}</span>
                    {t.role === "hub" && (
                      <span title="hub table" style={{ marginLeft: "auto", flexShrink: 0, display: "inline-flex", color: "#9a6700" }}>{Icon.star("currentColor")}</span>
                    )}
                  </div>
                  {hits.length > 0 && (
                    <div className="col-hits" title={hits.join(", ")} style={{ fontFamily: MONO, fontSize: 11, color: "#59636e", paddingLeft: 22, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {hits.slice(0, 3).join(", ")}{hits.length > 3 ? ` +${hits.length - 3}` : ""}
                    </div>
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
