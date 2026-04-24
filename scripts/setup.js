import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import inquirer from "inquirer";
import chalk from "chalk";
import { resolveDbType } from "../src/config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const envPath = path.join(root, ".env");

const DEFAULT_PG_URL = "postgresql://user:password@localhost:5432/postgres";
const DEFAULT_MYSQL_URL = "mysql://user:password@127.0.0.1:3306/mydb";

function isUrlForEngine(url, engine) {
  const s = String(url || "")
    .trim()
    .toLowerCase();
  if (!s) return false;
  if (engine === "mysql") {
    return /^(mysql|mariadb):\/\//.test(s);
  }
  return /^postgres(ql)?:\/\//.test(s);
}

function defaultDatabaseUrl(answers, existing) {
  const u = existing.DATABASE_URL?.trim();
  if (u && isUrlForEngine(u, answers.DB_TYPE)) {
    return u;
  }
  return answers.DB_TYPE === "mysql" ? DEFAULT_MYSQL_URL : DEFAULT_PG_URL;
}

function maskSecret(value, show = 4) {
  if (!value || value.length <= show) return "***";
  return `${value.slice(0, 2)}…${value.slice(-show)}`;
}

async function main() {
  console.log(chalk.cyan.bold("\n  sql-terminal-client — setup\n"));

  const existing = {};
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m) existing[m[1]] = m[2].replace(/^"|"$/g, "");
    }
    console.log(chalk.gray(`Found .env — you can update values below.\n`));
  }

  const initialEngine = resolveDbType(
    existing.DATABASE_URL || "",
    existing.DB_TYPE || existing.DATABASE_TYPE,
  );

  const answers = await inquirer.prompt([
    {
      type: "list",
      name: "DB_TYPE",
      message: "Database engine (DB_TYPE)",
      choices: [
        { name: "PostgreSQL (postgres(ql)://… )", value: "postgres" },
        { name: "MySQL / MariaDB (mysql://… )", value: "mysql" },
      ],
      default: initialEngine,
    },
    {
      type: "input",
      name: "DATABASE_URL",
      message: (a) => {
        const tip =
          a.DB_TYPE === "mysql"
            ? "mysql://USER:PASS@127.0.0.1:PORT/DATABASE  — use 127.0.0.1:3306 if unsure"
            : "postgresql://USER:PASS@localhost:PORT/DATABASE  — e.g. port 5432, db postgres";
        return `Connection URL — ${chalk.dim(tip)}`;
      },
      default: (a) => defaultDatabaseUrl(a, existing),
      validate: (v, a) => {
        const s = String(v).trim();
        if (a.DB_TYPE === "mysql") {
          return /^(mysql|mariadb):\/\/.+/i.test(s) || "URL must start with mysql:// or mariadb:// (see suggestion above).";
        }
        return /^postgres(ql)?:\/\/.+/i.test(s) || "URL must start with postgres:// or postgresql:// (see suggestion above).";
      },
    },
    {
      type: "input",
      name: "OPENAI_API_KEY",
      message: () => {
        const keyHint =
          "OpenAI or compatible; Google Gemini key (AI Studio) works too; required for `?` NL mode";
        return `API key (OPENAI_API_KEY) — ${chalk.dim(keyHint)}`;
      },
      default: existing.OPENAI_API_KEY || existing.GEMINI_API_KEY || "",
      validate: (v) => (String(v).trim() ? true : "Enter an API key (required for ? NL mode; skip only if you will edit .env for SQL-only)"),
    },
    {
      type: "input",
      name: "OPENAI_BASE_URL",
      message: () => {
        const ex =
          "OpenAI: https://api.openai.com/v1 · Ollama: http://127.0.0.1:11434/v1 · Gemini: https://generativelanguage.googleapis.com/v1beta/openai";
        return `API base URL (OPENAI_BASE_URL) — ${chalk.dim(ex)}`;
      },
      default:
        existing.OPENAI_BASE_URL ||
        existing.GEMINI_BASE_URL ||
        "https://api.openai.com/v1",
    },
    {
      type: "input",
      name: "OPENAI_MODEL",
      message: () => {
        const ex =
          "e.g. gpt-4o-mini, gpt-4o, gemini-2.0-flash — must match what your base URL serves";
        return `Chat model (OPENAI_MODEL) — ${chalk.dim(ex)}`;
      },
      default: existing.OPENAI_MODEL || "gpt-4o-mini",
    },
    {
      type: "list",
      name: "DEFAULT_MODE",
      message: (a) => {
        const tip =
          a.DB_TYPE === "mysql"
            ? "verify = safer to review LLM SQL before it hits MySQL"
            : "verify = safer to review LLM SQL before it hits PostgreSQL";
        return `Default run mode — ${chalk.dim(tip)}`;
      },
      choices: [
        {
          name: "verify — show NL SQL first, confirm, then run",
          value: "verify",
        },
        {
          name: "swift — run NL-generated SQL immediately (no confirm)",
          value: "swift",
        },
      ],
      default: existing.DEFAULT_MODE === "swift" ? "swift" : "verify",
    },
  ]);

  const block = [
    `DB_TYPE=${answers.DB_TYPE}`,
    `DATABASE_URL=${JSON.stringify(answers.DATABASE_URL.trim())}`,
    `OPENAI_API_KEY=${JSON.stringify(answers.OPENAI_API_KEY.trim())}`,
    `OPENAI_BASE_URL=${JSON.stringify((answers.OPENAI_BASE_URL || "").trim() || "https://api.openai.com/v1")}`,
    `OPENAI_MODEL=${JSON.stringify(answers.OPENAI_MODEL.trim())}`,
    `DEFAULT_MODE=${answers.DEFAULT_MODE}`,
    "",
  ].join("\n");

  fs.writeFileSync(envPath, block, "utf8");

  console.log(
    chalk.green("\n✓ Saved configuration to .env"),
    chalk.gray(`(API key: ${maskSecret(answers.OPENAI_API_KEY)})\n`),
  );
  console.log(chalk.gray("Run: npm start\n"));
}

main().catch((e) => {
  console.error(chalk.red(e.message || e));
  process.exit(1);
});
