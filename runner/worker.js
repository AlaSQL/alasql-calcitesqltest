/**
 * Runs Calcite test scripts, one per job, against its own AlaSQL instance (the worker is reused for many files).
 * Each !use opens its connection fresh: the databases of runner/connections.js, in a new AlaSQL state.
 *
 * The worker keeps no results: it checks one statement at a time, counts it, keeps the few failures it prints
 * (the first of each kind, and a share of the rest) and with --debug appends the others to results/debug.jsonl
 * in small batches. It sends a heartbeat before each statement (for the main thread's timeout and memory watch)
 * and its counts and printed failures when the file is done.
 *
 * Every statement goes to AlaSQL as written.
 */
import fs from "fs";
import path from "path";
import { parseScript } from "./quidem.js";
import { readOutput, check } from "./compare.js";
import { open } from "./connections.js";
import { heapStats } from "bun:jsc";

const alasql = require(process.env.ALASQL ? path.resolve(process.env.ALASQL) : "alasql");
alasql.options.modifier = "RECORDSET"; // the column list, also for columns that are NULL in every row
// Calcite folds names that are not quoted (to upper case); AlaSQL with casesensitive off folds them to lower case
alasql.options.casesensitive = false;

const message = e => String(e && e.message !== undefined ? e.message : e).replace(/\s+/g, " ").trim() || "no error message";

// ---- AlaSQL state --------------------------------------------------------------------------------------------

function resetAll() {
	alasql.useid = "alasql";
	for (const id of Object.keys(alasql.databases)) if (id !== "alasql" && id !== "dbo") delete alasql.databases[id];
	const db = alasql.databases.alasql;
	db.tables = {};
	db.views = {};
	db.triggers = {};
	db.indices = {};
	db.sqlCache = {};
	db.astCache = {};
	alasql.tables = db.tables;
	alasql.sets = {};
	alasql.vars = {};
}

function exec(sql) {
	try {
		const res = alasql(sql);
		if (res && Array.isArray(res.data) && Array.isArray(res.columns)) {
			let cols = res.columns.map(c => c.columnid);
			if (!cols.length && res.data.length) cols = Object.keys(res.data[0]);
			return { columns: cols, rows: res.data.map(r => (Array.isArray(r) ? r : cols.map(c => r[c]))) };
		}
		if (Array.isArray(res)) return { columns: res.length ? Object.keys(res[0]) : [], rows: res.map(r => Object.values(r)) };
		return { count: typeof res === "number" ? res : null };
	} catch (e) {
		return { error: message(e) };
	}
}

// Calcite's !if conditions: the old decorrelator is the one in use; the fixed.calciteNNNN bug flags are false
function condition(cond) {
	const c = cond.trim();
	if (c === "true" || c === "use_old_decorr") return true;
	if (/^not\.fixed\./.test(c)) return true;
	return false;
}

// ---- what a report prints ------------------------------------------------------------------------------------

const trunc = (s, n) => (n > 1 && s.length > n ? s.slice(0, n - 1) + "…" : s);
const oneLine = s => s.replace(/\s+/g, " ").trim();
const kindOf = c =>
	c.why
		.replace(/Parse error[\s\S]*/, "Parse error")
		.replace(/(rows? (?:\d+ )?differs?|expected \d+ (?:rows|columns), got)[\s\S]*/, "$1")
		.replace(/\(In [\s\S]*$/, "")
		.replace(/\[[^\]]*\]/g, "[]")
		.replace(/\((?:[^()]|\([^()]*\))*\)/g, "()")
		.replace(/^((?:[^:]*:){2})[\s\S]*$/, "$1")
		.replace(/'[^']*'|"[^"]*"/g, "")
		.replace(/[^a-z]/gi, "")
		.slice(0, 60);
const seenKinds = new Set();
let failuresSeen = 0;

// ---- one script ----------------------------------------------------------------------------------------------

function runFile(job) {
	const items = parseScript(fs.readFileSync(job.test, "utf8"));
	const counts = { pass: 0, fail: 0, unread: 0 };
	const printed = [];
	const noConnection = new Set();
	let debugLines = [];
	const flushDebug = () => {
		if (debugLines.length) fs.appendFileSync(job.options.debugPath, debugLines.join("\n") + "\n");
		debugLines = [];
	};
	function record(c) {
		counts[c.status]++;
		if (job.options.debug && (c.status !== "pass" || c.ms > 1000)) {
			debugLines.push(JSON.stringify({ file: job.file, ...c }));
			if (debugLines.length >= 200) flushDebug();
		}
		if (c.status !== "fail") return;
		const kind = kindOf(c);
		const curious = job.options.curious > 0 && failuresSeen++ % Math.max(1, Math.round(1 / job.options.curious)) === 0;
		if (job.options.printAllErrors || !seenKinds.has(kind) || curious) {
			seenKinds.add(kind);
			printed.push("```sql\n" + trunc(oneLine(c.sql), job.options.trunc) + "\n\nline " + c.line + " => " + trunc(c.why, job.options.trunc) + "\n```\n");
		}
	}

	const state = { format: "csv", connection: null, available: true };
	let serial = 0;

	function statement(it) {
		// a statement on a connection the runner does not have is not run
		if (!state.available) {
			if (it.cmd === "ok" || it.cmd === "error" || it.cmd === "update") counts.unread++;
			return;
		}
		const seq = ++serial;
		if (job.skip && job.skip.includes(seq)) {
			if (seq === job.skip[job.skip.length - 1]) record({ line: it.line, sql: it.sql, status: "fail", why: "stopped: " + (job.stopReason || "timeout") });
			return;
		}
		self.postMessage({ s: seq, l: it.line, c: [counts.pass, counts.fail, counts.unread] });
		const t0 = performance.now();
		const got = exec(it.sql);
		const ms = Math.round(performance.now() - t0);
		if (job.quietUntil && seq < job.quietUntil) return;
		// only !ok, !error and !update are checks; !plan, !type, !explain and a statement without a command run
		// without one
		if (it.cmd !== "ok" && it.cmd !== "error" && it.cmd !== "update") return;
		const base = { line: it.line, sql: it.sql, ms };
		let c;
		if (it.cmd === "error") c = got.error ? { ...base, status: "pass" } : { ...base, status: "fail", why: "expected an error (" + oneLine(it.output.join(" ")).slice(0, 100) + "), got " + (got.rows ? got.rows.length + " rows" : "success") };
		else if (it.cmd === "update") c = got.error ? { ...base, status: "fail", why: "error: " + got.error } : { ...base, status: "pass" };
		else {
			const exp = readOutput(it.output, state.format);
			if (exp.kind === "unread") c = { ...base, status: "unread", why: exp.why };
			else {
				const v = check(exp, got, it.sql);
				c = { ...base, status: v.ok ? "pass" : "fail", why: v.why || "" };
				if (!v.ok && job.options.debug) {
					c.expected = exp.kind === "rows" ? { columns: exp.columns, rows: exp.rows.slice(0, 10) } : exp;
					c.got = got.error ? { error: got.error } : got.rows ? got.rows.slice(0, 10) : got.count;
				}
			}
		}
		record(c);
	}

	function run(list) {
		for (const it of list) {
			switch (it.kind) {
				case "use":
					resetAll();
					state.connection = it.name;
					try {
						state.available = open(alasql, it.name);
					} catch (e) {
						state.available = false;
					}
					if (!state.available) noConnection.add(it.name);
					break;
				case "set":
					if (it.name === "outputformat") state.format = it.value;
					break;
				case "if":
					if (condition(it.cond)) run(it.body);
					break;
				case "sql":
					statement(it);
					break;
			}
		}
	}

	run(items);
	flushDebug();
	return { counts, printed: printed.join("\n"), noConnection: [...noConnection] };
}

// ---- messages ------------------------------------------------------------------------------------------------

self.addEventListener("message", ev => {
	const job = ev.data;
	resetAll();
	let out;
	try {
		out = runFile(job);
	} catch (e) {
		out = { crashed: message(e), counts: { pass: 0, fail: 0, unread: 0 }, printed: "" };
	}
	resetAll();
	Bun.gc(true);
	self.postMessage({ done: true, file: job.file, ...out, heapMB: Math.round(heapStats().heapSize / 1048576) });
});
