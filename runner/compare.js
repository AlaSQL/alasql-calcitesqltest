/**
 * Reads the expected output of a Calcite test (Quidem's mysql or csv format) and compares AlaSQL's result with it.
 *
 *   readOutput(lines, format) -> {kind: "rows", columns, rows} | {kind: "none"} | {kind: "unread", why}
 *   check(expected, got, sql) -> {ok: true} | {ok: false, why}
 *
 * In the mysql format a NULL and an empty text both print as an empty cell, so they compare equal. Booleans
 * print as TRUE and FALSE (compared without case), dates as 2001-01-01, and numbers are equal when they are the
 * same number (800.00 is 800) or round to the digits Calcite printed. Without ORDER BY the rows may come in any
 * order, as Quidem compares them.
 */

const pad = n => String(n).padStart(2, "0");

// a JavaScript value as Calcite prints it in the mysql format
export function calciteText(v, top = true) {
	if (v === null || v === undefined) return top ? "" : "null";
	if (v === true) return "true";
	if (v === false) return "false";
	if (typeof v === "number") return Number.isNaN(v) ? "NaN" : v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : String(v);
	if (typeof v === "bigint") return String(v);
	if (v instanceof Date) {
		if (isNaN(v)) return "Invalid Date";
		const d = `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
		const time = `${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`;
		return time === "00:00:00" ? d : `${d} ${time}`;
	}
	if (Array.isArray(v)) return "[" + v.map(x => calciteText(x, false)).join(", ") + "]";
	if (typeof v === "object") return "{" + Object.values(v).map(x => calciteText(x, false)).join(", ") + "}";
	return String(v);
}

const isSeparator = l => /^\+[-+]*\+$/.test(l.trim());
const cells = l => {
	const t = l.trim();
	return t.slice(1, t.endsWith("|") ? -1 : undefined).split("|").map(c => c.trim());
};

export function readOutput(lines, format) {
	const ls = lines.filter(l => l.trim() !== "");
	if (!ls.length) return { kind: "none" };
	if (format === "csv") {
		const split = l => l.split(", ").map(c => c.trim());
		const columns = split(ls[0]);
		const rows = ls.slice(1).map(split);
		if (rows.some(r => r.length !== columns.length)) return { kind: "unread", why: "csv rows the runner cannot cut into columns" };
		return { kind: "rows", columns, rows };
	}
	if (format !== "mysql") return { kind: "unread", why: `output format ${format}` };
	// +---+ / | header | / +---+ / | rows | ... / +---+ / (n rows)
	const seps = ls.map((l, k) => (isSeparator(l) ? k : -1)).filter(k => k >= 0);
	if (seps.length < 2 || seps[0] !== 0) return { kind: "unread", why: "output that is not a table: " + ls[0].slice(0, 60) };
	const columns = cells(ls[1]);
	const end = seps.length >= 3 ? seps[2] : seps[1];
	const rows = seps.length >= 3 ? ls.slice(seps[1] + 1, end).map(cells) : [];
	const count = /^\((\d+) rows?\)$/.exec((ls[end + 1] || "").trim());
	if (rows.some(r => r.length !== columns.length)) return { kind: "unread", why: "rows the runner cannot cut into columns (a value with |)" };
	if (count && Number(count[1]) !== rows.length) return { kind: "unread", why: "a table whose rows do not match its row count (values over several lines)" };
	return { kind: "rows", columns, rows };
}

const NUM = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
function same(exp, got) {
	if (exp === got) return true;
	if (exp.toLowerCase() === got.toLowerCase() && /^(true|false|null)$/i.test(exp)) return true;
	if (NUM.test(exp) && NUM.test(got)) {
		const a = Number(exp);
		const b = Number(got);
		if (a === b) return true;
		const digits = exp.replace(/[eE].*/, "").replace(/[-+.]/g, "").replace(/^0+/, "").length;
		if (digits > 0 && digits < 17 && Number(b.toPrecision(digits)) === a) return true;
	}
	return false;
}
const show = row => row.map(v => (v === "" ? "''" : v)).join(" | ");
const key = r => r.map(v => (NUM.test(v) ? String(Number(v)) : v.toLowerCase())).join("\u0001");
const byKey = (x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0);

export function check(expected, got, sql) {
	if (got.error) return { ok: false, why: "error: " + got.error };
	if (expected.kind === "none") return { ok: true };
	if (!got.rows) return { ok: false, why: `expected ${expected.rows.length} rows, got ${got.count !== null && got.count !== undefined ? "the count " + got.count : "no result set"}` };
	let ours = got.rows.map(r => r.map(v => calciteText(v)));
	let theirs = expected.rows;
	if (ours.length !== theirs.length) return { ok: false, why: `expected ${theirs.length} rows, got ${ours.length}` };
	const width = expected.columns.length;
	if (ours.length && ours[0].length !== width) return { ok: false, why: `expected ${width} columns, got ${ours[0].length}` };
	const rowsSame = (a, b) => a.length === b.length && a.every((v, k) => same(b[k], v));
	const firstDiff = (a, b) => a.findIndex((r, k) => !rowsSame(r, b[k]));
	if (!/\bORDER\s+BY\b/i.test(sql)) {
		ours = [...ours].sort(byKey);
		theirs = [...theirs].sort(byKey);
		const d = firstDiff(ours, theirs);
		return d < 0 ? { ok: true } : { ok: false, why: `rows differ (in any order): expected ${show(theirs[d])}, got ${show(ours[d])}` };
	}
	const d = firstDiff(ours, theirs);
	return d < 0 ? { ok: true } : { ok: false, why: `row ${d + 1} differs: expected ${show(theirs[d])}, got ${show(ours[d])}` };
}
