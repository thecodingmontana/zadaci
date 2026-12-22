import "./env/invloo";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { db, tables } from "@zadaci/db";
import {
	invlooAccount,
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
let refuse = "";
const drafts = new Map<string, string>(); // idempotency key → draft id, as Invloo keeps them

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
	tool("list_workspaces", {}, () => [
		{ slug: "acme", name: "Acme Ltd", currency: "KES" },
	]);
	tool(
		"list_clients",
		{ workspace: z.string(), query: z.string().optional() },
		() => [{ id: "c1", name: "Big Client" }],
	);
	tool(
		"create_draft_invoice",
		{
			workspace: z.string(),
			client_id: z.string(),
			lines: z.array(
				z.object({
					description: z.string(),
					quantity: z.number(),
					unit_price_minor: z.number().int(),
				}),
			),
			source: z.object({ app: z.string(), url: z.string(), label: z.string() }),
			idempotency_key: z.string(),
		},
		(args) => {
			// Invloo's own refusal, as a tool error
			if (refuse) throw new Error(refuse);
			const id = drafts.get(args.idempotency_key) ?? `inv_${drafts.size + 1}`;
			drafts.set(args.idempotency_key, id);
			return { id, link: `${INVLOO}/i/${id}` };
		},
	);
	tool(
		"get_invoice",
		{ workspace: z.string(), invoice_id: z.string() },
		(a) => ({
			number: "INV-0012",
			status: "draft",
			total: 450_000,
			currency: "KES",
			dueDate: null,
			link: `${INVLOO}/i/${a.invoice_id}`,
		}),
	);
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	return server.connect(transport).then(() => transport.handleRequest(request));
}

let refuseRegistration = false;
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
			if (refuseRegistration) return new Response(null, { status: 403 });
			registrations++;
			return Response.json({
				client_id: "zadaci-client",
				client_secret: "zadaci-secret",
			});
		case "/api/auth/oauth2/token": {
			const f = await form();
			assert.equal(f.get("client_secret"), "zadaci-secret");
			assert.equal(f.get("resource"), `${INVLOO}/api/mcp`);
			// a renewal that keeps the refresh token: no new one sent (RFC 6749 §6)
			if (f.get("grant_type") === "refresh_token")
				return f.get("refresh_token") === "inv_refresh"
					? Response.json({ access_token: "inv_access", expires_in: 3600 })
					: Response.json({ error: "invalid_grant" }, { status: 400 });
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

	// Invloo turns Zadaci away: back to Settings with "couldn't connect", not a bare 500
	refuseRegistration = true;
	const refused = await get(
		invlooConnect,
		owner,
		"/api/invloo/connect?back=/settings",
	);
	refuseRegistration = false;
	assert.equal(refused.status, 302);
	assert.equal(location(refused).pathname, "/settings");
	assert.equal(location(refused).searchParams.get("invloo"), "failed");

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
			`query($s: String!) { workspace(slug: $s) { projects { id title } members { id isMe } } }`,
			{ s: slug },
		)
	).data?.workspace as {
		projects: { id: string; title: string }[];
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

	const P = { s: slug, p: projectId };
	const billing = (fields: string) =>
		gql(
			owner,
			`query($s: String!, $p: ID!) { projectBilling(slug: $s, projectId: $p) { ${fields} } }`,
			P,
		).then((r) => r.data?.projectBilling as Record<string, unknown>);
	const link = (rateMinor: number) =>
		gql(
			owner,
			`mutation($s: String!, $p: ID!, $r: Int!) { setProjectBilling(slug: $s, projectId: $p, workspace: "acme", contactId: "c1", contactName: "Big Client", currency: "kes", rateMinor: $r) { currency rateMinor } }`,
			{ ...P, r: rateMinor },
		);
	const make = () =>
		gql(
			owner,
			`mutation($s: String!, $p: ID!) { createInvlooInvoice(slug: $s, projectId: $p) { invoiceId link totalMinor hours } }`,
			P,
		);

	// nothing offered until the project is linked to an Invloo client
	assert.deepEqual(await billing("setup { currency } ready { label }"), {
		setup: null,
		ready: null,
	});
	assert.match(
		(await make()).errors?.[0]?.message ?? "",
		/Invloo client first/,
	);
	// a bad rate is turned down
	assert.match((await link(-5)).errors?.[0]?.message ?? "", /rate/);
	assert.deepEqual((await link(300000)).data?.setProjectBilling, {
		currency: "KES",
		rateMinor: 300000,
	});

	assert.deepEqual(
		await billing(
			"ready { label totalMinor currency lines { description quantity unitPriceMinor totalMinor } }",
		),
		{
			ready: {
				label: "1.5 h",
				totalMinor: 450000,
				currency: "KES",
				lines: [
					{
						description: "Design the logo",
						quantity: 1.5,
						unitPriceMinor: 300000,
						totalMinor: 450000,
					},
				],
			},
		},
	);

	// Invloo's refusal reaches the person in Invloo's words, and nothing is recorded
	refuse = "Your Invloo role can't create invoices. Ask an owner or admin.";
	assert.equal((await make()).errors?.[0]?.message, refuse);
	refuse = "";

	assert.deepEqual((await make()).data?.createInvlooInvoice, {
		invoiceId: "inv_1",
		link: `${INVLOO}/i/inv_1`,
		totalMinor: 450000,
		hours: 1.5,
	});
	// one line per task, worked out on the server, linked back to the project, as a draft
	const sent = seen.filter((s) => s.tool === "create_draft_invoice").at(-1)
		?.args as { idempotency_key: string };
	assert.match(sent.idempotency_key, /^[0-9a-f]{64}$/);
	assert.deepEqual(sent, {
		workspace: "acme",
		client_id: "c1",
		lines: [
			{
				description: "Design the logo",
				quantity: 1.5,
				unit_price_minor: 300000,
			},
		],
		source: {
			app: "zadaci",
			url: `http://localhost:3000/w/${slug}/p/${projectId}`,
			label: ws.projects[0]?.title,
		},
		idempotency_key: sent.idempotency_key,
	});

	// billed time isn't offered again, and a second draft is refused, not billed twice
	assert.deepEqual(
		await billing(
			"ready { label } alreadyInvoicedMinor invoices { number status link hours totalMinor }",
		),
		{
			ready: null,
			alreadyInvoicedMinor: 450000,
			invoices: [
				{
					number: "INV-0012",
					status: "draft",
					link: `${INVLOO}/i/inv_1`,
					hours: 1.5,
					totalMinor: 450000,
				},
			],
		},
	);
	assert.match((await make()).errors?.[0]?.message ?? "", /all in a draft/);
	assert.equal(
		seen.filter((s) => s.tool === "create_draft_invoice").length,
		2, // the refused one and the real one
	);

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

test("the app connects Invloo through zadaci://invloo, as the signed-in person", async () => {
	const phone = await makeUser("invloo-phone");
	const url = new URL(
		(await gql(phone, `{ invlooConnectUrl }`)).data?.invlooConnectUrl as string,
	);
	const state = url.searchParams.get("state") ?? "";
	// the app's browser has no Zadaci session: the callback hands the code back to the app
	const res = await invlooCallback(
		new Request(
			`http://localhost:3000/api/invloo/callback?code=good&state=${encodeURIComponent(state)}`,
		),
	);
	const to = location(res);
	assert.equal(`${to.protocol}//${to.host}`, "zadaci://invloo");
	assert.equal(to.searchParams.get("code"), "good");
	const finish = (u: TestUser) =>
		gql(
			u,
			`mutation($c: String, $s: String!) { finishInvlooConnect(code: $c, state: $s) }`,
			{ c: "good", s: to.searchParams.get("state") },
		).then((r) => r.data?.finishInvlooConnect);
	// only the person who started it can finish it
	assert.equal(await finish(await makeUser("invloo-other")), "expired");
	assert.equal(await finish(phone), "account");
	const me = await gql(phone, `{ invlooAccount { email } }`);
	assert.deepEqual(me.data, { invlooAccount: { email: "me@invloo.test" } });
});

test("one draft per click at a time, short tasks wait, big totals fit, renewals keep the refresh token", async () => {
	const owner = await makeUser("invloo-big");
	const { slug } = await makeWorkspace(owner);
	const url = new URL(
		(await gql(owner, `{ invlooConnectUrl }`)).data?.invlooConnectUrl as string,
	);
	const done = await gql(
		owner,
		`mutation($s: String!) { finishInvlooConnect(code: "good", state: $s) }`,
		{ s: url.searchParams.get("state") },
	);
	assert.equal(done.data?.finishInvlooConnect, "account");

	// the access token ran out: renewed, and the saved refresh token kept for next time
	const expire = () =>
		db
			.update(tables.invloo_account)
			.set({ expires_at: new Date(Date.now() - 1000) })
			.where(eq(tables.invloo_account.user_id, owner.id));
	await expire();
	assert.equal((await invlooAccount(owner.id))?.token, "inv_access");
	await expire();
	assert.equal((await invlooAccount(owner.id))?.token, "inv_access");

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
	const member = ws.members.find((m) => m.isMe)?.id ?? "";
	const task = async (title: string, seconds: number) => {
		const made = await gql(
			owner,
			`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`,
			{ s: slug, i: { projectId, title } },
		);
		const started = new Date(Date.now() - seconds * 1000 - 60_000);
		const [entry] = await db
			.insert(tables.time_entry)
			.values({
				task_id: (made.data?.createTask as { id: string }).id,
				member_id: member,
				started_at: started,
				ended_at: new Date(started.getTime() + seconds * 1000),
			})
			.returning();
		return entry.id;
	};
	await task("Build the whole site", 22 * 3600);
	const short = await task("Fix a typo", 10);

	const P = { s: slug, p: projectId };
	await gql(
		owner,
		`mutation($s: String!, $p: ID!) { setProjectBilling(slug: $s, projectId: $p, workspace: "acme", contactId: "c1", contactName: "Big Client", currency: "KES", rateMinor: 100000000) { rateMinor } }`,
		P,
	);
	// 22 h × KES 1M an hour: past a 32-bit integer, still exact
	const ready = await gql(
		owner,
		`query($s: String!, $p: ID!) { projectBilling(slug: $s, projectId: $p) { ready { totalMinor lines { description totalMinor } } } }`,
		P,
	);
	assert.deepEqual(ready.data?.projectBilling, {
		ready: {
			totalMinor: 2_200_000_000,
			lines: [
				{ description: "Build the whole site", totalMinor: 2_200_000_000 },
			],
		},
	});

	// two clicks at once: one draft, and the other finds nothing left
	const before = seen.filter((x) => x.tool === "create_draft_invoice").length;
	const make = () =>
		gql(
			owner,
			`mutation($s: String!, $p: ID!) { createInvlooInvoice(slug: $s, projectId: $p) { totalMinor } }`,
			P,
		);
	const both = await Promise.all([make(), make()]);
	assert.deepEqual(
		both
			.map((r) => r.data?.createInvlooInvoice ?? r.errors?.[0]?.message)
			.sort(),
		[
			{ totalMinor: 2_200_000_000 },
			"Nothing left to bill: it's all in a draft already",
		].sort(),
	);
	assert.equal(
		seen.filter((x) => x.tool === "create_draft_invoice").length - before,
		1,
	);
	// the 10-second task made no line, so it isn't marked billed
	const billed = await db
		.select()
		.from(tables.project_invoice_entry)
		.where(eq(tables.project_invoice_entry.time_entry_id, short));
	assert.equal(billed.length, 0);
});
