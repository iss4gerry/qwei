import chalk from "chalk";
import pg from "pg";
import mysql from "mysql2/promise";

const { Pool: PgPool } = pg;

/**
 * @typedef {"postgres" | "mysql"} DbDialect
 * @typedef {{
 *   query: (text: string, params?: unknown[]) => Promise<import("pg").QueryResult & { command: string }>,
 *   end: () => Promise<void>,
 *   on: (e: "error", fn: (err: Error) => void) => void,
 *   dialect: DbDialect,
 * }} DatabaseClient
 */

/**
 * @param {string} url
 * @param {DbDialect} dialect
 * @returns {DatabaseClient}
 */
export function createDatabaseClient(url, dialect) {
  if (dialect === "mysql") {
    return createMysqlAdapter(url);
  }
  return createPostgresAdapter(url);
}

function firstSqlToken(sql) {
  const t = String(sql)
    .replace(/^\s*--[^\n]*/g, "")
    .trim();
  const m = t.match(/^([a-z_]+)\b/i);
  return m ? m[1].toUpperCase() : "RAW";
}

function createPostgresAdapter(url) {
  const pool = new PgPool({ connectionString: url });
  return {
    dialect: "postgres",
    on: (e, fn) => {
      if (e === "error") pool.on("error", fn);
    },
    end: () => pool.end(),
    query: (text, params) => {
      if (params !== undefined) return pool.query(text, params);
      return pool.query(text);
    },
  };
}

/**
 * mysql2: normalize result to pg-style { rows, rowCount, command }.
 */
function createMysqlAdapter(url) {
  const pool = mysql.createPool(url);
  return {
    dialect: "mysql",
    /** Native pool: needed for `IN (?)` with an array. */
    raw: pool,
    on: (e, fn) => {
      if (e === "error") pool.on("error", fn);
    },
    end: async () => {
      await pool.end();
    },
    query: async (text, params) => {
      const [result] =
        params !== undefined ? await pool.query(text, params) : await pool.query(text);
      if (Array.isArray(result)) {
        const rows = result.map((row) => normalizeMysqlRowKeys(row));
        return { rows, rowCount: rows.length, command: "SELECT" };
      }
      const h = result;
      const cmd = firstSqlToken(text);
      return {
        rows: [],
        rowCount: h.affectedRows ?? 0,
        command: ["INSERT", "UPDATE", "DELETE", "SELECT", "SHOW", "EXPLAIN", "SET"].includes(cmd)
          ? cmd
          : cmd,
        insertId: h.insertId,
      };
    },
  };
}

/**
 * mysql2 may return `TABLE_NAME`, `Table_Name`, or `table_name` depending on
 * `database`, driver, and server settings; always read lowercase keys.
 * @param {unknown} row
 * @returns {Record<string, unknown> | unknown}
 */
function normalizeMysqlRowKeys(row) {
  if (row == null || typeof row !== "object") {
    return row;
  }
  if (Array.isArray(row)) {
    return row.map((r) => normalizeMysqlRowKeys(r));
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  const o = /** @type {Record<string, unknown>} */ (row);
  for (const k of Object.keys(o)) {
    out[k.toLowerCase()] = o[k];
  }
  return out;
}

function mySqlBacktickId(name) {
  return "`" + String(name).replace(/`/g, "``") + "`";
}

function pgDoubleQuoteId(name) {
  return `"` + String(name).replace(/"/g, '""') + `"`;
}

/**
 * @param {"mysql" | "postgres"} dialect
 * @param {string} tableName
 */
export function buildSelectAllFallbackSql(dialect, tableName) {
  if (dialect === "mysql") {
    return `SELECT * FROM ${mySqlBacktickId(tableName)} LIMIT 500`;
  }
  return `SELECT * FROM ${pgDoubleQuoteId(tableName)} LIMIT 500`;
}

/**
 * @param {DatabaseClient} client
 * @param {{ displayMax?: number }} [opts]
 */
export async function fetchPublicTableList(client, { displayMax = 50 } = {}) {
  if (client.dialect === "mysql") {
    const countRes = await client.query(
      `
      SELECT COUNT(*) AS n
      FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
      `,
    );
    let total = Number(countRes.rows[0]?.n ?? 0);
    if (total === 0) {
      const fb = await mysqlListBaseTablesFallback(client);
      if (fb.length > 0) {
        const names = fb
          .map((r) => r.table_name)
          .sort((a, b) => String(a).localeCompare(String(b)))
          .slice(0, Number(displayMax));
        return { names, total: fb.length };
      }
      return { names: [], total: 0 };
    }
    const listRes = await client.query(
      `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
      ORDER BY table_name
      LIMIT ${Number(displayMax)}
      `,
    );
    const names = listRes.rows.map((r) => r.table_name);
    return { names, total };
  }

  const countRes = await client.query(
    `
    SELECT COUNT(*)::int AS n
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `,
  );
  const total = countRes.rows[0]?.n ?? 0;
  if (total === 0) {
    return { names: [], total: 0 };
  }
  const listRes = await client.query(
    `
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
    LIMIT $1
    `,
    [displayMax],
  );
  const names = listRes.rows.map((r) => r.table_name);
  return { names, total };
}

/**
 * @param {DatabaseClient} client
 * @param {(s: string) => void} [write]
 */
export async function printPublicTablesSummary(client, write = console.log) {
  const { names, total } = await fetchPublicTableList(client);
  const label = client.dialect === "mysql" ? "Tables (current database)" : "Tables (public)";
  if (total === 0) {
    write(chalk.gray("  ") + label + ": " + "no BASE TABLEs.");
    return;
  }
  const list = chalk.cyan(names.join(", "));
  let suffix;
  if (total > names.length) {
    suffix = chalk.gray(`  (+${total - names.length} more, ${total} tables total)`);
  } else {
    suffix = chalk.gray(`  (${total} tables)`);
  }
  write(chalk.gray(`  ${label}:`) + " " + list + suffix);
}

/**
 * @param {DatabaseClient} client
 * @param {{ maxTables?: number, maxColsPerTable?: number }} [opts]
 */
export async function fetchSchemaSummary(
  client,
  { maxTables = 80, maxColsPerTable = 40 } = {},
) {
  if (client.dialect === "mysql") {
    return fetchSchemaSummaryMysql(client, { maxTables, maxColsPerTable });
  }
  return fetchSchemaSummaryPostgres(client, { maxTables, maxColsPerTable });
}

/**
 * When `information_schema` is empty (e.g. `DATABASE()` mismatch) but `SHOW TABLES` still works.
 * @param {{ raw?: { query: (sql: string) => Promise<unknown> } }} client
 * @returns {Promise<{ table_name: string }[]>}
 */
async function mysqlListBaseTablesFallback(client) {
  if (!("raw" in client) || !client.raw) return [];
  const [showRows] = await client.raw.query("SHOW TABLES");
  if (!Array.isArray(showRows) || showRows.length === 0) return [];
  const first = normalizeMysqlRowKeys(showRows[0]);
  if (!first || typeof first !== "object") return [];
  const o = /** @type {Record<string, unknown>} */ (first);
  const col = Object.keys(o).find((k) => k.startsWith("tables_in_"));
  if (!col) return [];
  return showRows.map((r) => {
    const n = /** @type {Record<string, unknown>} */ (normalizeMysqlRowKeys(r));
    return { table_name: String(n[col] ?? "") };
  });
}

/**
 * @param {DatabaseClient} client
 */
async function fetchSchemaSummaryMysql(
  client,
  { maxTables, maxColsPerTable },
) {
  const tablesRes = await client.query(
    `
    SELECT table_name, table_name AS table_raw
    FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
    ORDER BY table_name
    LIMIT ${Number(maxTables)}
    `,
  );
  let tableRows = tablesRes.rows;
  if (tableRows.length === 0) {
    const fb = await mysqlListBaseTablesFallback(client);
    if (fb.length > 0) {
      tableRows = fb
        .sort((a, b) => String(a.table_name).localeCompare(String(b.table_name)))
        .slice(0, Number(maxTables));
    }
  }
  if (tableRows.length === 0) {
    return "(No tables in the current MySQL database)";
  }
  const tables = tableRows.map((r) => r.table_name);
  const tableIdent = new Map(
    tableRows.map((r) => [r.table_name, mySqlBacktickId(r.table_name)]),
  );

  if (!("raw" in client) || !client.raw) {
    throw new Error("MySQL: internal pool missing on client");
  }
  const [colsRes] = await client.raw.query(
    "SELECT table_name, column_name, data_type, column_type, is_nullable " +
      "FROM information_schema.columns " +
      "WHERE table_schema = DATABASE() AND table_name IN (?) " +
      "ORDER BY table_name, ordinal_position",
    [tables],
  );
  if (!Array.isArray(colsRes)) {
    throw new Error("MySQL: failed to list columns");
  }

  const colRows = colsRes.map((row) => normalizeMysqlRowKeys(row));
  const byTable = new Map();
  for (const row of colRows) {
    const tn = String(row.table_name ?? "");
    const cn = String(row.column_name ?? "");
    if (!tn) continue;
    if (!byTable.has(tn)) byTable.set(tn, []);
    const arr = byTable.get(tn);
    if (arr.length >= maxColsPerTable) continue;
    const typ = row.column_type || row.data_type;
    const isn = String(row.is_nullable ?? "") === "YES";
    const nul = isn ? " NULL" : " NOT NULL";
    arr.push(`${mySqlBacktickId(cn)} ${typ}${nul}`);
  }

  const lines = [];
  for (const t of tables) {
    const cols = byTable.get(t) || [];
    const ti = tableIdent.get(t);
    lines.push(`- ${ti}: ${cols.join(", ") || "(no columns listed)"}`);
  }
  const allTablesLine =
    "COMPLETE TABLE NAME LIST (authoritative; user questions refer to these names; match spelling exactly, including `users` if listed):\n" +
    tables.map((t) => tableIdent.get(t)).join(", ") +
    "\n\n";
  return (
    allTablesLine +
      "Table/column tokens below use MySQL backtick quoting as shown — copy them exactly (including `…` when shown).\n" +
      "Identifier rules depend on `lower_case_table_names`; do not assume PostgreSQL double-quote rules here.\n\n" +
      lines.join("\n")
  );
}

async function fetchSchemaSummaryPostgres(
  client,
  { maxTables, maxColsPerTable },
) {
  const tablesRes = await client.query(
    `
    SELECT
      c.relname AS table_name,
      pg_catalog.quote_ident(c.relname::text) AS table_ident
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
    ORDER BY c.relname
    LIMIT $1
    `,
    [maxTables],
  );
  const tables = tablesRes.rows.map((r) => r.table_name);
  const tableIdent = new Map(tablesRes.rows.map((r) => [r.table_name, r.table_ident]));
  if (tables.length === 0) {
    return "(No tables in public schema)";
  }

  const colsRes = await client.query(
    `
    SELECT
      c.relname AS table_name,
      pg_catalog.quote_ident(a.attname::text) AS col_ident,
      pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
      NOT a.attnotnull AS is_nullable
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND a.attnum > 0
      AND NOT a.attisdropped
      AND c.relname = ANY($1::text[])
    ORDER BY c.relname, a.attnum
    `,
    [tables],
  );

  const byTable = new Map();
  for (const row of colsRes.rows) {
    if (!byTable.has(row.table_name)) byTable.set(row.table_name, []);
    const arr = byTable.get(row.table_name);
    if (arr.length >= maxColsPerTable) continue;
    arr.push(
      `${row.col_ident} ${row.data_type}${row.is_nullable ? " NULL" : " NOT NULL"}`,
    );
  }

  const lines = [];
  for (const t of tables) {
    const cols = byTable.get(t) || [];
    const ti = tableIdent.get(t);
    lines.push(`- ${ti}: ${cols.join(", ") || "(no columns listed)"}`);
  }
  const allTablesLine =
    "COMPLETE TABLE NAME LIST (authoritative; user questions refer to these names; match quoted spelling exactly):\n" +
    tables.map((t) => tableIdent.get(t)).join(", ") +
    "\n\n";
  return (
    allTablesLine +
      "Table/column tokens below use PostgreSQL quote_ident rules — copy them exactly (including \"…\" when shown).\n" +
      "Unquoted mixed-case in SQL is folded to lowercase and will NOT match camelCase columns.\n\n" +
      lines.join("\n")
  );
}
