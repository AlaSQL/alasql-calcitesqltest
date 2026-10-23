# alasql-calcitesqltest

The Apache Calcite SQL tests (`core/src/test/resources/sql` of the Calcite source, Quidem scripts) run against [AlaSQL](https://github.com/AlaSQL/alasql). It is the companion of [alasql-sqllogictest](https://github.com/AlaSQL/alasql-sqllogictest), [alasql-nistsqltest](https://github.com/AlaSQL/alasql-nistsqltest), [alasql-pgsqltest](https://github.com/AlaSQL/alasql-pgsqltest), [alasql-mysqltest](https://github.com/AlaSQL/alasql-mysqltest) and alasql-duckdbsqltest: the same kind of runner with a pool of workers, a Markdown report written as it goes, sampled failures, and every failure as JSON with `--debug`.

```sh
bun install
yarn test           # writes results/output.md
```

## Commands

| Command | What it does |
|---|---|
| `yarn test [flags]` | Runs `runner/run.js` and writes the report to `results/output.md`; flags go to the runner, for example `yarn test --debug` |
| `yarn triage` | Groups the statements of the last `--debug` run that did not pass by kind, the largest first |
| `yarn fetch --force` | Downloads the scripts again from the Calcite source at the commit in `runner/fetch.js` (`--commit=<sha>` for another); the files are already in the repository |

| Flag | |
|---|---|
| `--only-run=FILE[,FILE]` | Run exactly these scripts, for example `--only-run=calcite/sql/agg.iq` |
| `--include=REGEX`, `--exclude=REGEX` | Filter the scripts by name |
| `--concurrency=N` | Number of workers (default: half the cores) |
| `--timeout=20` | Seconds one statement may take. A statement that takes longer counts as failed, and the script is run again without it |
| `--fileTimeout=120` | Seconds one script may take; the rest of a script that takes longer is not run |
| `--workerMB=1024` | A worker whose heap is larger than this after a script is replaced by a new one |
| `--maxMB=<a quarter of the memory>` | When the process uses more, the statement that has run longest is stopped like a statement over `--timeout` |
| `--debug` | Also write every statement that did not pass, with the SQL, the expected and the actual result, to `results/debug.jsonl` (replaced on every run, not committed) |
| `--printAllErrors` | Print every failure instead of a sample |
| `--curiousErrorprinting=0.01` | Share of repeated failures printed besides the first of each kind (the first is always printed) |
| `--truncSQLStatement=300` | Cut printed SQL after this many characters |

`ALASQL=path/to/alasql.fs.js yarn test` tests another build (for example a local `dist/`); by default the npm package.

## How it runs

Calcite's SQL tests are [Quidem](https://github.com/julianhyde/quidem) scripts: each statement is followed by its expected output and a command that says what to do with it (`!ok`: the rows must be these, `!error`: it must fail, `!update`: it must run). `!use` opens a connection with its schema, and `!set outputformat` chooses how rows are printed.

1. **One script at a time per worker, one statement at a time.** The worker keeps no results: it counts each statement as it checks it, keeps the few failures it prints (the first of each kind, and a share of the rest), and with `--debug` appends the others to `results/debug.jsonl` as it goes. The main thread gets the counts and the printed text when a script is done and keeps only the totals.
2. **Connections.** Calcite defines its connections in Java test code. `runner/connections.js` creates them as AlaSQL databases, with Calcite's data: `scott` (`EMP`, `DEPT`, `BONUS`, `SALGRADE`) and its variants (`scott-mysql`, `scott-babel`, ...), `post` (`EMP`, `DEPT`, `EMPS`, `TICKER`, ...) with `hr` and its variants (`mysqlfunc`, `post-big-query`, ...), `hr` (`emps`, `depts`, `dependents`, `locations`) and `blank`. Each `!use` starts a fresh AlaSQL state. The statements on the other connections (`foodmart`, `catchall`, `bookstore`, `orinoco`, `seq`, `geo`, `aux`, `steelwheels`) are not run; the report counts them as not checked.
3. **Commands.** `!ok`, `!error` and `!update` are checks. `!plan`, `!explain`, `!type` and `!verify` compare Calcite's own plans and types; their statements run but are not checks. `!if` blocks run where Calcite's flag is on: `use_old_decorr` is, `use_new_decorr` and the `fixed.calciteNNNN` bug flags are not.
4. **Checks.** Rows as Quidem prints them in the `mysql` format (an empty cell is a NULL or an empty text) or the `csv` format; the `oracle` format is not read. Numbers are compared as numbers, booleans without case, and the rows in any order unless the statement has `ORDER BY`, as Quidem compares them. Column names are not compared.

Every statement goes to AlaSQL as written. The runner sets AlaSQL's `casesensitive: false`, because Calcite folds names that are not quoted (to upper case).

## Licence

The files in `calcite/` are part of Apache Calcite, distributed under the Apache License 2.0 in `calcite/LICENSE` with the notices in `calcite/NOTICE`. They are unchanged; `calcite/SOURCE` names the commit they come from. The data in `runner/connections.js` is copied from Calcite's test code (`CalciteAssert.java`, `HrSchema.java`) and the SCOTT data its outputs show. The runner is MIT licensed.
