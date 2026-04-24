# qwei (sql-terminal-client)

A small terminal client for **PostgreSQL** or **MySQL** / **MariaDB**: run SQL as usual, or prefix a line with `?` to ask in plain language and have an LLM propose a query from a **schema summary** (Postgres: `public`; MySQL: the current database).

You need **Node.js 18+** and a reachable database server. Natural-language mode requires a key for a service that implements the **OpenAI Chat Completions** shape (`/v1/chat/completions` or the same path under a custom base), including **OpenAI**, **Ollama**, **vLLM**, and **Google Gemini** (see below).

---

## What to have ready

1. **PostgreSQL or MySQL (or MariaDB)** — instance running and a valid connection URL. For MySQL, use `mysql://` or `mariadb://` and set `DB_TYPE=mysql` (or rely on the URL: the app infers the engine from the scheme when `DB_TYPE` is omitted).
2. **LLM API key** — only used when you use natural language (`? …`). The `npm run setup` wizard asks for it. If you only want raw SQL, create `.env` yourself with at least `DATABASE_URL` (copy from `.env.example`) and fill in the URL; you do not need `OPENAI_API_KEY` until you use `?`.
3. **(Optional)** Base URL and model name if you are not using the default OpenAI endpoint.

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

Main variables:

| Variable | Description |
|----------|-------------|
| `DB_TYPE` | `postgres` (default) or `mysql`. If unset, the URL scheme is used (`mysql://` → MySQL, `postgres://` → PostgreSQL). |
| `DATABASE_URL` | `postgres(ql)://...` for Postgres, or `mysql://` / `mariadb://...` for MySQL. |
| `OPENAI_API_KEY` | Key for the chat API (the wizard prompts for this). You can also use **`GEMINI_API_KEY`**; if `OPENAI_API_KEY` is unset, that value is used (see Gemini below). |
| `OPENAI_BASE_URL` | Defaults to `https://api.openai.com/v1` (OpenAI), or, if you only set `GEMINI_API_KEY`, to Google’s **OpenAI-compatible** Gemini base (see below). You may set **`GEMINI_BASE_URL`** instead; it is treated like `OPENAI_BASE_URL` when the latter is empty. |
| `OPENAI_MODEL` | Model id your provider expects, e.g. `gpt-4o-mini` or `gemini-2.0-flash` for the Gemini base. |
| `DEFAULT_MODE` | `verify` — show NL-generated SQL first, confirm before run. `swift` — run it immediately. |

To configure by hand, copy `.env.example` to `.env` and edit.

### Google Gemini (API)

There is no separate code path: Google exposes an [OpenAI-compatible](https://ai.google.dev/gemini-api/docs/openai) chat endpoint. The app will call it the same way as OpenAI.

1. Create a key in [Google AI Studio](https://aistudio.google.com/apikey).
2. In `.env`, either set `OPENAI_API_KEY` to that key, or set `GEMINI_API_KEY` and leave `OPENAI_API_KEY` empty.
3. Set **`OPENAI_BASE_URL`** to `https://generativelanguage.googleapis.com/v1beta/openai` (or omit it if you use **only** `GEMINI_API_KEY` — the app defaults the base to that URL in that case).
4. Set **`OPENAI_MODEL`** to a model your key can use, e.g. `gemini-2.0-flash` (check the current model list in the Gemini / OpenAI compatibility docs).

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
