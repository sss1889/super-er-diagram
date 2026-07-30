import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Minimal .env parser: KEY=VALUE lines, #-comments, optional single/double quotes. */
export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      // strip trailing inline comment on unquoted values
      value = value.replace(/\s+#.*$/, "").trim();
    }
    out[m[1]] = value;
  }
  return out;
}

/**
 * Load `.env` from cwd into process.env. Variables already present in the
 * environment always win — the file only fills gaps.
 */
export function loadDotEnv(cwd = process.cwd()): void {
  const path = resolve(cwd, ".env");
  if (!existsSync(path)) return;
  const vars = parseDotEnv(readFileSync(path, "utf8"));
  for (const [key, value] of Object.entries(vars)) {
    if (!(key in process.env)) process.env[key] = value;
  }
}
