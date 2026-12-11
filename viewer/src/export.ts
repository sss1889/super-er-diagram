// Standalone SVG of the overview diagram, for pasting into design docs.
// The on-screen diagram draws table cards as HTML, so this re-draws them
// as SVG from the same layout instead of serialising the DOM.
import type { TableDef } from "../../src/core/types";
import { connector, type Layout } from "./layout";
import type { LiveSchema } from "./schema";
import { GUESSED_DASH, MONO, SANS, domainLabel, domainShort, roleChip, tableLabel } from "./theme";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Approximate advance widths; SVG has no text layout to ask.
const MONO_CHAR_W = 6.95; // 11.5px monospace
const CHIP_CHAR_W = 5.1; // 9px sans

/** Break a table id at underscores into at most two lines of `maxChars`. */
export function wrapId(id: string, maxChars: number): string[] {
  if (id.length <= maxChars) return [id];
  const tokens = id.split(/(?<=_)/);
  const lines: string[] = [""];
  for (const tok of tokens) {
    const cur = lines[lines.length - 1];
    if (cur && cur.length + tok.length > maxChars) lines.push(tok);
    else lines[lines.length - 1] = cur + tok;
  }
  const out = lines.slice(0, 2).map((l) => (l.length > maxChars ? l.slice(0, maxChars - 1) + "…" : l));
  if (lines.length > 2) out[1] = out[1].slice(0, maxChars - 1).replace(/…$/, "") + "…";
  return out;
}

function tableCard(t: TableDef, p: { x: number; y: number; w: number; h: number }): string {
  const chip = roleChip(t);
  const chipW = Math.round(chip.label.length * CHIP_CHAR_W + 13);
  const chipX = p.x + p.w - 9 - chipW;
  const label = tableLabel(t);
  const lines = wrapId(t.id, Math.floor((p.w - 9 - 8 - chipW - 9) / MONO_CHAR_W));
  const blockH = lines.length * 14.4 + (label ? 13 : 0);
  let y = p.y + (p.h - blockH) / 2 + 10.5;
  const parts = [
    `<rect x="${p.x + 0.5}" y="${p.y + 0.5}" width="${p.w - 1}" height="${p.h - 1}" rx="6" fill="#ffffff" stroke="#d1d9e0"/>`,
  ];
  for (const line of lines) {
    parts.push(
      `<text x="${p.x + 9}" y="${y.toFixed(1)}" font-family="${MONO}" font-size="11.5" font-weight="${t.role === "hub" ? 700 : 600}" fill="#1f2328">${esc(line)}</text>`,
    );
    y += 14.4;
  }
  if (label) {
    parts.push(
      `<text x="${p.x + 9}" y="${(y - 1).toFixed(1)}" font-family="${SANS}" font-size="10" fill="#818b98">${esc(label)}</text>`,
    );
  }
  const chipY = p.y + (p.h - blockH) / 2 + 1;
  parts.push(
    `<rect x="${chipX}" y="${chipY.toFixed(1)}" width="${chipW}" height="15" rx="7.5" fill="${chip.bg}" stroke="${chip.bd}"/>`,
    `<text x="${chipX + chipW / 2}" y="${(chipY + 10.6).toFixed(1)}" text-anchor="middle" font-family="${SANS}" font-size="9" font-weight="600" fill="${chip.fg}">${esc(chip.label)}</text>`,
  );
  return parts.join("");
}

/** The on-screen canvas keeps room below the diagram for scrolling; an image doesn't need it. */
export function exportSize(layout: Layout): { width: number; height: number } {
  return { width: layout.canvasW, height: layout.canvasH - 72 };
}

export function diagramSvg(S: LiveSchema, layout: Layout): string {
  const { clusters, tablePos } = layout;
  const { width: canvasW, height: canvasH } = exportSize(layout);
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">`,
    `<rect width="${canvasW}" height="${canvasH}" fill="#ffffff"/>`,
  ];
  if (S.TITLE) {
    out.push(
      `<text x="48" y="40" font-family="${SANS}" font-size="16" font-weight="600" fill="#1f2328">${esc(S.TITLE)}</text>`,
    );
  }

  for (const c of Object.values(clusters)) {
    const d = S.DOMAIN_BY_ID[c.id];
    const count = S.TABLES.filter((t) => t.domain === c.id).length;
    out.push(
      `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="8" fill="${d.color}" fill-opacity="0.05" stroke="${d.color}" stroke-opacity="0.45"/>`,
      `<text x="${c.x + 22}" y="${c.y + 17}" font-family="${SANS}" font-size="14" font-weight="600" fill="${d.color}">${esc(domainLabel(d))}</text>`,
      `<text x="${c.x + c.w - 22}" y="${c.y + 17}" text-anchor="end" font-family="${MONO}" font-size="10" fill="#59636e">${esc(domainShort(d) + " · " + count + " tables")}</text>`,
    );
  }

  for (const r of S.RELATIONS) {
    if (S.HIDDEN.has(r.column)) continue;
    const a = tablePos[r.from], b = tablePos[r.to];
    if (!a || !b) continue;
    const stroke = S.DOMAIN_BY_ID[b.domain]?.color ?? "#59636e";
    const dash = r.inferred ? ` stroke-dasharray="${GUESSED_DASH}"` : "";
    out.push(`<path d="${connector(a, b).d}" fill="none" stroke="${stroke}" stroke-width="0.9" stroke-opacity="0.45"${dash}/>`);
  }

  for (const t of S.TABLES) {
    const p = tablePos[t.id];
    if (p) out.push(tableCard(t, p));
  }
  out.push("</svg>");
  return out.join("\n");
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportFilename(title: string | undefined, ext: string): string {
  const slug = (title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug || "er-diagram"}.${ext}`;
}

export function downloadSvg(S: LiveSchema, layout: Layout) {
  saveBlob(new Blob([diagramSvg(S, layout)], { type: "image/svg+xml" }), exportFilename(S.TITLE, "svg"));
}

export function downloadPng(S: LiveSchema, layout: Layout, scale = 2): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([diagramSvg(S, layout)], { type: "image/svg+xml" }));
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      const { width, height } = exportSize(layout);
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) { reject(new Error("canvas unavailable")); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) { reject(new Error("could not encode the image")); return; }
        saveBlob(blob, exportFilename(S.TITLE, "png"));
        resolve();
      }, "image/png");
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("could not render the diagram")); };
    img.src = url;
  });
}
