import "./env/invloo";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { db, tables } from "@zadaci/db";
import {
	invlooCallback,
	invlooConnect,
	io,
	lineTotal,
} from "../src/lib/invloo.server";
import {
	cleanup,
	gql,
	makeUser,
	makeWorkspace,
	type TestUser,
} from "./helpers";

// Zadaci's registration with the stand-in, made fresh by this test and gone after it
const forgetRegistration = () =>
	db
		.delete(tables.invloo_client)
		.where(eq(tables.invloo_client.issuer, "https://invloo.test/api/auth"));
await forgetRegistration();
after(async () => {
	await forgetRegistration();
	await cleanup();
});

// "Connect Invloo": sign in to Invloo once, then turn a project's tracked time into a draft
// invoice there. Invloo is a stand-in here (its OAuth endpoints and a real MCP server, in
// process): no request leaves the machine.

const INVLOO = "https://invloo.test";
const seen: { tool: string; args: Record<string, unknown> }[] = [];
const revoked: string[] = [];
let registrations = 0;

/** Invloo's MCP server, answering as whoever holds the access token. */
function mcp(request: Request) {
	if (request.headers.get("authorization") !== "Bearer inv_access")
		return new Response("Unauthorized", { status: 401 });
	const server = new McpServer({ name: "invloo", version: "1.0.0" });
	const tool = <S extends z.ZodRawShape>(
		name: string,
		shape: S,
		answer: (args: z.infer<z.ZodObject<S>>) => unknown,
	) =>
		server.registerTool(name, { inputSchema: shape }, (async (
			args: z.infer<z.ZodObject<S>>,
		) => {
			seen.push({ tool: name, args });
			return {
				content: [{ type: "text", text: JSON.stringify(answer(args)) }],
			};
		}) as never);
	tool("listWorkspaces", {}, () => [
		{ slug: "acme", name: "Acme Ltd", currency: "KES" },
	]);
	tool(
		"listContacts",
		{ workspace: z.string(), query: z.string().optional() },
		() => [{ id: "c1", name: "Big Client" }],
	);
	tool(
		"createDraftInvoice",
		{
			workspace: z.string(),
			contactId: z.string(),
			currency: z.string(),
			lines: z.array(
				z.object({
					description: z.string(),
					quantity: z.number(),
					unitPriceMinor: z.number().int(),
				}),
			),
			idempotencyKey: z.string(),
		},
		() => ({ id: "inv_1", link: `${INVLOO}/i/inv_1` }),
	);
	tool("getInvoice", { workspace: z.string(), invoiceId: z.string() }, (a) => ({
		number: "INV-0012",
		status: "draft",
		total: 450_000,
		currency: "KES",
		dueDate: null,
		link: `${INVLOO}/i/${a.invoiceId}`,
	}));
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	return server.connect(transport).then(() => transport.handleRequest(request));
}

io.fetch = async (input, init) => {
	const request = new Request(input, init);
	const url = new URL(request.url);
	assert.equal(url.origin, INVLOO, `nothing but Invloo is called: ${url}`);
	const form = () => request.text().then((t) => new URLSearchParams(t));
	switch (url.pathname) {
		case "/.well-known/oauth-authorization-server":
			return Response.json({
				issuer: `${INVLOO}/api/auth`,
				authorization_endpoint: `${INVLOO}/api/auth/oauth2/authorize`,
				token_endpoint: `${INVLOO}/api/auth/oauth2/token`,
				registration_endpoint: `${INVLOO}/api/auth/oauth2/register`,
				revocation_endpoint: `${INVLOO}/api/auth/oauth2/revoke`,
				userinfo_endpoint: `${INVLOO}/api/auth/oauth2/userinfo`,
			});
		case "/api/auth/oauth2/register":
			registrations++;
			return Response.json({
				client_id: "zadaci-client",
				client_secret: "zadaci-secret",
			});
		case "/api/auth/oauth2/token": {
			const f = await form();
			assert.equal(f.get("client_secret"), "zadaci-secret");
			assert.equal(f.get("resource"), `${INVLOO}/api/mcp`);
			if (f.get("code") !== "good" || !f.get("code_verifier"))
				return Response.json({ error: "invalid_grant" }, { status: 400 });
			return Response.json({
				access_token: "inv_access",
				refresh_token: "inv_refresh",
				expires_in: 3600,
			});
		}
		case "/api/auth/oauth2/userinfo":
			return Response.json({ email: "me@invloo.test" });
		case "/api/auth/oauth2/revoke":
			revoked.push((await form()).get("token") ?? "");
			return new Response(null, { status: 200 });
		case "/api/mcp":
			return mcp(request);
	}
	return new Response("Not found", { status: 404 });
};

const get = (
	fn: (r: Request) => Promise<Response>,
	user: TestUser,
	path: string,
) =>
	fn(
		new Request(`http://localhost:3000${path}`, {
			headers: { cookie: user.cookie },
		}),
	);
const location = (res: Response) => new URL(res.headers.get("location") ?? "");

test("connect, invoice a project's tracked time as a draft, read its status, disconnect", async () => {
	const owner = await makeUser("invloo-owner");
	const { slug } = await makeWorkspace(owner);

	// not connected yet: Invloo's tools ask you to connect first
	const early = await gql(owner, `{ invlooWorkspaces { slug } }`);
	assert.match(early.errors?.[0]?.message ?? "", /Connect Invloo/);

	// off to Invloo, registered once, with PKCE and Invloo's MCP as the audience
	const go = await get(
		invlooConnect,
		owner,
		"/api/invloo/connect?back=/settings",
	);
	assert.equal(go.status, 302);
	const auth = location(go);
	assert.equal(
		auth.origin + auth.pathname,
		`${INVLOO}/api/auth/oauth2/authorize`,
	);
	assert.equal(auth.searchParams.get("client_id"), "zadaci-client");
	assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
	assert.equal(auth.searchParams.get("resource"), `${INVLOO}/api/mcp`);
	assert.equal(auth.searchParams.get("scope"), "profile email offline_access");
	const state = auth.searchParams.get("state") ?? "";
	await get(invlooConnect, owner, "/api/invloo/connect");
	assert.equal(registrations, 1);

	// someone else can't finish your sign-in with your state
	const stranger = await makeUser("invloo-stranger");
	const stolen = await get(
		invlooCallback,
		stranger,
		`/api/invloo/callback?code=good&state=${encodeURIComponent(state)}`,
	);
	assert.equal(stolen.status, 400);

	const back = await get(
		invlooCallback,
		owner,
		`/api/invloo/callback?code=good&state=${encodeURIComponent(state)}`,
	);
	assert.equal(location(back).pathname, "/settings");
	assert.equal(location(back).searchParams.get("invloo"), "account");

	// the tokens are kept sealed, never in plain text
	const [row] = await db
		.select()
		.from(tables.invloo_account)
		.where(eq(tables.invloo_account.user_id, owner.id));
	assert.ok(
		row &&
			!row.token.includes("inv_access") &&
			!row.refresh_token?.includes("inv_refresh"),
	);
	const [client] = await db.select().from(tables.invloo_client);
	assert.ok(client && !client.client_secret?.includes("zadaci-secret"));

	const me = await gql(
		owner,
		`{ invlooReady invlooAccount { email needsReconnect } }`,
	);
	assert.deepEqual(me.data, {
		invlooReady: true,
		invlooAccount: { email: "me@invloo.test", needsReconnect: false },
	});
	const pick = await gql(
		owner,
		`{ invlooWorkspaces { slug name currency } invlooContacts(workspace: "acme", query: "big") { id name } }`,
	);
	assert.deepEqual(pick.data, {
		invlooWorkspaces: [{ slug: "acme", name: "Acme Ltd", currency: "KES" }],
		invlooContacts: [{ id: "c1", name: "Big Client" }],
	});

	// 1h30 tracked on one task
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { projects { id } members { id isMe } } }`,
			{ s: slug },
		)
	).data?.workspace as {
		projects: { id: string }[];
		members: { id: string; isMe: boolean }[];
	};
	const projectId = ws.projects[0]?.id ?? "";
	const made = await gql(
		owner,
		`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`,
		{
			s: slug,
			i: { projectId, title: "Design the logo" },
		},
	);
	const taskId = (made.data?.createTask as { id: string }).id;
	const started = new Date(Date.now() - 2 * 3600_000);
	await db.insert(tables.time_entry).values({
		task_id: taskId,
		member_id: ws.members.find((m) => m.isMe)?.id ?? "",
		started_at: started,
		ended_at: new Date(started.getTime() + 5400_000),
	});

	const preview = await gql(
		owner,
		`query($s: String!, $p: ID!) { invoicePreview(slug: $s, projectId: $p, by: "task", rateMinor: 300000) { description quantity unitPriceMinor totalMinor } }`,
		{ s: slug, p: projectId },
	);
	assert.deepEqual(preview.data?.invoicePreview, [
		{
			description: "Design the logo",
			quantity: 1.5,
			unitPriceMinor: 300000,
			totalMinor: 450000,
		},
	]);

	const create = await gql(
		owner,
		`mutation($s: String!, $p: ID!) { createInvlooInvoice(slug: $s, projectId: $p, workspace: "acme", contactId: "c1", currency: "kes", by: "person", rateMinor: 300000) { invoiceId link } }`,
		{ s: slug, p: projectId },
	);
	assert.deepEqual(create.data?.createInvlooInvoice, {
		invoiceId: "inv_1",
		link: `${INVLOO}/i/inv_1`,
	});
	// the lines were worked out on the server, money in minor units, as a draft for Invloo to send
	const sent = seen.find((s) => s.tool === "createDraftInvoice")?.args as {
		idempotencyKey: string;
	};
	assert.match(sent.idempotencyKey, /^[0-9a-f]{64}$/);
	assert.deepEqual(sent, {
		workspace: "acme",
		contactId: "c1",
		currency: "KES",
		lines: [
			{ description: "invloo-owner", quantity: 1.5, unitPriceMinor: 300000 },
		],
		idempotencyKey: sent.idempotencyKey,
	});

	// the billed time is gone from the preview, and a second draft is refused, not billed twice
	const after = await gql(
		owner,
		`query($s: String!, $p: ID!) { invoicePreview(slug: $s, projectId: $p, by: "task", rateMinor: 300000) { quantity } }`,
		{ s: slug, p: projectId },
	);
	assert.deepEqual(after.data?.invoicePreview, []);
	const again = await gql(
		owner,
		`mutation($s: String!, $p: ID!) { createInvlooInvoice(slug: $s, projectId: $p, workspace: "acme", contactId: "c1", currency: "KES", by: "task", rateMinor: 300000) { id } }`,
		{ s: slug, p: projectId },
	);
	assert.match(again.errors?.[0]?.message ?? "", /all in a draft/);
	assert.equal(seen.filter((s) => s.tool === "createDraftInvoice").length, 1);

	const linked = await gql(
		owner,
		`query($s: String!) { workspace(slug: $s) { projects { invlooInvoices { number status link hours } } } }`,
		{ s: slug },
	);
	assert.deepEqual(
		(linked.data?.workspace as { projects: { invlooInvoices: unknown[] }[] })
			.projects[0]?.invlooInvoices,
		[
			{
				number: "INV-0012",
				status: "draft",
				link: `${INVLOO}/i/inv_1`,
				hours: 1.5,
			},
		],
	);

	// a bad rate is turned down before Invloo is asked
	const bad = await gql(
		owner,
		`query($s: String!, $p: ID!) { invoicePreview(slug: $s, projectId: $p, by: "task", rateMinor: -5) { quantity } }`,
		{ s: slug, p: projectId },
	);
	assert.match(bad.errors?.[0]?.message ?? "", /rate/);

	// disconnecting revokes both tokens at Invloo and forgets them here
	await gql(owner, `mutation { disconnectInvloo }`);
	assert.deepEqual(revoked, ["inv_refresh", "inv_access"]);
	const gone = await db
		.select()
		.from(tables.invloo_account)
		.where(eq(tables.invloo_account.user_id, owner.id));
	assert.equal(gone.length, 0);
});

test("a line's total rounds once, to the nearest minor unit, as Invloo does", () => {
	assert.equal(lineTotal({ quantity: 0.15, unitPriceMinor: 10 }), 2); // 1.5, not 1.4999…
	assert.equal(lineTotal({ quantity: 13.75, unitPriceMinor: 300000 }), 4125000);
	assert.equal(lineTotal({ quantity: 0.33, unitPriceMinor: 333 }), 110); // 109.89
});
