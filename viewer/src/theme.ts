import type { Domain, TableDef } from "../../src/core/types";

export const SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif";
export const MONO =
  "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

/** Dash pattern for relations guessed from column names (no constraint in the database). */
export const GUESSED_DASH = "5 4";

export const domainLabel = (d: Domain): string => d.label ?? d.jp ?? d.id;
export const tableLabel = (t: TableDef): string => t.label ?? t.jp ?? "";
export const domainShort = (d: Domain): string => d.short ?? d.id.slice(0, 3).toUpperCase();

export interface Chip {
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
export function roleChip(t: TableDef): Chip {
  if (/settings/.test(t.id)) return SETTING_CHIP;
  return ROLE_META[t.role] || { label: String(t.role), note: "", fg: "#59636e", bg: "#f6f8fa", bd: "#d1d9e0" };
}
