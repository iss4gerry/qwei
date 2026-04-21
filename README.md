# qwei (sql-terminal-client)

A small PostgreSQL terminal client: run SQL as usual, or prefix a line with `?` to ask in plain language and have an LLM propose a query from a summary of the `public` schema.

You need **Node.js 18+** and a reachable PostgreSQL server. Natural-language mode requires an API key for a service that speaks the **OpenAI Chat Completions** API (official OpenAI or any compatible proxy/self-hosted endpoint).

---

## What to have ready

1. **PostgreSQL** — instance running and a connection string (user, password, host, port, database name).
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
| `DATABASE_URL` | Postgres connection URL; must start with `postgres://` or `postgresql://`. |
| `OPENAI_API_KEY` | Key for the chat API (the wizard prompts for this). |
| `OPENAI_BASE_URL` | Defaults to `https://api.openai.com/v1` if left empty, or set another compatible base URL. |
| `OPENAI_MODEL` | Chat model name, e.g. `gpt-4o-mini`. |
| `DEFAULT_MODE` | `verify` — show NL-generated SQL first, confirm before run. `swift` — run it immediately. |

To configure by hand, copy `.env.example` to `.env` and edit.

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

- Schema context for the LLM comes from Postgres catalogs (identifiers are quoted in the summary when needed) so mixed-case table and column names stay correct.
- This is **not** a full replacement for `psql`; it is aimed at interactive queries plus optional natural-language help.
