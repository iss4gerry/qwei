import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

dotenv.config({ path: path.join(root, ".env") });

export function getConfig() {
  const envPath = path.join(root, ".env");
  const hasEnv = fs.existsSync(envPath);
  const DATABASE_URL = process.env.DATABASE_URL?.trim();
  const OPENAI_API_KEY = process.env.OPENAI_API_KEY?.trim();
  const OPENAI_BASE_URL = (
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const OPENAI_MODEL = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const rawMode = (process.env.DEFAULT_MODE || "verify").toLowerCase();
  const DEFAULT_MODE = rawMode === "swift" ? "swift" : "verify";
  const uwuEnabled = process.env.NO_UWU !== "1" && process.env.UWU !== "0";
  const APP_NAME = process.env.APP_NAME?.trim() || "qwei";

  return {
    root,
    hasEnv,
    DATABASE_URL,
    OPENAI_API_KEY,
    OPENAI_BASE_URL,
    OPENAI_MODEL,
    DEFAULT_MODE,
    uwuEnabled,
    APP_NAME,
  };
}

export function assertDbConfig(cfg) {
  if (!cfg.DATABASE_URL) {
    throw new Error("Missing DATABASE_URL. Run: npm run setup");
  }
}

export function assertAiConfig(cfg) {
  if (!cfg.OPENAI_API_KEY) {
    throw new Error("Missing OPENAI_API_KEY. Run: npm run setup");
  }
}
