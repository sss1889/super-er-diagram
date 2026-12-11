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
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { TableDef } from "../../src/core/types";
import { AboutPanel } from "./AboutPanel";
import { DetailPanel } from "./DetailPanel";
import { Diagram } from "./Diagram";
import { downloadPng, downloadSvg } from "./export";
import { Icon } from "./icons";
import { computeLayout } from "./layout";
import { toLiveSchema, type LiveSchema } from "./schema";
import { Sidebar } from "./Sidebar";
import { MONO, SANS, tableLabel } from "./theme";

const PANEL_MIN = 360, PANEL_MAX = 960;
const ZOOM_MIN = 0.2, ZOOM_MAX = 2.5, ZOOM_STEP = 0.15;
const clampZoom = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

function readFlag(key: string): boolean {
  try { return localStorage.getItem(key) !== "0"; } catch { return true; }
}
function readPanelWidth(): number {
  try {
    const v = parseInt(localStorage.getItem("serd.panelW") || "", 10);
    if (Number.isFinite(v) && v >= PANEL_MIN && v <= PANEL_MAX) return v;
  } catch { /* ignore */ }
  return 480;
}
function store(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
}

// The selected table lives in the URL (`#table=orders`) so a view can be shared.
function readHash(): string | null {
  const m = /^#table=(.+)$/.exec(window.location.hash);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

export function Viewer() {
  const [schema, setSchema] = useState<LiveSchema | null>(null);
  const [selected, setSelected] = useState<string | null>(readHash);
  const [hover, setHover] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [zoom, setZoom] = useState(1);
  const [leftOpen, setLeftOpen] = useState(() => readFlag("serd.leftOpen"));
  const [rightOpen, setRightOpen] = useState(() => readFlag("serd.aboutOpen"));
  const [panelWidth, setPanelWidth] = useState(readPanelWidth);
  const [openDomains, setOpenDomains] = useState<Set<string> | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const init = () => {
      const live = toLiveSchema(window.SCHEMA!);
      setSchema(live);
      setOpenDomains(new Set(live.DOMAINS.map((d) => d.id)));
    };
    if (window.SCHEMA) { init(); return; }
    // data.js loads from a separate <script>; poll briefly until it lands.
    let n = 0;
    const timer = setInterval(() => {
      n++;
      if (window.SCHEMA) { clearInterval(timer); init(); }
      else if (n > 150) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
  }, []);

  const layout = useMemo(() => (schema ? computeLayout(schema) : null), [schema]);

  const select = useCallback((id: string | null) => {
    setSelected(id);
    if (readHash() === id) return;
    const { pathname, search: query } = window.location;
    window.history.pushState(null, "", id ? `#table=${encodeURIComponent(id)}` : pathname + query);
  }, []);

  useEffect(() => {
    const sync = () => setSelected(readHash());
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  // Bring the selected table into view: it may be off-screen when arriving
  // from a link or the sidebar, or hidden by the detail panel opening.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !selected || !layout) return;
    const card = [...el.querySelectorAll<HTMLElement>("[data-table]")].find((n) => n.dataset.table === selected);
    if (!card) return;
    const c = card.getBoundingClientRect(), v = el.getBoundingClientRect();
    const pad = 32;
    const dx = c.left < v.left + pad ? c.left - v.left - pad : c.right > v.right - pad ? c.right - v.right + pad : 0;
    const dy = c.top < v.top + pad ? c.top - v.top - pad : c.bottom > v.bottom - pad ? c.bottom - v.bottom + pad : 0;
    if (dx || dy) el.scrollBy({ left: dx, top: dy, behavior: "smooth" });
  }, [selected, layout]);

  const toggleLeft = () => { store("serd.leftOpen", leftOpen ? "0" : "1"); setLeftOpen(!leftOpen); };
  const toggleRight = () => { store("serd.aboutOpen", rightOpen ? "0" : "1"); setRightOpen(!rightOpen); };
  const toggleDomain = (id: string) => {
    const s = new Set(openDomains);
    if (s.has(id)) s.delete(id); else s.add(id);
    setOpenDomains(s);
  };

  // Zooming with the pointer keeps the diagram point under it in place:
  // remember that point here, then fix the scroll offset once the new size
  // has rendered.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const anchorRef = useRef<{ x: number; y: number; clientX: number; clientY: number } | null>(null);

  const zoomAt = useCallback((next: number, clientX: number, clientY: number) => {
    const canvas = scrollRef.current?.firstElementChild;
    const current = zoomRef.current;
    const target = clampZoom(next);
    if (!canvas || target === current) return;
    const r = canvas.getBoundingClientRect();
    anchorRef.current = { x: (clientX - r.left) / current, y: (clientY - r.top) / current, clientX, clientY };
    zoomRef.current = target;
    setZoom(target);
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const canvas = el?.firstElementChild;
    const a = anchorRef.current;
    anchorRef.current = null;
    if (!el || !canvas || !a) return;
    const r = canvas.getBoundingClientRect();
    el.scrollLeft += r.left + a.x * zoom - a.clientX;
    el.scrollTop += r.top + a.y * zoom - a.clientY;
  }, [zoom]);

  // Trackpad pinch arrives as a wheel event with ctrlKey set (as does
  // Ctrl/⌘ + mouse wheel); Safari sends gesture events instead. Both must
  // be cancelled or the browser zooms the whole page.
  const diagramShown = !!schema && !!layout;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return; // plain scrolling pans
      e.preventDefault();
      const delta = Math.max(-30, Math.min(30, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
      zoomAt(zoomRef.current * Math.exp(-delta * 0.008), e.clientX, e.clientY);
    };
    type GestureEvent = Event & { scale: number; clientX: number; clientY: number };
    let gestureBase = 1;
    const onGestureStart = (e: Event) => { e.preventDefault(); gestureBase = zoomRef.current; };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as GestureEvent;
      zoomAt(gestureBase * g.scale, g.clientX, g.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  }, [diagramShown, zoomAt]);

  const zoomFit = () => {
    const el = scrollRef.current;
    if (!el || !layout) { setZoom(1); return; }
    const fit = Math.min((el.clientWidth - 14) / layout.canvasW, (el.clientHeight - 14) / layout.canvasH);
    setZoom(clampZoom(fit));
  };

  const startResize = useCallback((e: React.MouseEvent) => {
    const startX = e.clientX, startW = panelWidth;
    let width = startW;
    e.preventDefault();
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
    const onMove = (ev: MouseEvent) => {
      width = Math.max(PANEL_MIN, Math.min(PANEL_MAX, startW + (startX - ev.clientX)));
      setPanelWidth(width);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      store("serd.panelW", String(width));
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [panelWidth]);

  const S = schema;
  const ready = !!S && !!layout;

  const tablesCount = ready ? S.TABLES.length : 0;
  const fkCount = ready ? S.RELATIONS.length : 0;
  const domainCount = ready ? S.DOMAINS.length : 0;

  const title = (ready && S.TITLE) || "super-er-diagram";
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

  const selectedTable = ready && selected ? S.TABLES_BY_ID[selected] : undefined;
  const hasSelection = !!selectedTable;
  const hasAbout = ready && !hasSelection && rightOpen;
  const rightCollapsed = !hasSelection && !rightOpen;
  const rightWpx = hasSelection ? `${panelWidth}px` : rightOpen ? "316px" : "36px";
  const toolbarPill: React.CSSProperties = { display: "inline-flex", alignItems: "center", background: "#ffffff", border: "1px solid #d1d9e0", borderRadius: 6, boxShadow: "0 1px 0 rgba(31,35,40,.04)", overflow: "hidden", fontSize: 12 };
  const zoomBtn: React.CSSProperties = { padding: "5px 10px", cursor: "pointer", borderRight: "1px solid #d1d9e0", color: "#1f2328" };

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
        {leftOpen ? (
          <Sidebar
            schema={S}
            search={search}
            selected={selected}
            openDomains={openDomains}
            onSearch={setSearch}
            onSelect={select}
            onHover={setHover}
            onToggleDomain={toggleDomain}
            onCollapse={toggleLeft}
          />
        ) : (
          <div onClick={toggleLeft} title="Open sidebar" className="hb-soft" style={{ width: 36, flexShrink: 0, borderRight: "1px solid #d1d9e0", background: "#ffffff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#59636e" }}>
            {Icon.chevR("currentColor")}
          </div>
        )}

        {/* CENTER: ER diagram */}
        <section style={{ flex: 1, minWidth: 0, position: "relative", overflow: "hidden", background: "#ffffff" }}>
          {ready ? (
            <Diagram schema={S} layout={layout} selected={selected} hover={hover} zoom={zoom} onSelect={select} onHover={setHover} scrollRef={scrollRef} />
          ) : (
            <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#818b98", fontSize: 13 }}>
              loading schema… (is data.js present?)
            </div>
          )}

          {/* zoom controls */}
          <div style={{ position: "absolute", top: 14, left: 14, zIndex: 5, display: "flex", gap: 8 }}>
            <div style={toolbarPill}>
              <span onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))} style={zoomBtn}>−</span>
              <span title="Pinch, or hold Ctrl / ⌘ and scroll, to zoom" style={{ fontFamily: MONO, fontSize: 11, color: "#59636e", padding: "0 8px", minWidth: 46, textAlign: "center", borderRight: "1px solid #d1d9e0" }}>{Math.round(zoom * 100)}%</span>
              <span onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))} style={zoomBtn}>+</span>
              <span onClick={zoomFit} style={zoomBtn}>fit</span>
              <span onClick={() => setZoom(1)} style={{ ...zoomBtn, borderRight: "none" }}>1:1</span>
            </div>

            {/* image export */}
            {ready && (
              <div style={toolbarPill}>
                <span style={{ display: "inline-flex", padding: "0 4px 0 9px", color: "#59636e" }}>{Icon.download("currentColor")}</span>
                <span onClick={() => downloadSvg(S, layout)} title="Download the diagram as an SVG image" className="hb-soft" style={zoomBtn}>SVG</span>
                <span onClick={() => { void downloadPng(S, layout).catch((err) => console.error(err)); }} title="Download the diagram as a PNG image" className="hb-soft" style={{ ...zoomBtn, borderRight: "none" }}>PNG</span>
              </div>
            )}
          </div>

          {/* hover chip */}
          {ready && hover && !selected && (
            <div style={{ position: "absolute", top: 14, right: 14, background: "#1f2328", color: "#fff", fontSize: 12, padding: "6px 12px", borderRadius: 6, boxShadow: "0 3px 6px rgba(140,149,159,0.15)", display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontFamily: MONO, fontSize: 11 }}>{hover}</span>
              <span style={{ color: "#9198a1" }}>{tableLabel(S.TABLES_BY_ID[hover] ?? ({} as TableDef))}</span>
              <span style={{ color: "#6e7781" }}>click for details →</span>
            </div>
          )}
        </section>

        {/* RIGHT: About (default) / Detail (selected) / collapsed */}
        <aside style={{ width: rightWpx, flexShrink: 0, borderLeft: "1px solid #d1d9e0", background: "#ffffff", position: "relative", display: "flex", flexDirection: "column", minHeight: 0 }}>
          {hasAbout && <AboutPanel schema={S} onCollapse={toggleRight} />}
          {ready && selectedTable && <DetailPanel schema={S} table={selectedTable} onSelect={select} onStartResize={startResize} />}
          {rightCollapsed && (
            <div onClick={toggleRight} title="Open About" className="hb-soft" style={{ width: "100%", height: "100%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#59636e" }}>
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
        {ready && S.GENERATED_AT && <span>generated {S.GENERATED_AT.slice(0, 10)}</span>}
      </footer>
    </div>
  );
}
