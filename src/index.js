import chalk from "chalk";
import { getConfig, assertDbConfig } from "./config.js";
import { createDatabaseClient, printPublicTablesSummary } from "./db.js";
import { runRepl } from "./repl.js";

async function main() {
  const cfg = getConfig();
  if (!cfg.hasEnv) {
    console.error(chalk.red("No .env file found. Run: npm run setup"));
    process.exit(1);
  }

  try {
    assertDbConfig(cfg);
  } catch (e) {
    console.error(chalk.red(e.message));
    process.exit(1);
  }

  const db = createDatabaseClient(cfg.DATABASE_URL, cfg.DB_TYPE);
  const engine = cfg.DB_TYPE === "mysql" ? "MySQL" : "PostgreSQL";

  db.on("error", (err) => {
    console.error(chalk.red(`${engine} pool error:`), err.message);
  });

  const ping =
    cfg.DB_TYPE === "mysql"
      ? "SELECT DATABASE() AS db, USER() AS usr"
      : "SELECT current_database() AS db, current_user AS usr";

  try {
    const res = await db.query(ping);
    const info = res.rows[0];
    console.log(
      chalk.green("  ✓ ") +
        chalk.bold("Connected") +
        chalk.gray(" to ") +
        chalk.cyan.bold(String(info?.db ?? "?")) +
        chalk.gray(" as ") +
        chalk.yellow(String(info?.usr ?? "?")),
    );
    await printPublicTablesSummary(db, console.log);
    console.log();
  } catch (e) {
    console.error(chalk.red(`Failed to connect to ${engine}:`), (e && e.message) || e);
    await db.end();
    process.exit(1);
  }

  try {
    await runRepl({ db, cfg });
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(chalk.red(e && e.message ? e.message : e));
  process.exit(1);
});
