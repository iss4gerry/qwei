import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import chalk from "chalk";
import { fetchSchemaSummary, printPublicTablesSummary } from "./db.js";
import { generateSqlFromQuestion, explainPlanInWords } from "./ai.js";
import {
  normalizeSlashCommand,
  printCommandsReference,
  printStartupBanner,
  writeConfirmPromptLine,
  writeLlmNarrative,
  writeProposedSql,
  writeRawPlan,
  writeResultTable,
  writeUserQuestion,
} from "./ui.js";
import { writeStartupUwu } from "./uwu-cat.js";
import { withBrailleSpinner } from "./spinner.js";

const NL_PREFIX = "?";

const write = (s) => output.write(s);

function looksLikeSql(line) {
  return /^\s*(select|with|insert|update|delete|explain|truncate|drop|create|alter|begin|commit|rollback|set|show|\\)/i.test(
    line,
  );
}

/** psql-style list relations: `\dt`, `\dt+`, `\d` (no name). */
function isPsqlListTables(s) {
  const t = s.trim();
  if (/^\\dt\+?\b/i.test(t)) return true;
  if (/^\\d\s*$/i.test(t)) return true;
  return false;
}

export async function runRepl({ pool, cfg }) {
  let mode = cfg.DEFAULT_MODE;
  let lastSql = null;
  let lastPlanText = null;
  let schemaCache = null;
  let schemaLoadedAt = 0;
  const SCHEMA_TTL_MS = 5 * 60 * 1000;

  async function ensureSchema() {
    const now = Date.now();
    if (schemaCache && now - schemaLoadedAt < SCHEMA_TTL_MS) return schemaCache;
    schemaCache = await withBrailleSpinner(write, "Loading schema summary…", fetchSchemaSummary(pool));
    schemaLoadedAt = now;
    return schemaCache;
  }

  const rl = readline.createInterface({ input, output, terminal: true });

  writeStartupUwu(write, { enabled: Boolean(cfg.uwuEnabled) });
  printStartupBanner(write, { mode, appName: cfg.APP_NAME });

  while (true) {
    let line;
    try {
      line = await rl.question(
        "  " + chalk.bold.green("›") + " " + chalk.cyan(`${cfg.APP_NAME}> `),
      );
    } catch {
      break;
    }

    const trimmed = normalizeSlashCommand(line.replace(/\s+$/, "").trim());
    if (!trimmed) continue;

    if (trimmed === "/q" || trimmed === "/quit" || trimmed === "exit" || trimmed === "quit") break;

    if (trimmed === "/help" || trimmed === "help") {
      printCommandsReference(write, mode);
      continue;
    }

    if (trimmed === "/clear" || trimmed === "clear") {
      write("\x1b[2J\x1b[H");
      continue;
    }

    if (trimmed === "/schema") {
      schemaCache = null;
      await ensureSchema();
      write(chalk.gray("  ") + chalk.green("✓") + chalk.dim(" Schema cache refreshed for the LLM.\n"));
      continue;
    }

    if (trimmed === "/tables" || isPsqlListTables(trimmed)) {
      try {
        write("\n");
        write(chalk.dim("  " + "─".repeat(Math.min(44, 44)) + "\n"));
        await printPublicTablesSummary(pool, (msg) => write(msg + "\n"));
        write("\n");
      } catch (e) {
        write(chalk.red((e && e.message) || String(e)) + "\n");
      }
      continue;
    }

    if (trimmed === "/mode") {
      mode = mode === "verify" ? "swift" : "verify";
      const label = mode === "verify" ? "verify (confirm before run)" : "swift (run immediately)";
      write("\n");
      write(chalk.yellow.bold("  Mode → ") + chalk.white.bold(label) + "\n\n");
      continue;
    }

    if (trimmed === "/plan") {
      if (!lastSql) {
        write(
          chalk.red("  No query to explain yet. Run SQL or a " + NL_PREFIX + " natural-language question first.\n"),
        );
        continue;
      }
      try {
        const planSql = `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${stripTrailingSemicolon(lastSql)}`;
        const planRes = await withBrailleSpinner(write, "Running EXPLAIN…", pool.query(planSql));
        lastPlanText = planRes.rows.map((r) => Object.values(r)[0]).join("\n");
        writeRawPlan(write, lastPlanText);
        const commentary = await withBrailleSpinner(
          write,
          "Summarizing plan with LLM…",
          explainPlanInWords(cfg, { planText: lastPlanText, sql: lastSql }),
        );
        writeLlmNarrative(write, "LLM · execution plan", commentary);
      } catch (e) {
        write(chalk.red((e && e.message) || String(e)) + "\n");
      }
      continue;
    }

    if (trimmed.startsWith(NL_PREFIX)) {
      const question = trimmed.slice(NL_PREFIX.length).trim();
      if (!question) {
        write(chalk.dim(`  Type a question after ${NL_PREFIX}\n`));
        continue;
      }
      try {
        writeUserQuestion(write, question);
        const schema = await ensureSchema();
        const generated = await withBrailleSpinner(
          write,
          "Requesting SQL from model…",
          generateSqlFromQuestion(cfg, {
            userMessage: question,
            schemaSummary: schema,
          }),
        );
        writeProposedSql(write, generated);

        if (!/\b(select|insert|update|delete|explain|with)\b/i.test(generated)) {
          write(chalk.gray("  The LLM did not return runnable SQL.\n"));
          lastSql = null;
          continue;
        }

        let toRun = generated;
        if (mode === "verify") {
          writeConfirmPromptLine(write);
          const ans = await rl.question(chalk.yellow.bold("  Run this SQL? [y/N]: "));
          if (!/^y(es)?$/i.test(ans.trim())) {
            write(chalk.dim("  Cancelled.\n\n"));
            continue;
          }
        }

        await executeAndPrint(pool, toRun);
        lastSql = stripTrailingSemicolon(toRun.trim());
      } catch (e) {
        write(chalk.red((e && e.message) || String(e)) + "\n");
      }
      continue;
    }

    if (!looksLikeSql(trimmed)) {
      write(
        chalk.yellow(
          "  Not recognized as SQL. Use " +
            chalk.bold(NL_PREFIX + " text") +
            " for natural language, or " +
            chalk.cyan("/help") +
            "\n",
        ),
      );
      continue;
    }

    try {
      await executeAndPrint(pool, trimmed);
      lastSql = stripTrailingSemicolon(trimmed.trim());
    } catch (e) {
      write(chalk.red((e && e.message) || String(e)) + "\n");
    }
  }

  write(chalk.dim("\n  Goodbye.\n"));
  rl.close();
}

function stripTrailingSemicolon(s) {
  return s.replace(/;[\s\n]*$/u, "").trim();
}

async function executeAndPrint(pool, sql) {
  const res = await pool.query(sql.trim());
  if (res.rows?.length) {
    writeResultTable(write, res.rows, res.rowCount);
    return;
  }

  const cmd = String(res.command || "").toUpperCase();
  const isReadLike =
    cmd === "SELECT" ||
    cmd === "WITH" ||
    cmd === "SHOW" ||
    cmd === "EXPLAIN" ||
    cmd === "VALUES" ||
    cmd === "LIST";

  if (isReadLike) {
    write("\n" + chalk.dim("  (0 rows)\n\n"));
    return;
  }

  write(
    "\n" +
      chalk.gray(`  ${res.command || "OK"}${res.rowCount != null ? ` — ${res.rowCount} affected` : ""}\n\n`),
  );
}
