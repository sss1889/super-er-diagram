// Right pane for the selected table: columns, sample rows and FK links.
import React, { useEffect, useState } from "react";
import type { Domain, Relation, TableDef } from "../../src/core/types";
import { Icon } from "./icons";
import type { LiveSchema } from "./schema";
import { MONO, SANS, domainLabel, roleChip, tableLabel } from "./theme";

const GUESSED_NOTE = "Guessed from the column name — the database declares no foreign key here";

/** e.g. "via user_id · 1:1 · guessed" */
function relationNote(r: Relation): string {
  return ["via " + r.column, r.unique ? "1:1" : "", r.inferred ? "guessed" : ""].filter(Boolean).join(" · ");
}

interface Props {
  schema: LiveSchema;
  table: TableDef;
  onSelect: (id: string | null) => void;
  onStartResize: (e: React.MouseEvent) => void;
}

export function DetailPanel({ schema: S, table: t, onSelect, onStartResize }: Props) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [t.id]);
  const copyLink = () => {
    void navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };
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
  const badge: React.CSSProperties = { display: "inline-block", fontFamily: SANS, fontWeight: 500, fontSize: 9.5, lineHeight: "14px", padding: "0 5px", borderRadius: 999, marginLeft: 6 };

  return (
    <React.Fragment>
      <div onMouseDown={onStartResize} title="Drag to resize" style={{ position: "absolute", left: -3, top: 0, bottom: 0, width: 6, cursor: "ew-resize", zIndex: 31 }} />
      <span onClick={copyLink} title={copied ? "Link copied" : "Copy a link to this table"} className="hb-inset" style={{ position: "absolute", top: 14, right: 50, width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", color: copied ? "#1a7f37" : "#59636e", cursor: "pointer", borderRadius: 6, zIndex: 32 }}>
      {copied ? Icon.check("currentColor") : Icon.link("currentColor")}
    </span>
    <span onClick={() => onSelect(null)} title="Close" className="hb-inset" style={{ position: "absolute", top: 14, right: 16, width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#59636e", cursor: "pointer", borderRadius: 6, zIndex: 32 }}>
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
                  {c.pk && <span style={{ ...badge, color: "#9a6700", background: "#fff8c5", border: "1px solid #d4a72c66" }}>PK</span>}
                  {c.fk && <span title={c.fkInferred ? GUESSED_NOTE : undefined} style={{ ...badge, color: "#0969da", background: c.fkInferred ? "#ffffff" : "#ddf4ff", border: c.fkInferred ? "1px dashed #54aeff" : "1px solid #54aeff66" }}>FK</span>}
                  {c.unique && <span title="Unique: no two rows share a value" style={{ ...badge, color: "#1a7f37", background: "#dafbe1", border: "1px solid #4ac26b66" }}>UQ</span>}
                </td>
                <td style={{ ...tdBase, color: "#59636e" }}>{c.type}</td>
                <td style={{ ...tdBase, color: "#818b98" }}>
                  {c.fk ? (
                    <span onClick={() => onSelect(c.fk!)} title={c.fkInferred ? GUESSED_NOTE : undefined} style={{ cursor: "pointer", color: "#0969da" }}>→ {c.fk}{c.fkInferred ? " (guessed)" : ""}</span>
                  ) : (
                    c.note || ""
                  )}
                  {c.enum && c.enum.length > 0 && (
                    <div className="enum-values" style={{ marginTop: c.fk || c.note ? 4 : 0, color: "#59636e" }}>{c.enum.join(" | ")}</div>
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

        {t.indexes && t.indexes.length > 0 && (
          <React.Fragment>
            <h4 style={h4}>Indexes ({t.indexes.length})</h4>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, fontFamily: MONO, fontSize: 12, border: "1px solid #d1d9e0", borderRadius: 6, overflow: "hidden" }}>
              {t.indexes.map((ix, i) => (
                <li key={ix.name} style={{ padding: "8px 10px", borderBottom: i === t.indexes!.length - 1 ? "none" : "1px solid #d1d9e0", display: "flex", justifyContent: "space-between", gap: 12, wordBreak: "break-all" }}>
                  <span>
                    {ix.columns.join(", ")}
                    {ix.unique && <span style={{ ...badge, color: "#1a7f37", background: "#dafbe1", border: "1px solid #4ac26b66" }}>unique</span>}
                  </span>
                  <span style={{ color: "#818b98", fontSize: 11, textAlign: "right" }}>{ix.name}</span>
                </li>
              ))}
            </ul>
          </React.Fragment>
        )}

        <h4 style={h4}>References ({outs.length}) → other tables</h4>
        {outs.length > 0 ? (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, fontFamily: MONO, fontSize: 12, border: "1px solid #d1d9e0", borderRadius: 6, overflow: "hidden" }}>
            {outs.map((r, i) => (
              <li key={i} onClick={() => onSelect(r.to)} style={{ padding: "8px 10px", borderBottom: i === outs.length - 1 ? "none" : "1px solid #d1d9e0", display: "flex", justifyContent: "space-between", gap: 12, cursor: "pointer", wordBreak: "break-all" }}>
                <span><span style={{ color: refDot(r.to) }}>●</span> {r.to}</span>
                <span style={{ color: "#818b98", fontSize: 11, flexShrink: 0, whiteSpace: "nowrap" }}>{relationNote(r)}</span>
              </li>
            ))}
          </ul>
        ) : <div style={{ color: "#59636e", fontFamily: MONO, fontSize: 11 }}>(none)</div>}

        <h4 style={h4}>Referenced by ({ins.length}) — incoming FKs</h4>
        {ins.length > 0 ? (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, fontFamily: MONO, fontSize: 12, border: "1px solid #d1d9e0", borderRadius: 6, overflow: "hidden" }}>
            {ins.map((r, i) => (
              <li key={i} onClick={() => onSelect(r.from)} style={{ padding: "8px 10px", borderBottom: i === ins.length - 1 ? "none" : "1px solid #d1d9e0", display: "flex", justifyContent: "space-between", gap: 12, cursor: "pointer", wordBreak: "break-all" }}>
                <span><span style={{ color: refDot(r.from) }}>●</span> {r.from}</span>
                <span style={{ color: "#818b98", fontSize: 11, flexShrink: 0, whiteSpace: "nowrap" }}>{relationNote(r)}</span>
              </li>
            ))}
          </ul>
        ) : <div style={{ color: "#59636e", fontFamily: MONO, fontSize: 11 }}>(none)</div>}
        <div style={{ height: 60 }} />
      </div>
    </React.Fragment>
  );
}
