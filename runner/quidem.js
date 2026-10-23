/**
 * Reads a Calcite test script (core/src/test/resources/sql/*.iq) in the Quidem format: SQL statements, each
 * followed by its expected output and a command that says what to do with it.
 *
 *   parseScript(text) -> items:
 *     {kind: "sql", sql, output: [lines], cmd: "ok"|"error"|"update"|..., line}   a statement and its first output
 *     {kind: "more", output, cmd, line}     more output of the statement before (a !plan, !type, ... block)
 *     {kind: "use", name, line}             !use <connection>
 *     {kind: "set", name, value, line}      !set outputformat mysql, ...
 *     {kind: "if", cond, body: items, line} !if (cond) { ... !}
 *
 * A statement ends with a line that ends in ";". The lines after it, up to the next "!command" line, are the
 * output that command checks. Lines starting with # are comments.
 */

const OUTPUT_COMMANDS = new Set(["ok", "error", "update", "plan", "type", "explain", "verify", "convert", "substitution"]);

export function parseScript(text) {
	const lines = text.split("\n");
	let i = 0;

	function readItems(inIf) {
		const items = [];
		let buf = [];
		let bufLine = 0;
		while (i < lines.length) {
			const raw = lines[i];
			const lineNo = i + 1;
			i++;
			const t = raw.trim();
			const cmd = /^!(\w+|\})\s*(.*)$/.exec(t);
			if (!cmd) {
				// comments and blank lines before a statement are not part of it
				if (!buf.length && (t === "" || t.startsWith("#"))) continue;
				if (!buf.length) bufLine = lineNo;
				buf.push(raw);
				continue;
			}
			const [, name, rest] = cmd;
			if (name === "}") {
				if (inIf) return items;
				continue;
			}
			if (OUTPUT_COMMANDS.has(name)) {
				// the statement (up to the first line that ends in ";") and its output; without a statement the
				// lines are more output for the statement before
				const end = buf.findIndex(l => /;\s*$/.test(l));
				if (end >= 0) items.push({ kind: "sql", sql: buf.slice(0, end + 1).join("\n").replace(/;\s*$/, ""), output: buf.slice(end + 1), cmd: name, line: bufLine });
				else items.push({ kind: "more", output: buf, cmd: name, line: lineNo });
				buf = [];
				continue;
			}
			if (buf.length) {
				// a statement without a command after it: run it, nothing to compare
				items.push({ kind: "sql", sql: buf.join("\n").replace(/;\s*$/, ""), output: [], cmd: null, line: bufLine });
				buf = [];
			}
			if (name === "use") items.push({ kind: "use", name: rest.trim(), line: lineNo });
			else if (name === "set") {
				const [k, ...v] = rest.trim().split(/\s+/);
				items.push({ kind: "set", name: k, value: v.join(" "), line: lineNo });
			} else if (name === "if") {
				const cond = (/^\((.*)\)\s*\{?\s*$/.exec(rest) || [, rest])[1].trim();
				items.push({ kind: "if", cond, body: readItems(true), line: lineNo });
			} else items.push({ kind: "cmd", name, args: rest, line: lineNo });
		}
		return items;
	}
	return readItems(false);
}
