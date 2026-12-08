// Benchmark for the slowest endpoint (/api/mcp) and the data the slowest page waits on (the
// tasks page's Tasks query), in-process against the test database.
// Run: node --env-file=<test env> --import tsx bench/hot-paths.ts (BENCH_RTT=2 adds 2 ms per statement)
// Prints median and p95 per request and the SQL statements each request sends. Locally the
// database answers in well under a millisecond; in production every statement is a network round
// trip, so the statement count matters as much as the time.
import { execFileSync } from "node:child_process";
import { print } from "graphql";
import { TASKS } from "@zadaci/shared/graphql/operations";
import { eq } from "drizzle-orm";
import { db, driver, tables } from "@zadaci/db";
import { mcpResponse } from "../src/lib/mcp.server";
import { connectAgent } from "../tests/agent";
import { cleanup, gql, makeUser, makeWorkspace } from "../tests/helpers";

const TASK_COUNT = Number(process.env.BENCH_TASKS ?? 200);
const RUNS = Number(process.env.BENCH_RUNS ?? 200);

// count statements (drizzle calls driver.unsafe for each one) and, with BENCH_RTT=<ms>, add a
// network round trip to each, as production pays between the function and the database
const RTT = Number(process.env.BENCH_RTT ?? 0);
let statements = 0;
const unsafe = driver.unsafe.bind(driver);
driver.unsafe = ((...a: Parameters<typeof unsafe>) => {
	statements++;
	const query = unsafe(...a);
	if (!RTT) return query;
	// postgres.js queries are lazy thenables: delay the answer, not the query object
	const then = query.then.bind(query);
	// oxlint-disable-next-line unicorn/no-thenable -- wrapping the thenable postgres.js already is
	query.then = ((ok, fail) =>
		then(
			(rows) => new Promise((r) => setTimeout(() => r(rows), RTT)),
			undefined,
		).then(ok, fail)) as typeof query.then;
	return query;
}) as typeof driver.unsafe;

let rpcId = 0;
const mcp = async (token: string, method: string, params: object = {}) => {
	const res = await mcpResponse(
		new Request("http://localhost:3000/api/mcp", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				"mcp-protocol-version": "2025-06-18",
				authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
		}),
	);
	if (res.status !== 200) throw new Error(`mcp ${res.status}`);
	return res.json() as Promise<{ result?: unknown; error?: unknown }>;
};

// untimed and uncounted before each call: MCP allows 120 calls a minute per person
let reset = async () => {};
async function measure(name: string, once: () => Promise<unknown>) {
	for (let i = 0; i < 20; i++) {
		await reset();
		await once(); // warm up: JIT, connections, caches
	}
	const times: number[] = [];
	let counted = 0;
	for (let i = 0; i < RUNS; i++) {
		await reset();
		const before = statements;
		const t = performance.now();
		await once();
		times.push(performance.now() - t);
		counted += statements - before;
	}
	times.sort((a, b) => a - b);
	const at = (q: number) =>
		times[Math.min(times.length - 1, Math.floor(q * times.length))] ?? 0;
	console.log(
		`${name.padEnd(28)} median ${at(0.5).toFixed(2).padStart(7)} ms   p95 ${at(0.95).toFixed(2).padStart(7)} ms   sql/request ${(counted / RUNS).toFixed(1)}`,
	);
}

const owner = await makeUser("bench", false);
const { slug } = await makeWorkspace(owner);
const project = (
	await gql(
		owner,
		`query($s: String!) { workspace(slug: $s) { projects { id } } }`,
		{ s: slug },
	)
).data?.workspace.projects[0].id;
const CREATE = `mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`;
for (let i = 0; i < TASK_COUNT; i++)
	await gql(owner, CREATE, {
		s: slug,
		i: {
			projectId: project,
			title: `Task ${i}`,
			labels: ["design"],
			dueDate: "2026-12-20",
		},
	});
const { token } = await connectAgent(owner.cookie);
reset = async () => {
	await db
		.delete(tables.rateLimit)
		.where(eq(tables.rateLimit.key, `mcp:${owner.id}`));
};

// the same answers before and after: check them once
const listed = (await mcp(token, "tools/list")) as {
	result: { tools: unknown[] };
};
const called = (await mcp(token, "tools/call", {
	name: "listTasks",
	arguments: { workspace: slug, limit: 25 },
})) as { result: { content: { text: string }[] } };
const page = await gql(owner, print(TASKS), { slug });
console.log(
	`seeded ${TASK_COUNT} tasks; tools ${listed.result.tools.length}; listTasks total ${JSON.parse(called.result.content[0]?.text ?? "{}").total}; Tasks query rows ${page.data?.workspace.tasks.length}\n`,
);

await measure("mcp tools/list", () => mcp(token, "tools/list"));
await measure("mcp tools/call listTasks", () =>
	mcp(token, "tools/call", {
		name: "listTasks",
		arguments: { workspace: slug, limit: 25 },
	}),
);
// cold: a fresh process per call (module load is via tsx here, so only firstCallMs compares to production)
const cold: number[] = [];
for (let i = 0; i < 7; i++) {
	await reset();
	const out = execFileSync(
		process.execPath,
		[...process.execArgv, "bench/cold-call.ts"],
		{
			env: { ...process.env, TOKEN: token, SLUG: slug },
		},
	).toString();
	cold.push(JSON.parse(out.trim().split("\n").at(-1) ?? "{}").firstCallMs);
}
cold.sort((a, b) => a - b);
console.log(
	`${"mcp cold first call".padEnd(28)} median ${(cold[3] ?? 0).toFixed(2).padStart(7)} ms   (7 fresh processes)`,
);
reset = async () => {};
await measure("graphql Tasks (tasks page)", () =>
	gql(owner, print(TASKS), { slug }),
);

await cleanup();
