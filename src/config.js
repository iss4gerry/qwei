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

/**
 * @returns {"openai" | "gemini"}
 */
function resolveLlmProvider() {
  const p = (process.env.LLM_PROVIDER || "openai").toLowerCase().trim();
  return p === "gemini" ? "gemini" : "openai";
}

export function getConfig() {
  const envPath = path.join(root, ".env");
  const hasEnv = fs.existsSync(envPath);
  const DATABASE_URL = process.env.DATABASE_URL?.trim();
  const DB_TYPE = process.env.DB_TYPE?.trim() || process.env.DATABASE_TYPE?.trim();
  const dbType = resolveDbType(DATABASE_URL, DB_TYPE);
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const LLM_PROVIDER = resolveLlmProvider();

  let OPENAI_API_KEY;
  let GEMINI_API_KEY;
  let OPENAI_BASE_URL = "";
  if (LLM_PROVIDER === "gemini") {
    /** SDK path: Google AI Studio key; allow one field via OPENAI for migration. */
    GEMINI_API_KEY = geminiKey || openaiKey;
    OPENAI_API_KEY = openaiKey || undefined;
  } else {
    /** HTTP OpenAI-style chat/completions. */
    OPENAI_API_KEY = openaiKey || geminiKey;
    GEMINI_API_KEY = undefined;
    const explicitLlmBase = process.env.OPENAI_BASE_URL?.trim() || process.env.GEMINI_BASE_URL?.trim();
    const defaultOpenaiBase = "https://api.openai.com/v1";
    const defaultGeminiOpenaiCompatBase = "https://generativelanguage.googleapis.com/v1beta/openai";
    const defaultLlmBase =
      openaiKey || !geminiKey ? defaultOpenaiBase : defaultGeminiOpenaiCompatBase;
    OPENAI_BASE_URL = (explicitLlmBase || defaultLlmBase).replace(/\/$/, "");
  }

  const OPENAI_MODEL =
    process.env.OPENAI_MODEL?.trim() ||
    (LLM_PROVIDER === "gemini" ? "gemini-3-flash-preview" : "gpt-4o-mini");
  const rawMode = (process.env.DEFAULT_MODE || "verify").toLowerCase();
  const DEFAULT_MODE = rawMode === "swift" ? "swift" : "verify";
  const uwuEnabled = process.env.NO_UWU !== "1" && process.env.UWU !== "0";
  const APP_NAME = process.env.APP_NAME?.trim() || "qwei";

  return {
    root,
    hasEnv,
    DATABASE_URL,
    DB_TYPE: dbType,
    LLM_PROVIDER,
    OPENAI_API_KEY,
    GEMINI_API_KEY,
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
  if (cfg.LLM_PROVIDER === "gemini") {
    if (!cfg.GEMINI_API_KEY) {
      throw new Error(
        "LLM is set to Google Gemini: set GEMINI_API_KEY in .env, or set OPENAI_API_KEY to the same key, or run: npm run setup",
      );
    }
    return;
  }
  if (!cfg.OPENAI_API_KEY) {
    throw new Error(
      "Missing OpenAI-compatible API key. Set OPENAI_API_KEY, or for Gemini HTTP set GEMINI_API_KEY, or run: npm run setup",
    );
  }
}
