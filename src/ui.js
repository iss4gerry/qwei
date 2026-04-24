import chalk from "chalk";

/**
 * Accepts either `process.stdout`-like `{ write(s) }` or a callback `(s: string) => void` (used by repl).
 * @param {import("node:stream").Writable | ((chunk: string) => void)} out
 * @param {string} chunk
 */
function emit(out, chunk) {
  if (typeof out === "function") {
    out(chunk);
  } else {
    out.write(chunk);
  }
}

/** @param {import("node:stream").Writable | ((chunk: string) => void)} out */
function wline(out, s = "") {
  emit(out, s + "\n");
}

export function termCols() {
  const c = process.stdout.columns || 80;
  return Math.max(52, Math.min(c, 92));
}

/**
 * Commands use `/…`. Only known REPL aliases are rewritten (`\help` → `/help`).
 * psql-style meta (`\dt`, `\d`, …) is left unchanged so it is not turned into `/dt`.
 */
export function normalizeSlashCommand(line) {
  const t = line.trim();
  if (t.startsWith("\\") && t.length > 1) {
    const rest = t.slice(1).trim();
    if (rest.startsWith("?")) return t;
    const first = rest.toLowerCase().split(/\s+/)[0] || "";
    if (first === "h") return "/help";
    if (["help", "clear", "schema", "tables", "mode", "plan", "q", "quit"].includes(first)) {
      return "/" + rest;
    }
    return t;
  }
  return t;
}

function hr(out, char = "─") {
  const len = Math.min(termCols() - 2, 78);
  wline(out, chalk.dim("  " + char.repeat(len)));
}

function cmdRow(out, key, desc) {
  emit(out, "  " + chalk.cyan(key.padEnd(16)) + chalk.gray(desc) + "\n");
}

function tablesCmdDescription(dbType) {
  if (dbType === "mysql") {
    return "List tables in the current database (same as mysql client \\dt, \\d)";
  }
  return "List tables in public schema (same as psql \\dt or \\d)";
}

/**
 * Full command list (same for startup and /help).
 * @param {(s: string) => void} write
 */
export function printCommandsReference(write, mode, dbType = "postgres") {
  wline(write);
  hr(write);
  wline(write, chalk.bold.white("  Command reference"));
  wline(
    write,
    chalk.dim("  ") +
      chalk.dim("Mode ") +
      chalk.yellow.bold(mode) +
      chalk.gray(` · ${mode === "verify" ? "confirm NL → SQL before run" : "run NL-generated SQL immediately"}`),
  );
  wline(write);
  cmdRow(write, "? …", "Natural language → SQL (uses LLM + schema)");
  cmdRow(write, "(raw SQL)", "Type SELECT, INSERT, EXPLAIN, …");
  cmdRow(write, "/help", "Show this list");
  cmdRow(write, "/clear", "Clear the terminal screen");
  cmdRow(write, "/mode", "Toggle verify ⟷ swift");
  cmdRow(write, "/tables", tablesCmdDescription(dbType));
  cmdRow(write, "/schema", "Reload schema cache for LLM");
  cmdRow(write, "/plan", "EXPLAIN last query + LLM explanation");
  cmdRow(write, "/q", "Quit");
  wline(write);
  wline(write, chalk.dim("  " + "·".repeat(Math.min(44, termCols() - 8))));
  wline(write);
}

export function printStartupBanner(write, { mode, appName = "qwei", dbType = "postgres" }) {
  wline(write);
  hr(write, "═");
  wline(write, chalk.bold.white(`  ${appName}`));
  const engine = dbType === "mysql" ? "MySQL" : "PostgreSQL";
  wline(write, chalk.gray(`  ${engine} + natural language (LLM)`));
  hr(write, "═");
  printCommandsReference(write, mode, dbType);
}

export function writeUserQuestion(write, question) {
  wline(write);
  hr(write, "·");
  wline(write, chalk.blue.bold("  Your question"));
  wline(write, chalk.white("  " + question));
  hr(write, "·");
}

export function writeProposedSql(write, sql) {
  wline(write);
  wline(write, chalk.green.bold("  Proposed SQL"));
  wline(write, chalk.dim("  " + "─".repeat(Math.min(48, termCols() - 6))));
  for (const line of sql.split("\n")) {
    wline(write, chalk.white("  " + line));
  }
  wline(write);
}

export function writeLlmNarrative(write, title, body) {
  wline(write);
  wline(write, chalk.magenta.bold("  " + title));
  wline(write, chalk.dim("  " + "─".repeat(Math.min(44, termCols() - 6))));
  const maxW = termCols() - 6;
  for (const block of body.split(/\n\n+/)) {
    const t = block.trim();
    if (!t) continue;
    for (const line of t.split("\n")) {
      wline(write, wrapLine(line, maxW, 2));
    }
    wline(write);
  }
}

function wrapLine(text, width, indent) {
  const pad = " ".repeat(indent);
  if (text.length <= width) return pad + chalk.gray(text);
  const words = text.split(/\s+/);
  const out = [];
  let cur = "";
  for (const word of words) {
    if (word.length > width) {
      if (cur) {
        out.push(pad + chalk.gray(cur));
        cur = "";
      }
      for (let i = 0; i < word.length; i += width) {
        out.push(pad + chalk.gray(word.slice(i, i + width)));
      }
      continue;
    }
    const trial = cur ? `${cur} ${word}` : word;
    if (trial.length > width) {
      if (cur) out.push(pad + chalk.gray(cur));
      cur = word;
    } else {
      cur = trial;
    }
  }
  if (cur) out.push(pad + chalk.gray(cur));
  return out.join("\n");
}

export function writeRawPlan(write, planText) {
  wline(write);
  wline(write, chalk.bold.gray("  Query plan (EXPLAIN)"));
  wline(write, chalk.dim("  " + "─".repeat(Math.min(44, termCols() - 6))));
  for (const line of planText.split("\n")) {
    wline(write, chalk.dim("  " + line));
  }
  wline(write);
}

export function writeConfirmPromptLine(write) {
  wline(write, chalk.dim("  " + "─".repeat(Math.min(36, termCols() - 8))));
}

/** Pretty table output + header for query results */
export function writeResultTable(write, rows, rowCount) {
  if (!rows?.length) return;
  wline(write);
  wline(write, chalk.green("  ● ") + chalk.bold("Result") + chalk.dim(` · ${rowCount} row(s)`));
  wline(write, chalk.dim("  " + "·".repeat(Math.min(40, termCols() - 8))));
  write(formatResultTable(rows));
}

export function formatResultTable(rows, { maxWidth = 120 } = {}) {
  if (!rows?.length) return chalk.gray("(0 rows)\n");
  const cols = Object.keys(rows[0]);
  const strs = rows.map((r) => cols.map((c) => String(r[c] ?? "")));
  const widths = cols.map((_, j) =>
    Math.min(maxWidth, Math.max(cols[j].length, ...strs.map((s) => s[j].length))),
  );
  const pad = (s, w) => {
    const t = s.length > w ? `${s.slice(0, w - 1)}…` : s;
    return t.padEnd(w);
  };
  const sep = widths.map((w) => chalk.dim("-".repeat(w))).join(chalk.dim("-+-"));
  const header = cols.map((c, i) => chalk.bold.cyan(pad(c, widths[i]))).join(chalk.dim(" | "));
  const body = strs
    .map((s) => s.map((cell, i) => chalk.white(pad(cell, widths[i]))).join(chalk.dim(" | ")))
    .join("\n");
  return `${header}\n${sep}\n${body}\n`;
}
