// One MCP call from a fresh process, like the first request on a new Vercel instance.
// Started by hot-paths.ts with TOKEN and SLUG; prints JSON timings.
const t0 = performance.now();
const { mcpResponse } = await import("../src/lib/mcp.server");
const t1 = performance.now();
const res = await mcpResponse(
	new Request("http://localhost:3000/api/mcp", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": "2025-06-18",
			authorization: `Bearer ${process.env.TOKEN}`,
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: {
				name: "listTasks",
				arguments: { workspace: process.env.SLUG, limit: 25 },
			},
		}),
	}),
);
await res.text();
const t2 = performance.now();
if (res.status !== 200) throw new Error(`mcp ${res.status}`);
console.log(JSON.stringify({ importMs: t1 - t0, firstCallMs: t2 - t1 }));
process.exit(0);
