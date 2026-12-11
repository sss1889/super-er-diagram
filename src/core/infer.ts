import type { RawForeignKey, RawSchema } from "./types.js";

function pluralForms(word: string): string[] {
  const forms = [word, word + "s", word + "es"];
  if (/[^aeiou]y$/.test(word)) forms.push(word.slice(0, -1) + "ies");
  return forms;
}

/**
 * Guess foreign keys from column names for databases that do not declare
 * them (common with Rails-style apps): `user_id` → `users.id`. Qualifiers in
 * front are tried away one by one, so `created_by_user_id` also finds
 * `users`. Failing that, a table whose name ends with the word is taken when
 * there is exactly one (`session_id` → `chat_sessions`). Only tables with a
 * single-column primary key are targets, and columns that already carry a
 * real foreign key are left alone.
 */
export function inferForeignKeys(raw: RawSchema): RawForeignKey[] {
  const pkByTable = new Map<string, string>();
  for (const t of raw.tables) {
    const pk = t.columns.filter((c) => c.pk);
    if (pk.length === 1) pkByTable.set(t.name.toLowerCase(), pk[0].name);
  }
  const nameByLower = new Map(raw.tables.map((t) => [t.name.toLowerCase(), t.name]));
  const declared = new Set(raw.foreignKeys.map((fk) => `${fk.table}\0${fk.column}`));

  const out: RawForeignKey[] = [];
  for (const t of raw.tables) {
    for (const c of t.columns) {
      if (declared.has(`${t.name}\0${c.name}`)) continue;
      const m = /^(.+?)_?(?:id|ID|Id)$/.exec(c.name);
      if (!m) continue;
      const tokens = m[1]
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .toLowerCase()
        .split("_")
        .filter(Boolean);
      let target: string | undefined;
      for (let i = 0; i < tokens.length && !target; i++) {
        target = pluralForms(tokens.slice(i).join("_")).find((name) => pkByTable.has(name));
      }
      if (!target) {
        const endings = pluralForms(tokens.join("_")).map((name) => "_" + name);
        const candidates = [...pkByTable.keys()].filter((name) => endings.some((e) => name.endsWith(e)));
        if (candidates.length === 1) target = candidates[0];
      }
      if (!target) continue;
      const refTable = nameByLower.get(target)!;
      // A table's own primary key named after itself is not a reference.
      if (refTable === t.name && c.pk) continue;
      out.push({ table: t.name, column: c.name, refTable, refColumn: pkByTable.get(target)! });
    }
  }
  return out;
}
