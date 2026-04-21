import chalk from "chalk";
import { getConfig, assertDbConfig } from "./config.js";
import { createPool, printPublicTablesSummary } from "./db.js";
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

  const pool = createPool(cfg.DATABASE_URL);
  pool.on("error", (err) => {
    console.error(chalk.red("PostgreSQL pool error:"), err.message);
  });

  try {
    const client = await pool.connect();
    const { rows } = await client.query("SELECT current_database() AS db, current_user AS usr");
    client.release();
    const info = rows[0];
    console.log(
      chalk.green("  ✓ ") +
        chalk.bold("Connected") +
        chalk.gray(" to ") +
        chalk.cyan.bold(String(info.db)) +
        chalk.gray(" as ") +
        chalk.yellow(String(info.usr)),
    );
    await printPublicTablesSummary(pool);
    console.log();
  } catch (e) {
    console.error(chalk.red("Failed to connect to PostgreSQL:"), e.message);
    await pool.end();
    process.exit(1);
  }

  try {
    await runRepl({ pool, cfg });
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(chalk.red(e && e.message ? e.message : e));
  process.exit(1);
});
