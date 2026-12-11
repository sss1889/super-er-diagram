// Right pane when nothing is selected: domain shares and totals.
import React from "react";
import { Icon } from "./icons";
import type { LiveSchema } from "./schema";
import { MONO, domainLabel } from "./theme";

export function AboutPanel({ schema: S, onCollapse }: { schema: LiveSchema; onCollapse: () => void }) {
  const tablesCount = S.TABLES.length, fkCount = S.RELATIONS.length, domainCount = S.DOMAINS.length;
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
        <span onClick={onCollapse} title="Collapse About" className="hb-inset" style={{ width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6, cursor: "pointer", color: "#59636e" }}>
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
