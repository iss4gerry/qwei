import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

dotenv.config({ path: path.join(root, ".env") });

/**
 * @param {string} [rawUrl]
 * @param {string} [fromEnv] DB_TYPE from env: postgres | mysql
 * @returns {"postgres" | "mysql"}
 */
export function resolveDbType(rawUrl, fromEnv) {
  const t = (fromEnv || "").toLowerCase().trim();
  if (t === "mysql" || t === "mariadb") return "mysql";
  if (t === "postgres" || t === "postgresql" || t === "pg") return "postgres";
  const u = (rawUrl || "").toLowerCase();
  if (u.startsWith("mysql://") || u.startsWith("mariadb://")) return "mysql";
  if (u.startsWith("postgres://") || u.startsWith("postgresql://")) return "postgres";
  return "postgres";
}

export function getConfig() {
  const envPath = path.join(root, ".env");
  const hasEnv = fs.existsSync(envPath);
  const DATABASE_URL = process.env.DATABASE_URL?.trim();
  const DB_TYPE = process.env.DB_TYPE?.trim() || process.env.DATABASE_TYPE?.trim();
  const dbType = resolveDbType(DATABASE_URL, DB_TYPE);
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  /** OpenAI key wins if both are set. `GEMINI_API_KEY` is a convenience when using the Gemini OpenAI-compatibility base URL. */
  const OPENAI_API_KEY = openaiKey || geminiKey;
  const explicitLlmBase =
    process.env.OPENAI_BASE_URL?.trim() || process.env.GEMINI_BASE_URL?.trim();
  const defaultOpenaiBase = "https://api.openai.com/v1";
  const defaultGeminiOpenaiCompatBase = "https://generativelanguage.googleapis.com/v1beta/openai";
  const defaultLlmBase =
    openaiKey || !geminiKey
      ? defaultOpenaiBase
      : defaultGeminiOpenaiCompatBase;
  const OPENAI_BASE_URL = (explicitLlmBase || defaultLlmBase).replace(/\/$/, "");
  const OPENAI_MODEL = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const rawMode = (process.env.DEFAULT_MODE || "verify").toLowerCase();
  const DEFAULT_MODE = rawMode === "swift" ? "swift" : "verify";
  const uwuEnabled = process.env.NO_UWU !== "1" && process.env.UWU !== "0";
  const APP_NAME = process.env.APP_NAME?.trim() || "qwei";

  return {
    root,
    hasEnv,
    DATABASE_URL,
    DB_TYPE: dbType,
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
    throw new Error(
      "Missing LLM API key. Set OPENAI_API_KEY, or for Google Gemini set GEMINI_API_KEY (or OPENAI_BASE_URL to a compatible /v1). Run: npm run setup",
    );
  }
}
