/**
 * The connections the Calcite tests open with !use, as AlaSQL databases. Calcite defines them in Java test
 * code (Apache License 2.0); the data below is copied from there:
 *
 *   scott   the SCOTT schema (EMP, DEPT, BONUS, SALGRADE) of net.hydromatic:scott-data-hsqldb, as Calcite's
 *           outputs print it (core/src/test/resources/sql/conditions.iq has all of EMP)
 *   post    CalciteAssert.SchemaSpec.POST (testkit/src/main/java/org/apache/calcite/test/CalciteAssert.java)
 *   hr      HrSchema (testkit/src/main/java/org/apache/calcite/test/schemata/hr/HrSchema.java)
 *   blank   an empty schema
 *
 * open(alasql, name) creates the connection's databases in a fresh AlaSQL and makes its schema the default.
 * It returns false for a connection the runner does not have (foodmart, catchall, bookstore, ...): the
 * statements that use it are not run.
 */

const SCOTT = [
	"CREATE DATABASE scott",
	"USE scott",
	"CREATE TABLE dept (deptno TINYINT, dname VARCHAR(14), loc VARCHAR(13))",
	"INSERT INTO dept VALUES (10, 'ACCOUNTING', 'NEW YORK'), (20, 'RESEARCH', 'DALLAS'), (30, 'SALES', 'CHICAGO'), (40, 'OPERATIONS', 'BOSTON')",
	"CREATE TABLE emp (empno SMALLINT, ename VARCHAR(10), job VARCHAR(9), mgr SMALLINT, hiredate DATE, sal DECIMAL(7, 2), comm DECIMAL(7, 2), deptno TINYINT)",
	`INSERT INTO emp VALUES
		(7369, 'SMITH', 'CLERK', 7902, '1980-12-17', 800.00, NULL, 20),
		(7499, 'ALLEN', 'SALESMAN', 7698, '1981-02-20', 1600.00, 300.00, 30),
		(7521, 'WARD', 'SALESMAN', 7698, '1981-02-22', 1250.00, 500.00, 30),
		(7566, 'JONES', 'MANAGER', 7839, '1981-02-04', 2975.00, NULL, 20),
		(7654, 'MARTIN', 'SALESMAN', 7698, '1981-09-28', 1250.00, 1400.00, 30),
		(7698, 'BLAKE', 'MANAGER', 7839, '1981-01-05', 2850.00, NULL, 30),
		(7782, 'CLARK', 'MANAGER', 7839, '1981-06-09', 2450.00, NULL, 10),
		(7788, 'SCOTT', 'ANALYST', 7566, '1987-04-19', 3000.00, NULL, 20),
		(7839, 'KING', 'PRESIDENT', NULL, '1981-11-17', 5000.00, NULL, 10),
		(7844, 'TURNER', 'SALESMAN', 7698, '1981-09-08', 1500.00, 0.00, 30),
		(7876, 'ADAMS', 'CLERK', 7788, '1987-05-23', 1100.00, NULL, 20),
		(7900, 'JAMES', 'CLERK', 7698, '1981-12-03', 950.00, NULL, 30),
		(7902, 'FORD', 'ANALYST', 7566, '1981-12-03', 3000.00, NULL, 20),
		(7934, 'MILLER', 'CLERK', 7782, '1982-01-23', 1300.00, NULL, 10)`,
	"CREATE TABLE bonus (ename VARCHAR(10), job VARCHAR(9), sal DECIMAL(7, 2), comm DECIMAL(7, 2))",
	"CREATE TABLE salgrade (grade INTEGER, losal INTEGER, hisal INTEGER)",
	"INSERT INTO salgrade VALUES (1, 700, 1200), (2, 1201, 1400), (3, 1401, 2000), (4, 2001, 3000), (5, 3001, 9999)",
];

const HR = alasql => {
	alasql("CREATE DATABASE hr");
	alasql("USE hr");
	alasql("CREATE TABLE emps (empid INT, deptno INT, name VARCHAR, salary REAL, commission INT)");
	const emps = [
		[100, 10, "Bill", 10000, 1000],
		[200, 20, "Eric", 8000, 500],
		[150, 10, "Sebastian", 7000, null],
		[110, 10, "Theodore", 11500, 250],
	];
	for (const e of emps) alasql("INSERT INTO emps VALUES (?, ?, ?, ?, ?)", e);
	const emp = k => ({ empid: emps[k][0], deptno: emps[k][1], name: emps[k][2], salary: emps[k][3], commission: emps[k][4] });
	// employees is a list of rows and location a row (x, y), as in the Java objects
	alasql("CREATE TABLE depts (deptno INT, name VARCHAR, employees JSON, location JSON)");
	alasql("INSERT INTO depts VALUES (?, ?, ?, ?)", [10, "Sales", [emp(0), emp(2)], { x: -122, y: 38 }]);
	alasql("INSERT INTO depts VALUES (?, ?, ?, ?)", [30, "Marketing", [], { x: 0, y: 52 }]);
	alasql("INSERT INTO depts VALUES (?, ?, ?, ?)", [40, "HR", [emp(1)], null]);
	alasql("CREATE TABLE dependents (empid INT, name VARCHAR)");
	alasql("INSERT INTO dependents VALUES (10, 'Michael'), (10, 'Jane')");
	alasql("CREATE TABLE locations (empid INT, name VARCHAR)");
	alasql("INSERT INTO locations VALUES (10, 'San Francisco'), (20, 'San Diego')");
};

const POST = [
	"CREATE DATABASE post",
	"USE post",
	"CREATE TABLE emp (ename VARCHAR, deptno INTEGER, gender CHAR(1))",
	"INSERT INTO emp VALUES ('Jane', 10, 'F'), ('Bob', 10, 'M'), ('Eric', 20, 'M'), ('Susan', 30, 'F'), ('Alice', 30, 'F'), ('Adam', 50, 'M'), ('Eve', 50, 'F'), ('Grace', 60, 'F'), ('Wilma', NULL, 'F')",
	"CREATE TABLE dept (deptno INTEGER, dname VARCHAR)",
	"INSERT INTO dept VALUES (10, 'Sales'), (20, 'Marketing'), (30, 'Engineering'), (40, 'Empty')",
	"CREATE VIEW dept30 AS SELECT * FROM dept WHERE deptno = 30",
	"CREATE TABLE emps (empno INTEGER, name VARCHAR, deptno INTEGER, gender CHAR(1), city VARCHAR(20), empid INTEGER, age INTEGER, slacker BOOLEAN, manager BOOLEAN, joinedat DATE)",
	`INSERT INTO emps VALUES
		(100, 'Fred', 10, NULL, NULL, 40, 25, TRUE, FALSE, '1996-08-03'),
		(110, 'Eric', 20, 'M', 'San Francisco', 3, 80, NULL, FALSE, '2001-01-01'),
		(110, 'John', 40, 'M', 'Vancouver', 2, NULL, FALSE, TRUE, '2002-05-03'),
		(120, 'Wilma', 20, 'F', NULL, 1, 5, NULL, TRUE, '2005-09-07'),
		(130, 'Alice', 40, 'F', 'Vancouver', 2, NULL, FALSE, TRUE, '2007-01-01')`,
	"CREATE TABLE ticker (symbol VARCHAR, tstamp VARCHAR, price INTEGER)",
	"INSERT INTO ticker VALUES " +
		[12, 17, 19, 21, 25, 12, 15, 20, 24, 25, 19, 15, 25, 25, 14, 12, 14, 24, 23, 22].map((p, k) => `('ACME', '2017-12-${String(k + 1).padStart(2, "0")}', ${p})`).join(", "),
	"CREATE TABLE emps_date_time (empno INTEGER, name VARCHAR, deptno INTEGER, gender CHAR(1), city VARCHAR(20), empid INTEGER, age INTEGER, slacker BOOLEAN, manager BOOLEAN, joinedat DATE, joinetime TIME, joinetimestamp TIMESTAMP)",
	`INSERT INTO emps_date_time VALUES
		(100, 'Fred', 10, NULL, NULL, 40, 25, TRUE, FALSE, '1996-08-03', '16:22:34', '1996-08-03 16:22:34'),
		(110, 'Eric', 20, 'M', 'San Francisco', 3, 80, NULL, FALSE, '2001-01-01', '12:20:00', '2001-01-01 12:20:00'),
		(110, 'John', 40, 'M', 'Vancouver', 2, NULL, FALSE, TRUE, '2002-05-03', '13:12:14', '2002-05-03 13:12:14'),
		(120, 'Wilma', 20, 'F', NULL, 1, 5, NULL, TRUE, '2005-09-07', '06:02:04', '2005-09-07 06:02:04'),
		(130, 'Alice', 40, 'F', 'Vancouver', 2, NULL, FALSE, TRUE, '2007-01-01', '23:09:59', '2007-01-01 23:09:59')`,
];

// the connections: which databases, and the default one
const CONNECTIONS = {
	scott: ["scott"],
	"scott-spark": ["scott"],
	"scott-checked-rounding-half-up": ["scott"],
	"scott-negative-scale": ["scott"],
	"scott-negative-scale-rounding-half-up": ["scott"],
	"scott-lenient": ["scott"],
	"scott-babel": ["scott"],
	"scott-mysql": ["scott"],
	"scott-oracle": ["scott"],
	"scott-mssql": ["scott"],
	jdbc_scott: ["scott"],
	hr: ["hr"],
	"hr-presto": ["hr"],
	// Calcite's REGULAR config: hr and post (and a small foodmart the runner does not have)
	post: ["hr", "post"],
	"post-postgresql": ["hr", "post"],
	"post-big-query": ["hr", "post"],
	mysqlfunc: ["hr", "post"],
	sparkfunc: ["hr", "post"],
	oraclefunc: ["post", "hr"],
	mssqlfunc: ["post", "hr"],
	blank: [],
};

export function open(alasql, name) {
	const dbs = CONNECTIONS[name];
	if (!dbs) return false;
	for (const db of dbs) {
		if (db === "scott") SCOTT.forEach(s => alasql(s));
		else if (db === "post") POST.forEach(s => alasql(s));
		else if (db === "hr") HR(alasql);
	}
	// the last database created is the default schema
	if (!dbs.length) {
		alasql("CREATE DATABASE blank");
		alasql("USE blank");
	}
	return true;
}
