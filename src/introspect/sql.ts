import type { RawColumn, RawForeignKey, RawIndex, RawSchema, RawTable } from "../core/types.js";
import { parseEnumValues } from "./mysql.js";

// A tolerant reader for schema dumps (pg_dump --schema-only, mysqldump
// --no-data, sqlite3 .schema, hand-written DDL). It understands the
// statements that define tables, keys, indexes, enums and comments and
// skips everything else, so it never needs a database to be running.

/** Blank out comments and the contents of string literals, keeping every character position. */
function mask(sql: string): string {
  const out = sql.split("");
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k++) if (out[k] !== "\n") out[k] = " ";
  };
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      const stop = end < 0 ? sql.length : end;
      blank(i, stop);
      i = stop;
    } else if (ch === "#" && (i === 0 || sql[i - 1] === "\n")) {
      const end = sql.indexOf("\n", i);
      const stop = end < 0 ? sql.length : end;
      blank(i, stop);
      i = stop;
    } else if (ch === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      const stop = end < 0 ? sql.length : end + 2;
      blank(i, stop);
      i = stop;
    } else if (ch === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "\\" && sql[j + 1] !== undefined) j += 2;
        else if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j++;
      }
      blank(i + 1, j);
      i = j + 1;
    } else if (ch === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 64))?.[0];
      if (!tag) {
        i++;
        continue;
      }
      const end = sql.indexOf(tag, i + tag.length);
      const stop = end < 0 ? sql.length : end + tag.length;
      blank(i, stop);
      i = stop;
    } else {
      i++;
    }
  }
  return out.join("");
}

/** Split `text` at top-level `sep` characters, using `masked` to see structure. Returns [start, end) ranges. */
function splitRanges(masked: string, sep: string, from = 0, to = masked.length): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let depth = 0;
  let start = from;
  let quote = "";
  for (let i = from; i < to; i++) {
    const ch = masked[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "`") quote = ch;
    else if (ch === "[" && /[A-Za-z_]/.test(masked[i + 1] ?? "")) quote = "]";
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === sep && depth === 0) {
      ranges.push([start, i]);
      start = i + 1;
    }
  }
  ranges.push([start, to]);
  return ranges;
}

/** Index of the `)` matching the `(` at `open`. */
function matchParen(masked: string, open: number): number {
  let depth = 0;
  for (let i = open; i < masked.length; i++) {
    if (masked[i] === "(") depth++;
    else if (masked[i] === ")" && --depth === 0) return i;
  }
  return masked.length;
}

const IDENT = '(?:"(?:[^"]|"")+"|`[^`]+`|\\[[^\\]]+\\]|[\\w$]+)';
const QUALIFIED = `${IDENT}(?:\\s*\\.\\s*${IDENT})*`;

const unquote = (s: string): string => {
  const t = s.trim();
  if (t.startsWith('"')) return t.slice(1, -1).replace(/""/g, '"');
  if (t.startsWith("`") || t.startsWith("[")) return t.slice(1, -1);
  return t;
};

/** Last part of `schema.table`, unquoted: dumps qualify names the diagram shows bare. */
function tableName(qualified: string): string {
  const parts = qualified.match(new RegExp(IDENT, "g")) ?? [qualified];
  return unquote(parts[parts.length - 1]);
}

/** Column names of a `(a, "b", c(10) DESC)` key list; an expression becomes null. */
function keyColumns(listText: string): Array<string | null> {
  const masked = mask(listText);
  return splitRanges(masked, ",").map(([s, e]) => {
    const item = listText.slice(s, e).trim();
    const m = new RegExp(`^(${IDENT})\\s*(?:\\(\\s*\\d+\\s*\\))?(?:\\s+(?:ASC|DESC|NULLS\\s+\\w+|COLLATE\\s+\\S+|\\w+_ops))*$`, "i").exec(item);
    return m ? unquote(m[1]) : null;
  });
}

const sqlString = (literal: string): string => literal.slice(1, -1).replace(/''/g, "'").replace(/\\'/g, "'");

// Words that end a column's type and start its constraints.
const AFTER_TYPE =
  /\b(NOT|NULL|DEFAULT|PRIMARY|UNIQUE|REFERENCES|CHECK|CONSTRAINT|COLLATE|GENERATED|AUTO_INCREMENT|AUTOINCREMENT|COMMENT|ON|CHARACTER|CHARSET|AS|KEY|STORED|VIRTUAL|INVISIBLE|SRID)\b/i;

interface TableState {
  table: RawTable;
  pk: string[];
}

export function parseSqlDdl(sql: string, name?: string): RawSchema {
  const masked = mask(sql);
  const tables = new Map<string, TableState>();
  const order: string[] = [];
  const foreignKeys: RawForeignKey[] = [];
  const enums = new Map<string, string[]>();
  const autoNames = new Map<string, number>();
  // Identifiers are never masked, so names captured from the masked text are the real ones.
  const dialect: RawSchema["dialect"] = /`|\bENGINE\s*=|\bAUTO_INCREMENT\b/i.test(masked)
    ? "mysql"
    : /\bAUTOINCREMENT\b|\bWITHOUT\s+ROWID\b/i.test(masked)
      ? "sqlite"
      : "postgres";

  const state = (qualified: string): TableState | undefined => tables.get(tableName(qualified).toLowerCase());
  const autoName = (table: string, cols: string[], suffix: string) => {
    const base = `${table}_${cols.join("_")}_${suffix}`;
    const n = autoNames.get(base) ?? 0;
    autoNames.set(base, n + 1);
    return n ? `${base}${n}` : base;
  };
  const addIndex = (st: TableState, ix: RawIndex) => {
    (st.table.indexes ??= []).push(ix);
  };
  const addForeignKey = (st: TableState, cols: string[], refQualified: string, refCols: string[], constraint?: string) => {
    const refTable = tableName(refQualified);
    const cname = constraint ?? autoName(st.table.name, cols, "fkey");
    cols.forEach((column, i) => {
      foreignKeys.push({ table: st.table.name, column, refTable, refColumn: refCols[i] ?? "", constraint: cname });
    });
  };

  /** `PRIMARY KEY (...)`, `UNIQUE (...)`, `FOREIGN KEY (...) REFERENCES …`, `KEY name (...)`; false if `text` is none of them. */
  const tableConstraint = (st: TableState, text: string): boolean => {
    let rest = text.trim();
    let constraint: string | undefined;
    const named = new RegExp(`^CONSTRAINT\\s+(${IDENT})\\s+`, "i").exec(rest);
    if (named) {
      constraint = unquote(named[1]);
      rest = rest.slice(named[0].length);
    }
    let m: RegExpExecArray | null;
    if ((m = /^PRIMARY\s+KEY\b[^(]*\(/i.exec(rest))) {
      const open = m[0].length - 1;
      const close = matchParen(mask(rest), open);
      st.pk = keyColumns(rest.slice(open + 1, close)).filter((c): c is string => c != null);
      return true;
    }
    if ((m = new RegExp(`^FOREIGN\\s+KEY\\s*(?:${IDENT}\\s*)?\\(([^)]*)\\)\\s*REFERENCES\\s+(${QUALIFIED})\\s*(?:\\(([^)]*)\\))?`, "i").exec(rest))) {
      const cols = keyColumns(m[1]).filter((c): c is string => c != null);
      const refCols = m[3] ? keyColumns(m[3]).filter((c): c is string => c != null) : [];
      addForeignKey(st, cols, m[2], refCols, constraint);
      return true;
    }
    if ((m = new RegExp(`^(UNIQUE)(?:\\s+(?:KEY|INDEX))?\\s*(${IDENT})?\\s*\\(`, "i").exec(rest)) ||
        (m = new RegExp(`^(KEY|INDEX)\\s+(${IDENT})?\\s*(?:USING\\s+\\w+\\s*)?\\(`, "i").exec(rest))) {
      const open = m[0].length - 1;
      const close = matchParen(mask(rest), open);
      const cols = keyColumns(rest.slice(open + 1, close));
      const unique = m[1].toUpperCase() === "UNIQUE";
      const names = cols.map((c) => c ?? "(expression)");
      addIndex(st, {
        name: constraint ?? (m[2] ? unquote(m[2]) : autoName(st.table.name, names, unique ? "key" : "idx")),
        columns: names,
        unique,
        ...(cols.includes(null) ? { partial: true } : {}),
      });
      return true;
    }
    return /^(CHECK|EXCLUDE|FULLTEXT|SPATIAL|PERIOD|LIKE)\b/i.test(rest);
  };

  const columnDef = (st: TableState, text: string) => {
    const m = new RegExp(`^(${IDENT})\\s*([\\s\\S]*)$`).exec(text.trim());
    if (!m) return;
    const column = unquote(m[1]);
    const rest = m[2];
    const restMasked = mask(rest);

    // The type runs up to the first constraint keyword outside parentheses.
    let typeEnd = rest.length;
    let depth = 0;
    for (let i = 0; i < restMasked.length; i++) {
      const ch = restMasked[i];
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      else if (depth === 0 && /[A-Za-z_]/.test(ch) && (i === 0 || /[^\w]/.test(restMasked[i - 1]))) {
        const word = /^[A-Za-z_]+/.exec(restMasked.slice(i))![0];
        // "character varying" is a type; "CHARACTER SET x" is a column option.
        const isType = /^character$/i.test(word) && !/^character\s+set\b/i.test(restMasked.slice(i));
        if (!isType && new RegExp(`^${AFTER_TYPE.source}$`, "i").test(word)) {
          typeEnd = i;
          break;
        }
        i += word.length - 1;
      }
    }
    const rawType = rest.slice(0, typeEnd).trim().replace(/\s+/g, " ");
    const type = rawType.replace(/^[^('"]+/, (lead) => lead.toLowerCase()).replace(/\)[^)]*$/, (tail) => tail.toLowerCase());
    const tail = rest.slice(typeEnd);
    const tailMasked = restMasked.slice(typeEnd);

    const pk = /\bPRIMARY\s+KEY\b/i.test(tailMasked);
    if (pk) st.pk = [column];
    const enumType = enums.get(tableName(rawType).toLowerCase());
    const enumValues = parseEnumValues(rawType) ?? enumType;
    const comment = /\bCOMMENT\s+'/i.exec(tailMasked);
    let commentText: string | undefined;
    if (comment) {
      const from = comment.index + comment[0].length - 1;
      const to = tailMasked.indexOf("'", from + 1);
      commentText = sqlString(tail.slice(from, to + 1));
    }
    st.table.columns.push({
      name: column,
      type: (enumType ? tableName(rawType) : type) || "any",
      nullable: !/\bNOT\s+NULL\b/i.test(tailMasked) && !pk,
      pk,
      ...(commentText ? { comment: commentText } : {}),
      ...(enumValues?.length ? { enumValues } : {}),
    });

    if (/\bUNIQUE\b/i.test(tailMasked)) {
      addIndex(st, { name: autoName(st.table.name, [column], "key"), columns: [column], unique: true });
    }
    const ref = new RegExp(`\\bREFERENCES\\s+(${QUALIFIED})\\s*(?:\\(([^)]*)\\))?`, "i").exec(tail);
    if (ref && /\bREFERENCES\b/i.test(tailMasked)) {
      const refCols = ref[2] ? keyColumns(ref[2]).filter((c): c is string => c != null) : [];
      addForeignKey(st, [column], ref[1], refCols);
    }
  };

  for (const [start, end] of splitRanges(masked, ";")) {
    const stmt = sql.slice(start, end);
    const stmtMasked = masked.slice(start, end);
    const lead = stmtMasked.search(/\S/);
    if (lead < 0) continue;
    const text = stmt.slice(lead);
    const textMasked = stmtMasked.slice(lead);
    let m: RegExpExecArray | null;

    if ((m = new RegExp(`^CREATE\\s+TYPE\\s+(${QUALIFIED})\\s+AS\\s+ENUM\\s*\\(`, "i").exec(textMasked))) {
      const open = m[0].length - 1;
      const close = matchParen(textMasked, open);
      const values = [...text.slice(open + 1, close).matchAll(/'((?:[^']|'')*)'/g)].map((v) => v[1].replace(/''/g, "'"));
      enums.set(tableName(m[1]).toLowerCase(), values);
      continue;
    }

    if ((m = new RegExp(`^CREATE\\s+(?:(?:GLOBAL\\s+|LOCAL\\s+)?(?:TEMPORARY|TEMP)\\s+|UNLOGGED\\s+)?TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(${QUALIFIED})\\s*\\(`, "i").exec(textMasked))) {
      const open = m[0].length - 1;
      const close = matchParen(textMasked, open);
      const tname = tableName(m[1]);
      const st: TableState = { table: { name: tname, columns: [] }, pk: [] };
      tables.set(tname.toLowerCase(), st);
      order.push(tname.toLowerCase());
      for (const [s, e] of splitRanges(textMasked, ",", open + 1, close)) {
        const item = text.slice(s, e).trim();
        if (!item) continue;
        if (!tableConstraint(st, item)) columnDef(st, item);
      }
      const after = text.slice(close + 1);
      const tcomment = /\bCOMMENT\s*=?\s*'/i.exec(textMasked.slice(close + 1));
      if (tcomment) {
        const from = tcomment.index + tcomment[0].length - 1;
        const to = textMasked.indexOf("'", close + 1 + from + 1) - (close + 1);
        st.table.comment = sqlString(after.slice(from, to + 1));
      }
      continue;
    }

    if ((m = new RegExp(`^ALTER\\s+TABLE\\s+(?:ONLY\\s+)?(?:IF\\s+EXISTS\\s+)?(${QUALIFIED})\\s+`, "i").exec(textMasked))) {
      const st = state(m[1]);
      if (!st) continue;
      for (const [s, e] of splitRanges(textMasked, ",", m[0].length)) {
        const clause = text.slice(s, e).trim();
        const add = /^ADD\s+(?!COLUMN\b)/i.exec(clause);
        if (add) tableConstraint(st, clause.slice(add[0].length));
      }
      continue;
    }

    if ((m = new RegExp(`^CREATE\\s+(UNIQUE\\s+)?INDEX\\s+(?:CONCURRENTLY\\s+)?(?:IF\\s+NOT\\s+EXISTS\\s+)?(${IDENT})\\s+ON\\s+(?:ONLY\\s+)?(${QUALIFIED})\\s*(?:USING\\s+\\w+\\s*)?\\(`, "i").exec(textMasked))) {
      const st = state(m[3]);
      if (!st) continue;
      const open = m[0].length - 1;
      const close = matchParen(textMasked, open);
      const cols = keyColumns(text.slice(open + 1, close));
      const partial = /\bWHERE\b/i.test(textMasked.slice(close + 1)) || cols.includes(null);
      addIndex(st, {
        name: unquote(m[2]),
        columns: cols.map((c) => c ?? "(expression)"),
        unique: !!m[1],
        ...(partial ? { partial: true } : {}),
      });
      continue;
    }

    if ((m = new RegExp(`^COMMENT\\s+ON\\s+(TABLE|COLUMN)\\s+(${QUALIFIED})\\s+IS\\s+'`, "i").exec(textMasked))) {
      const from = m[0].length - 1;
      const to = textMasked.indexOf("'", from + 1);
      const value = sqlString(text.slice(from, to + 1));
      const target = m[2];
      const parts = target.match(new RegExp(IDENT, "g")) ?? [];
      if (m[1].toUpperCase() === "TABLE") {
        const st = state(target);
        if (st && value) st.table.comment = value;
      } else if (parts.length >= 2) {
        const st = tables.get(unquote(parts[parts.length - 2]).toLowerCase());
        const col = st?.table.columns.find((c) => c.name === unquote(parts[parts.length - 1]));
        if (col && value) col.comment = value;
      }
    }
  }

  const out: RawTable[] = [];
  for (const key of order) {
    const st = tables.get(key)!;
    for (const c of st.table.columns) {
      if (st.pk.includes(c.name)) {
        c.pk = true;
        c.nullable = false;
      }
    }
    out.push(st.table);
  }

  // `REFERENCES parent` without columns means the parent's primary key.
  for (const fk of foreignKeys) {
    const parent = tables.get(fk.refTable.toLowerCase());
    if (parent) fk.refTable = parent.table.name;
    if (fk.refColumn) continue;
    const siblings = foreignKeys.filter((o) => o.table === fk.table && o.constraint === fk.constraint);
    fk.refColumn = parent?.pk[siblings.indexOf(fk)] ?? "id";
  }

  return {
    dialect,
    ...(name ? { database: name } : {}),
    tables: out,
    foreignKeys,
    introspectedAt: new Date().toISOString(),
  };
}
