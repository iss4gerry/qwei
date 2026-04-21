import chalk from "chalk";
import pg from "pg";

const { Pool } = pg;

export function createPool(databaseUrl) {
  return new Pool({ connectionString: databaseUrl });
}

/**
 * BASE TABLE names in schema `public` plus total count (connection sanity check).
 */
export async function fetchPublicTableList(pool, { displayMax = 50 } = {}) {
  const countRes = await pool.query(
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
  const listRes = await pool.query(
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
 * Print a one-line summary of `public` tables (startup / `/tables`).
 * @param {(s: string) => void} [write] default console.log
 */
export async function printPublicTablesSummary(pool, write = console.log) {
  const { names, total } = await fetchPublicTableList(pool);
  if (total === 0) {
    write(chalk.gray("  ") + chalk.gray("public schema:") + " no BASE TABLEs.");
    return;
  }
  const list = chalk.cyan(names.join(", "));
  let suffix;
  if (total > names.length) {
    suffix = chalk.gray(`  (+${total - names.length} more, ${total} tables total)`);
  } else {
    suffix = chalk.gray(`  (${total} tables)`);
  }
  write(chalk.gray("  Tables (public):") + " " + list + suffix);
}

/**
 * Public schema summary for LLM context (bounded length).
 * Uses pg_catalog (not information_schema alone) so column names match stored oids/case.
 * quote_ident() yields the exact SQL token (quoted when mixed-case etc.).
 */
export async function fetchSchemaSummary(pool, { maxTables = 80, maxColsPerTable = 40 } = {}) {
  const tablesRes = await pool.query(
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

  const colsRes = await pool.query(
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
  return (
    "Table/column tokens below use PostgreSQL quote_ident rules — copy them exactly (including \"…\" when shown).\n" +
      "Unquoted mixed-case in SQL is folded to lowercase and will NOT match camelCase columns.\n\n" +
      lines.join("\n")
  );
}
