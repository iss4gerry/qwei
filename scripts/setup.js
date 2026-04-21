import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import inquirer from "inquirer";
import chalk from "chalk";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const envPath = path.join(root, ".env");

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

  const answers = await inquirer.prompt([
    {
      type: "input",
      name: "DATABASE_URL",
      message: "PostgreSQL connection URL (DATABASE_URL)",
      default: existing.DATABASE_URL || "postgresql://user:password@localhost:5432/mydb",
      validate: (v) =>
        /^postgres(ql)?:\/\/.+/i.test(String(v).trim()) || "Use a postgres:// or postgresql:// URL",
    },
    {
      type: "input",
      name: "OPENAI_API_KEY",
      message: "API key LLM (OpenAI-compatible, OPENAI_API_KEY)",
      default: existing.OPENAI_API_KEY || "",
      validate: (v) => (String(v).trim() ? true : "API key is required for natural-language mode"),
    },
    {
      type: "input",
      name: "OPENAI_BASE_URL",
      message: "API base URL (leave empty for OpenAI default)",
      default: existing.OPENAI_BASE_URL || "https://api.openai.com/v1",
    },
    {
      type: "input",
      name: "OPENAI_MODEL",
      message: "Chat model name",
      default: existing.OPENAI_MODEL || "gpt-4o-mini",
    },
    {
      type: "list",
      name: "DEFAULT_MODE",
      message: "Default mode when running npm start",
      choices: [
        {
          name: "verify — show NL-generated SQL first, confirm then run",
          value: "verify",
        },
        {
          name: "swift — run NL-generated SQL immediately without confirmation",
          value: "swift",
        },
      ],
      default: existing.DEFAULT_MODE === "swift" ? "swift" : "verify",
    },
  ]);

  const block = [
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
