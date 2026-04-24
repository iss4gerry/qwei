import { assertAiConfig } from "./config.js";
import { GoogleGenAI } from "@google/genai";

function extractSqlBlock(text) {
  const fenced = text.match(/```(?:sql)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const lines = text.trim().split("\n");
  const start = lines.findIndex((l) =>
    /^\s*(select|with|insert|update|delete|explain|show|describe|desc|create|drop|alter|truncate|set|use|call)\b/i.test(l),
  );
  if (start >= 0) {
    return lines.slice(start).join("\n").trim();
  }
  return text.trim();
}

function nlSystemPrompt(dialect) {
  if (dialect === "mysql") {
    return `You are a MySQL expert. The user may write in any language; answer with SQL as specified.
You must respond with ONE valid MySQL statement only, wrapped in a markdown sql code block.

Critical: the schema includes a line starting with "COMPLETE TABLE NAME LIST" — that line lists every real table. If the user says a name that appears there (e.g. users), you MUST output runnable SQL (not /* ... */ only) such as SELECT * FROM that table with backticks and a LIMIT for large dumps. You must not claim a table is missing or refuse if it appears in that list.

Use only tables/columns that exist in the schema summary. A comment-only /* ... */ answer is only allowed when the request is impossible for another reason (e.g. the named object is not in that list and not in the per-table details).

Identifier names (MySQL — follow strictly):
- The schema lists each table/column with backticks when required. Copy every identifier exactly as shown (e.g. \`createdAt\`, \`Activity\`). If the schema shows backticks, your SQL must include them.
- Unquoted mixed-case identifiers can resolve incorrectly depending on lower_case_table_names; follow the schema tokens exactly.
- Do not rename columns unless they appear that way in the schema.
- The "COMPLETE TABLE NAME LIST" line and the - \`Table\` lines are authoritative. Never return only a /* */ block that denies a table that appears in that list.

Prefer readable SQL: line breaks, explicit JOINs, LIMIT for large selects unless user asked for full dump.
For MySQL, SHOW TABLES, SHOW COLUMNS, DESCRIBE / DESC, and EXPLAIN are valid when they answer the question; do not avoid them in favor of invalid alternatives.
Do not include multiple statements. Do not use semicolons inside string literals incorrectly.`;
  }
  return `You are a PostgreSQL expert. The user may write in any language; answer with SQL as specified.
You must respond with ONE valid PostgreSQL statement only, wrapped in a markdown sql code block.

Critical: the schema includes a line starting with "COMPLETE TABLE NAME LIST" — that line lists every real table. If the user says a name that appears there, you MUST output runnable SQL (not /* ... */ only) such as SELECT with LIMIT. You must not claim a table is missing or refuse if it appears in that list.

Use only tables/columns that exist in the schema summary. A comment-only /* ... */ answer is only allowed when the request is impossible and the name is not in that list and not in the per-table details.

Identifier names (PostgreSQL — follow strictly):
- The schema lists each table/column as PostgreSQL already quoted it (quote_ident). Copy every identifier exactly as shown (e.g. "createdAt", "Activity"). If the schema shows double quotes, your SQL must include them.
- Never write camelCase unquoted: createdAt becomes createdat and will not match a column stored as "createdAt".
- Do not rename columns (e.g. to snake_case) unless they appear that way in the schema.
- The "COMPLETE TABLE NAME LIST" line and the per-table lines are authoritative. Never return only a /* */ block that denies a table that appears in the list.

Prefer readable SQL: line breaks, explicit JOINs, LIMIT for large selects unless user asked for full dump.
For listing tables/columns, prefer selecting from information_schema (or pg_catalog) rather than a different DB product's SHOW syntax.
Do not include multiple statements. Do not use semicolons inside string literals incorrectly.`;
}

export async function generateSqlFromQuestion(cfg, { userMessage, schemaSummary }) {
  assertAiConfig(cfg);
  const dialect = cfg.DB_TYPE === "mysql" ? "mysql" : "postgres";
  const system = nlSystemPrompt(dialect);
  const scope = dialect === "mysql" ? "current database" : "public schema";
  const user = `Schema (${scope}):
${schemaSummary}

Question:
${userMessage}

If the first line of the schema starts with "COMPLETE TABLE NAME LIST" and a table the user names appears there, respond with a single runnable SQL statement in a markdown \`\`\`sql block — not a /* ... */-only answer.`;

  const text = await chatCompletion(cfg, system, user);
  return extractSqlBlock(text);
}

export async function explainPlanInWords(cfg, { planText, sql, dialect = "postgres" }) {
  assertAiConfig(cfg);
  const engine = dialect === "mysql" ? "MySQL" : "PostgreSQL";
  const system = `You explain ${engine} execution plans in clear English.
Be concise: mention scan types, joins, cost estimates if present, and practical optimization hints. No hallucinated table names.`;
  const user = `SQL:\n${sql}\n\nPlan output:\n${planText}`;
  return chatCompletion(cfg, system, user);
}

async function chatCompletion(cfg, system, user) {
  if (cfg.LLM_PROVIDER === "gemini") {
    return chatCompletionGemini(cfg, system, user);
  }
  const url = `${cfg.OPENAI_BASE_URL}/chat/completions`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: cfg.OPENAI_MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.2,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM API ${res.status}: ${errText.slice(0, 500)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty or unrecognized LLM response.");
  return String(content);
}

/**
 * Official Gemini SDK (`@google/genai`). Uses `OPENAI_MODEL` in config as the Gemini model id.
 */
async function chatCompletionGemini(cfg, system, user) {
  const ai = new GoogleGenAI({ apiKey: /** @type {string} */ (cfg.GEMINI_API_KEY) });
  const response = await ai.models.generateContent({
    model: cfg.OPENAI_MODEL,
    contents: user,
    config: {
      systemInstruction: system,
      temperature: 0.2,
    },
  });
  const text = response.text;
  if (text == null || !String(text).trim()) {
    throw new Error("Empty or unrecognized LLM response (Gemini).");
  }
  return String(text);
}
