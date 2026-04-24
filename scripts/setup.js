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

  const defaultLlm =
    (existing.LLM_PROVIDER || "openai").toLowerCase() === "gemini" ? "gemini" : "openai";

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
      type: "list",
      name: "LLM_PROVIDER",
      message: "Natural language (`?`) needs an LLM. Which provider do you use?",
      choices: [
        {
          name: "OpenAI, Ollama, or any OpenAI-compatible base URL (HTTP /v1/chat/completions)",
          value: "openai",
        },
        {
          name: "Google Gemini — official @google/genai SDK (no custom URL; Google AI Studio key)",
          value: "gemini",
        },
      ],
      default: defaultLlm,
    },
    {
      type: "input",
      name: "OPENAI_API_KEY",
      when: (a) => a.LLM_PROVIDER === "openai",
      message: () => {
        const keyHint = "for OpenAI, Ollama, any vendor that implements chat/completions; required for `?`";
        return `API key (OPENAI_API_KEY) — ${chalk.dim(keyHint)}`;
      },
      default: () => existing.OPENAI_API_KEY || "",
      validate: (v) => (String(v).trim() ? true : "Enter an API key (required for `?` NL mode)"),
    },
    {
      type: "input",
      name: "OPENAI_BASE_URL",
      when: (a) => a.LLM_PROVIDER === "openai",
      message: () => {
        const ex =
          "https://api.openai.com/v1 (OpenAI) · http://127.0.0.1:11434/v1 (Ollama) · vendors’ /v1 base";
        return `API base URL (OPENAI_BASE_URL) — ${chalk.dim(ex)}`;
      },
      default:
        existing.OPENAI_BASE_URL ||
        existing.GEMINI_BASE_URL ||
        "https://api.openai.com/v1",
    },
    {
      type: "input",
      name: "GEMINI_API_KEY",
      when: (a) => a.LLM_PROVIDER === "gemini",
      message: () => {
        const h = "from https://aistudio.google.com/apikey — this project calls Gemini via the official @google/genai SDK";
        return `Google AI Studio key (GEMINI_API_KEY) — ${chalk.dim(h)}`;
      },
      default: () => existing.GEMINI_API_KEY || existing.OPENAI_API_KEY || "",
      validate: (v) => (String(v).trim() ? true : "Enter a Google API key (required for `?` NL mode)"),
    },
    {
      type: "input",
      name: "OPENAI_MODEL",
      message: (a) => {
        if (a.LLM_PROVIDER === "gemini") {
          return `Model id (OPENAI_MODEL) — ${chalk.dim("default: gemini-3-flash-preview; override if needed")}`;
        }
        return `Chat model (OPENAI_MODEL) — ${chalk.dim("e.g. gpt-4o-mini, llama3 (Ollama), …")}`;
      },
      default: (a) => {
        if (a.LLM_PROVIDER === "gemini") {
          return existing.OPENAI_MODEL && existing.OPENAI_MODEL.length > 0
            ? existing.OPENAI_MODEL
            : "gemini-3-flash-preview";
        }
        return existing.OPENAI_MODEL || "gpt-4o-mini";
      },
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

  const blockLines = [
    `DB_TYPE=${answers.DB_TYPE}`,
    `DATABASE_URL=${JSON.stringify(answers.DATABASE_URL.trim())}`,
    `LLM_PROVIDER=${answers.LLM_PROVIDER}`,
  ];
  if (answers.LLM_PROVIDER === "openai") {
    blockLines.push(
      `OPENAI_API_KEY=${JSON.stringify(answers.OPENAI_API_KEY.trim())}`,
      `OPENAI_BASE_URL=${JSON.stringify((answers.OPENAI_BASE_URL || "").trim() || "https://api.openai.com/v1")}`,
    );
  } else {
    blockLines.push(`GEMINI_API_KEY=${JSON.stringify(answers.GEMINI_API_KEY.trim())}`);
  }
  blockLines.push(
    `OPENAI_MODEL=${JSON.stringify(answers.OPENAI_MODEL.trim())}`,
    `DEFAULT_MODE=${answers.DEFAULT_MODE}`,
    "",
  );
  const block = blockLines.join("\n");

  fs.writeFileSync(envPath, block, "utf8");

  const keyToMask =
    answers.LLM_PROVIDER === "gemini" ? answers.GEMINI_API_KEY : answers.OPENAI_API_KEY;
  console.log(
    chalk.green("\n✓ Saved configuration to .env"),
    chalk.gray(`(LLM: ${answers.LLM_PROVIDER} · key: ${maskSecret(keyToMask)})\n`),
  );
  console.log(chalk.gray("Run: npm start\n"));
}

main().catch((e) => {
  console.error(chalk.red(e.message || e));
  process.exit(1);
});
