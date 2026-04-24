# qwei (sql-terminal-client)

A small terminal client for **PostgreSQL** or **MySQL** / **MariaDB**: run SQL as usual, or prefix a line with `?` to ask in plain language and have an LLM propose a query from a **schema summary** (Postgres: `public`; MySQL: the current database).

---

## How to set up (wizard)

**Requirements:** [Node.js 20+](https://nodejs.org/) and a running database (connection URL and credentials at hand).

```bash
cd sql-terminal-client
npm install
npm run setup
```

`npm run setup` is an interactive wizard: it writes `.env` in the project root. It asks for **database type** and **URL**, then **LLM provider** (OpenAI / Ollama / any `…/v1/chat/completions` base URL, or **Google Gemini** via the official SDK), and **model name** and **default `?` mode** (verify vs swift). You can re-run the wizard any time to change options.

```bash
npm start
```

This checks the database connection, then opens the REPL. The default prompt is **qwei** (override with `APP_NAME` in `.env`).

**Manual .env** — if you prefer not to use the wizard, copy [`.env.example`](./.env.example) to `.env` and fill in the variables; see the table in [Environment reference](#environment-reference) below.

---

## What to have ready (before you run the wizard)

1. **PostgreSQL or MySQL (or MariaDB)** — a valid `DATABASE_URL` (for MySQL, `mysql://` or `mariadb://`; you can set `DB_TYPE=mysql` or let the app infer the engine from the URL).
2. **For natural language (`? …`)** — an API key and model, **or** skip LLM questions and edit `.env` later if you only want raw SQL.
3. **LLM choice** (when asked): use **OpenAI-style HTTP** (OpenAI, Ollama, vLLM, or Gemini’s [OpenAI-compatibility](https://ai.google.dev/gemini-api/docs/openai) URL), or **Gemini (official [@google/genai](https://www.npmjs.com/package/@google/genai) SDK** + [AI Studio](https://aistudio.google.com/apikey) key. The wizard’s Gemini path defaults the model to **`gemini-3-flash-preview`**.

---

## Environment reference

| Variable | Description |
|----------|-------------|
| `DB_TYPE` | `postgres` (default) or `mysql`. If unset, the URL scheme is used. |
| `DATABASE_URL` | `postgres(ql)://…` or `mysql://` / `mariadb://…`. |
| `LLM_PROVIDER` | `openai` (HTTP chat/completions) or `gemini` (SDK). Defaults to `openai` if omitted (existing setups keep working). |
| **If `openai`:** `OPENAI_API_KEY`, `OPENAI_BASE_URL` (e.g. `https://api.openai.com/v1` or Ollama’s `http://127.0.0.1:11434/v1`), `OPENAI_MODEL` | Same as a typical “OpenAI-compatible” client. For Gemini **without** the SDK, you can also point `OPENAI_BASE_URL` to `https://generativelanguage.googleapis.com/v1beta/openai` and use a model such as `gemini-2.0-flash`. |
| **If `gemini`:** `GEMINI_API_KEY`, `OPENAI_MODEL` | The SDK key (same as AI Studio). Default model if unset: **`gemini-3-flash-preview`**. You may put the key in `OPENAI_API_KEY` instead; it is also accepted. |
| `DEFAULT_MODE` | `verify` — show NL SQL first, then confirm. `swift` — run immediately. |

### Gemini: SDK vs OpenAI-compatible HTTP

| Goal | `LLM_PROVIDER` | How |
|--------|------------------|-----|
| Official **@google/genai** (`generateContent`) | `gemini` | `GEMINI_API_KEY=…` — default `OPENAI_MODEL` is `gemini-3-flash-preview` if you omit it. |
| Same as above but **no SDK**; treat Gemini like another OpenAI URL | `openai` (default) | `OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`, `OPENAI_API_KEY=…` (or `GEMINI_API_KEY` if `OPENAI` is empty), `OPENAI_MODEL=gemini-2.0-flash`. |

---

## Inside the REPL

- Type **SQL** directly (e.g. `SELECT …`).
- Lines starting with **`?`** — natural language; the LLM proposes SQL using the current database schema.
- **`/help`** — built-in commands (`/tables`, `/schema`, `/clear`, `/mode`, `/plan`, `/q`, etc.).
- **`/mode`** — switch verify ↔ swift without editing `.env`.
- **`/schema`** — refresh the cached schema summary for the LLM.
- **`/tables`** or psql-style **`\dt`**, **`\d`** — short list of relations in your database.

Optional `.env` flags: `NO_UWU=1` hides the small ASCII cat on startup; `APP_NAME` changes the title and prompt text.

---

## Notes

- Schema text for the LLM uses **Postgres** `quote_ident` when using PostgreSQL, and **backtick**-style names when using MySQL, so mixed-case identifiers stay clear for the model.
- This is **not** a full replacement for `psql` or the `mysql` CLI; it is aimed at interactive queries plus optional natural-language help.
