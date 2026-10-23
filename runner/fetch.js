/**
 * Downloads the Apache Calcite SQL tests (core/src/test/resources/sql of the Calcite source) at a fixed commit into calcite/:
 *
 *   calcite/sql/      the Quidem scripts (*.iq)
 *   calcite/LICENSE, calcite/NOTICE, calcite/SOURCE (the commit)
 *
 * The Calcite repository is large, so only that folder is fetched (a sparse, shallow git clone). The files are used
 * as Calcite has them: the runner never edits a file. The tables of the connections the scripts use (scott, post,
 * hr) are in runner/connections.js.
 *
 *   bun run runner/fetch.js [--force] [--commit=<sha>]
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const commitArg = process.argv.find(a => a.startsWith("--commit="));
const commit = commitArg ? commitArg.split("=")[1] : "20baf40333f95ae587baec07cfebe7f0e40c0b5f"; // main, 2026-10-23
const target = path.join(root, "calcite");

if (fs.existsSync(path.join(target, "sql")) && !process.argv.includes("--force")) {
	console.log("calcite/ is already there (use --force to fetch it again)");
	process.exit(0);
}

const git = (args, cwd) => {
	const r = Bun.spawnSync(["git", ...args], { cwd, stderr: "pipe" });
	if (r.exitCode !== 0) throw new Error("git " + args.join(" ") + " failed: " + r.stderr.toString());
};

const tmp = fs.mkdtempSync(path.join(root, ".fetch-"));
try {
	console.log(`Fetching apache/calcite@${commit} (core/src/test/resources/sql only)`);
	git(["init", "-q"], tmp);
	git(["remote", "add", "origin", "https://github.com/apache/calcite.git"], tmp);
	git(["sparse-checkout", "set", "--no-cone", "/core/src/test/resources/sql/", "/LICENSE", "/NOTICE"], tmp);
	git(["fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit], tmp);
	git(["checkout", "-q", "FETCH_HEAD"], tmp);
	fs.rmSync(target, { recursive: true, force: true });
	fs.mkdirSync(target);
	fs.cpSync(path.join(tmp, "core", "src", "test", "resources", "sql"), path.join(target, "sql"), { recursive: true });
	for (const f of ["LICENSE", "NOTICE"]) fs.copyFileSync(path.join(tmp, f), path.join(target, f));
	fs.writeFileSync(path.join(target, "SOURCE"), `apache/calcite@${commit}\n`);
} finally {
	fs.rmSync(tmp, { recursive: true, force: true });
}
const count = d => fs.readdirSync(d, { recursive: true }).filter(f => /\.iq$/.test(f)).length;
console.log(`calcite/ ready: ${count(path.join(target, "sql"))} scripts in sql/`);
