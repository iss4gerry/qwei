import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import chalk from 'chalk';
import {
	buildSelectAllFallbackSql,
	fetchPublicTableList,
	fetchSchemaSummary,
	printPublicTablesSummary,
} from './db.js';
import { generateSqlFromQuestion, explainPlanInWords } from './ai.js';
import {
	normalizeSlashCommand,
	printCommandsReference,
	printStartupBanner,
	writeConfirmPromptLine,
	writeLlmNarrative,
	writeProposedSql,
	writeRawPlan,
	writeResultTable,
	writeUserQuestion,
} from './ui.js';
import { writeStartupUwu } from './uwu-cat.js';
import { withBrailleSpinner } from './spinner.js';

const NL_PREFIX = '?';

const write = (s) => output.write(s);

/** First keyword of a statement from NL-generated SQL (avoids e.g. ORDER BY … DESC as “desc” when scanning whole text). */
const RUNNABLE_SQL_START = new Set([
	'select',
	'with',
	'values',
	'insert',
	'replace',
	'update',
	'delete',
	'merge',
	'explain',
	'show',
	'describe',
	'desc',
	'create',
	'drop',
	'alter',
	'truncate',
	'rename',
	'set',
	'use',
	'call',
	'grant',
	'revoke',
	'analyze',
	'check',
	'begin',
	'commit',
	'rollback',
	'savepoint',
	'lock',
	'unlock',
	'prepare',
	'execute',
	'deallocate',
	'load',
	'copy',
	'vacuum',
	'reindex',
	'cluster',
	'comment',
	'do',
	'listen',
	'notify',
	'unlisten',
	'refresh',
	'optimize',
	'repair',
	'purge',
	'start',
	'stop',
	'reset',
	'flush',
	'kill',
	'import',
	'export',
	'reassign',
]);

/**
 * @param {string} s
 */
function isRunnableGeneratedSql(s) {
	const raw = String(s).trim();
	if (!raw) return false;
	const stripped = raw
		.replace(/\/\*[\s\S]*?\*\//g, ' ')
		.replace(/--.*$/gm, ' ')
		.replace(/^\s*#[^\n]*/gm, ' ')
		.trim();
	if (!/\S/.test(stripped)) return false;
	const firstSt =
		stripped
			.split(';')
			.map((p) => p.trim())
			.find((p) => p.length) || '';
	if (!firstSt) return false;
	const m = firstSt.match(/^`?([a-zA-Z_][a-zA-Z0-9_]*)\b/);
	if (!m) return false;
	return RUNNABLE_SQL_START.has(m[1].toLowerCase());
}

/** True when the "SQL" is only comments (e.g. the model returned a block or line comment and no real statement). */
function looksLikeCommentOnlySql(s) {
	const t = String(s).trim();
	if (!t) return true;
	const without = t
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/--[^\n]*/g, '')
		.replace(/^\s*#[^\n]*/gm, '')
		.trim();
	return !without;
}

/**
 * If exactly one current table name appears in the (lowercased) message as a substring, return it; longest names first to reduce ambiguity.
 * Returns null if none or if several distinct tables match (e.g. join requests).
 */
function guessTableNameFromUserMessage(userMessage, tableNames) {
	const m = String(userMessage).toLowerCase();
	const sorted = [...new Set(tableNames.map((n) => String(n)))].sort(
		(a, b) => b.length - a.length,
	);
	const matches = sorted.filter((t) => m.includes(t.toLowerCase()));
	if (matches.length === 0) return null;
	if (matches.length === 1) return matches[0];
	return null;
}

function looksLikeSql(line) {
	return /^\s*(select|with|insert|update|delete|explain|truncate|drop|create|alter|begin|commit|rollback|set|show|\\)/i.test(
		line,
	);
}

/** psql-style list relations: `\dt`, `\dt+`, `\d` (no name). */
function isPsqlListTables(s) {
	const t = s.trim();
	if (/^\\dt\+?\b/i.test(t)) return true;
	if (/^\\d\s*$/i.test(t)) return true;
	return false;
}

export async function runRepl({ db, cfg }) {
	let mode = cfg.DEFAULT_MODE;
	let lastSql = null;
	let lastPlanText = null;
	let schemaCache = null;
	let schemaLoadedAt = 0;
	const SCHEMA_TTL_MS = 5 * 60 * 1000;

	async function ensureSchema() {
		const now = Date.now();
		if (schemaCache && now - schemaLoadedAt < SCHEMA_TTL_MS) return schemaCache;
		schemaCache = await withBrailleSpinner(
			write,
			'Loading schema summary…',
			fetchSchemaSummary(db),
		);
		schemaLoadedAt = now;
		return schemaCache;
	}

	const rl = readline.createInterface({ input, output, terminal: true });

	writeStartupUwu(write, { enabled: Boolean(cfg.uwuEnabled) });
	printStartupBanner(write, {
		mode,
		appName: cfg.APP_NAME,
		dbType: cfg.DB_TYPE,
	});

	while (true) {
		let line;
		try {
			line = await rl.question(
				'  ' + chalk.bold.green('›') + ' ' + chalk.cyan(`${cfg.APP_NAME}> `),
			);
		} catch {
			break;
		}

		const trimmed = normalizeSlashCommand(line.replace(/\s+$/, '').trim());
		if (!trimmed) continue;

		if (
			trimmed === '/q' ||
			trimmed === '/quit' ||
			trimmed === 'exit' ||
			trimmed === 'quit'
		)
			break;

		if (trimmed === '/help' || trimmed === 'help') {
			printCommandsReference(write, mode, cfg.DB_TYPE);
			continue;
		}

		if (trimmed === '/clear' || trimmed === 'clear') {
			write('\x1b[2J\x1b[H');
			continue;
		}

		if (trimmed === '/schema') {
			schemaCache = null;
			await ensureSchema();
			write(
				chalk.gray('  ') +
					chalk.green('✓') +
					chalk.dim(' Schema cache refreshed for the LLM.\n'),
			);
			continue;
		}

		if (trimmed === '/tables' || isPsqlListTables(trimmed)) {
			try {
				write('\n');
				write(chalk.dim('  ' + '─'.repeat(Math.min(44, 44)) + '\n'));
				await printPublicTablesSummary(db, (msg) => write(msg + '\n'));
				write('\n');
			} catch (e) {
				write(chalk.red((e && e.message) || String(e)) + '\n');
			}
			continue;
		}

		if (trimmed === '/mode') {
			mode = mode === 'verify' ? 'swift' : 'verify';
			const label =
				mode === 'verify'
					? 'verify (confirm before run)'
					: 'swift (run immediately)';
			write('\n');
			write(chalk.yellow.bold('  Mode → ') + chalk.white.bold(label) + '\n\n');
			continue;
		}

		if (trimmed === '/plan') {
			if (!lastSql) {
				write(
					chalk.red(
						'  No query to explain yet. Run SQL or a ' +
							NL_PREFIX +
							' natural-language question first.\n',
					),
				);
				continue;
			}
			try {
				const body = stripTrailingSemicolon(lastSql);
				const planSql =
					cfg.DB_TYPE === 'mysql'
						? `EXPLAIN ${body}`
						: `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${body}`;
				const planRes = await withBrailleSpinner(
					write,
					'Running EXPLAIN…',
					db.query(planSql),
				);
				lastPlanText = planRes.rows.map((r) => Object.values(r)[0]).join('\n');
				writeRawPlan(write, lastPlanText);
				const commentary = await withBrailleSpinner(
					write,
					'Summarizing plan with LLM…',
					explainPlanInWords(cfg, {
						planText: lastPlanText,
						sql: lastSql,
						dialect: cfg.DB_TYPE,
					}),
				);
				writeLlmNarrative(write, 'LLM · execution plan', commentary);
			} catch (e) {
				write(chalk.red((e && e.message) || String(e)) + '\n');
			}
			continue;
		}

		if (trimmed.startsWith(NL_PREFIX)) {
			const question = trimmed.slice(NL_PREFIX.length).trim();
			if (!question) {
				write(chalk.dim(`  Type a question after ${NL_PREFIX}\n`));
				continue;
			}
			try {
				writeUserQuestion(write, question);
				const schema = await ensureSchema();

				let generated = await withBrailleSpinner(
					write,
					'Requesting SQL from model…',
					generateSqlFromQuestion(cfg, {
						userMessage: question,
						schemaSummary: schema,
					}),
				);
				let usedTableFallback = false;
				if (!isRunnableGeneratedSql(generated)) {
					const { names } = await fetchPublicTableList(db, { displayMax: 200 });
					const guess = guessTableNameFromUserMessage(question, names);
					if (guess) {
						generated = buildSelectAllFallbackSql(db.dialect, guess);
						usedTableFallback = true;
					}
				}
				writeProposedSql(write, generated);
				if (usedTableFallback) {
					write(
						chalk.dim(
							'  (Model output was not runnable; using SELECT from a table name found in the current database list.)\n',
						),
					);
				}

				if (!isRunnableGeneratedSql(generated)) {
					if (looksLikeCommentOnlySql(generated)) {
						write(
							chalk.yellow(
								'  The model only returned a comment, not executable SQL (often a false “table not in schema”).\n',
							),
						);
						write(
							chalk.dim('  Try ') +
								chalk.cyan('/schema') +
								chalk.dim(' to refresh the cache, or run SQL yourself, e.g. ') +
								chalk.white('SELECT * FROM `users` LIMIT 100;') +
								chalk.dim(' (adjust name to match your table).\n'),
						);
					} else {
						write(chalk.gray('  The LLM did not return runnable SQL.\n'));
					}
					lastSql = null;
					continue;
				}

				let toRun = generated;
				if (mode === 'verify') {
					writeConfirmPromptLine(write);
					const ans = await rl.question(
						chalk.yellow.bold('  Run this SQL? [y/N]: '),
					);
					if (!/^y(es)?$/i.test(ans.trim())) {
						write(chalk.dim('  Cancelled.\n\n'));
						continue;
					}
				}

				await executeAndPrint(db, toRun);
				lastSql = stripTrailingSemicolon(toRun.trim());
			} catch (e) {
				write(chalk.red((e && e.message) || String(e)) + '\n');
			}
			continue;
		}

		if (!looksLikeSql(trimmed)) {
			write(
				chalk.yellow(
					'  Not recognized as SQL. Use ' +
						chalk.bold(NL_PREFIX + ' text') +
						' for natural language, or ' +
						chalk.cyan('/help') +
						'\n',
				),
			);
			continue;
		}

		try {
			await executeAndPrint(db, trimmed);
			lastSql = stripTrailingSemicolon(trimmed.trim());
		} catch (e) {
			write(chalk.red((e && e.message) || String(e)) + '\n');
		}
	}

	write(chalk.dim('\n  Goodbye.\n'));
	rl.close();
}

function stripTrailingSemicolon(s) {
	return s.replace(/;[\s\n]*$/u, '').trim();
}

async function executeAndPrint(db, sql) {
	const res = await db.query(sql.trim());
	if (res.rows?.length) {
		writeResultTable(write, res.rows, res.rowCount);
		return;
	}

	const cmd = String(res.command || '').toUpperCase();
	const isReadLike =
		cmd === 'SELECT' ||
		cmd === 'WITH' ||
		cmd === 'SHOW' ||
		cmd === 'EXPLAIN' ||
		cmd === 'VALUES' ||
		cmd === 'LIST';

	if (isReadLike) {
		write('\n' + chalk.dim('  (0 rows)\n\n'));
		return;
	}

	write(
		'\n' +
			chalk.gray(
				`  ${res.command || 'OK'}${res.rowCount != null ? ` — ${res.rowCount} affected` : ''}\n\n`,
			),
	);
}
