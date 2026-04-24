# qwei (sql-terminal-client)

A small terminal client for **PostgreSQL** or **MySQL** / **MariaDB**: run SQL as usual, or prefix a line with `?` to ask in plain language and have an LLM propose a query from a **schema summary** (Postgres: `public`; MySQL: the current database).

You need **Node.js 20+** and a reachable database server. Natural language (`? …`) is configured in `.env`. Run `npm run setup` to choose the LLM provider, or set variables by hand (see the table below).

---

## What to have ready

1. **PostgreSQL or MySQL (or MariaDB)** — instance running and a valid connection URL. For MySQL, use `mysql://` or `mariadb://` and set `DB_TYPE=mysql` (or rely on the URL: the app infers the engine from the scheme when `DB_TYPE` is omitted).
2. **For `?` mode** — an API key and model, depending on whether you use **Google Gemini (official JS SDK)** or any **OpenAI-style HTTP** provider (OpenAI, Ollama, vLLM, or Gemini’s [OpenAI-compatibility](https://ai.google.dev/gemini-api/docs/openai) layer).
3. If you only want **raw SQL** (no `?`), you can create `.env` with at least `DATABASE_URL` and skip LLM settings until you need them.

---

## Install

```bash
cd sql-terminal-client
npm install
```

## First-time configuration

Run the wizard; it writes `.env` in the project root:

```bash
npm run setup
```

The wizard first asks for the **LLM provider**:

- **OpenAI, Ollama, or any OpenAI-compatible base URL** — the app uses `fetch` to `…/v1/chat/completions` (you set `OPENAI_BASE_URL` and an API key).
- **Google Gemini (official @google/genai SDK)** — no custom URL: you set a [Google AI Studio](https://aistudio.google.com/apikey) key and a Gemini model id. This matches Google’s [documented](https://www.npmjs.com/package/@google/genai) `GoogleGenAI` + `models.generateContent` flow.

| Variable | Description |
|----------|-------------|
| `DB_TYPE` | `postgres` (default) or `mysql`. If unset, the URL scheme is used. |
| `DATABASE_URL` | `postgres(ql)://…` or `mysql://` / `mariadb://…`. |
| `LLM_PROVIDER` | `openai` (HTTP chat/completions) or `gemini` (SDK). Defaults to `openai` if omitted (existing setups keep working). |
| **If `openai`:** `OPENAI_API_KEY`, `OPENAI_BASE_URL` (e.g. `https://api.openai.com/v1` or Ollama’s `http://127.0.0.1:11434/v1`), `OPENAI_MODEL` | Same as a typical “OpenAI-compatible” client. For Gemini **without** the SDK, you can also point `OPENAI_BASE_URL` to `https://generativelanguage.googleapis.com/v1beta/openai` and use a model such as `gemini-2.0-flash`. |
| **If `gemini`:** `GEMINI_API_KEY`, `OPENAI_MODEL` | The SDK key (same as AI Studio). Default model if unset: **`gemini-3-flash-preview`**. You may put the key in `OPENAI_API_KEY` instead; it is also accepted. |
| `DEFAULT_MODE` | `verify` — show NL SQL first, then confirm. `swift` — run immediately. |

To configure by hand, copy `.env.example` to `.env` and edit.

### Gemini: SDK vs OpenAI-compatible HTTP

| Goal | `LLM_PROVIDER` | How |
|--------|------------------|-----|
| Official **@google/genai** (`generateContent`) | `gemini` | `GEMINI_API_KEY=…` — default `OPENAI_MODEL` is `gemini-3-flash-preview` if you omit it. |
| Same as above but **no SDK**; treat Gemini like another OpenAI URL | `openai` (default) | `OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`, `OPENAI_API_KEY=…` (or `GEMINI_API_KEY` if `OPENAI` is empty), `OPENAI_MODEL=gemini-2.0-flash`. |

---

## Run

```bash
npm start
```

The app checks the database connection, then opens a REPL. The default prompt label is **qwei** (override with `APP_NAME` in `.env`).

---

## Inside the REPL

- Type **SQL** directly (e.g. `SELECT …`).
- Lines starting with **`?`** — natural language; the LLM proposes SQL using the `public` schema.
- **`/help`** — built-in commands (`/tables`, `/schema`, `/clear`, `/mode`, `/plan`, `/q`, etc.).
- **`/mode`** — switch verify ↔ swift without editing `.env`.
- **`/schema`** — refresh the cached schema summary for the LLM.
- **`/tables`** or psql-style **`\dt`**, **`\d`** — short list of relations in `public`.

Optional `.env` flags: `NO_UWU=1` hides the small ASCII cat on startup; `APP_NAME` changes the title and prompt text.

---

## Notes

- Schema text for the LLM uses **Postgres** `quote_ident` when using PostgreSQL, and **backtick**-style names when using MySQL, so mixed-case identifiers stay clear for the model.
- This is **not** a full replacement for `psql` or the `mysql` CLI; it is aimed at interactive queries plus optional natural-language help.
