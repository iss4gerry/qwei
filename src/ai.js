import { assertAiConfig } from "./config.js";

function extractSqlBlock(text) {
  const fenced = text.match(/```(?:sql)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const lines = text.trim().split("\n");
  const start = lines.findIndex((l) => /^\s*(select|with|insert|update|delete|explain)\b/i.test(l));
  if (start >= 0) {
    return lines.slice(start).join("\n").trim();
  }
  return text.trim();
}

export async function generateSqlFromQuestion(cfg, { userMessage, schemaSummary }) {
  assertAiConfig(cfg);
  const system = `You are a PostgreSQL expert. The user may write in any language; answer with SQL as specified.
You must respond with ONE valid PostgreSQL statement only, wrapped in a markdown sql code block.
Use only tables/columns that exist in the schema summary. If impossible, respond with a comment-only SQL block explaining why: /* ... */

Identifier names (PostgreSQL — follow strictly):
- The schema lists each table/column as PostgreSQL already quoted it (quote_ident). Copy every identifier exactly as shown (e.g. "createdAt", "Activity"). If the schema shows double quotes, your SQL must include them.
- Never write camelCase unquoted: createdAt becomes createdat and will not match a column stored as "createdAt".
- Do not rename columns (e.g. to snake_case) unless they appear that way in the schema.

Prefer readable SQL: line breaks, explicit JOINs, LIMIT for large selects unless user asked for full dump.
Do not include multiple statements. Do not use semicolons inside string literals incorrectly.`;

  const user = `Schema (public):\n${schemaSummary}\n\nQuestion:\n${userMessage}`;

  const text = await chatCompletion(cfg, system, user);
  return extractSqlBlock(text);
}

export async function explainPlanInWords(cfg, { planText, sql }) {
  assertAiConfig(cfg);
  const system = `You explain PostgreSQL execution plans in clear English.
Be concise: mention scan types, joins, cost estimates if present, and practical optimization hints. No hallucinated table names.`;
  const user = `SQL:\n${sql}\n\nPlan output:\n${planText}`;
  return chatCompletion(cfg, system, user);
}

async function chatCompletion(cfg, system, user) {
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
