import assert from "node:assert/strict";
import { after, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { mcpResponse } from "../src/lib/mcp.server";
import { call, connectAgent, refresh } from "./agent";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

// AI agents use Zadaci through /api/mcp as the person who connected them: their role, their name.
let id = 0;
async function rpc(
	token: string | null,
	method: string,
	params: Record<string, unknown> = {},
) {
	const res = await mcpResponse(
		new Request("http://localhost:3000/api/mcp", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				"mcp-protocol-version": "2025-06-18",
				...(token ? { authorization: `Bearer ${token}` } : {}),
			},
			body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
		}),
	);
	return {
		status: res.status,
		headers: res.headers,
		body: res.status === 200 ? await res.json() : null,
	};
}
const callTool = async (
	token: string,
	name: string,
	args: Record<string, unknown>,
) => {
	const { body } = await rpc(token, "tools/call", { name, arguments: args });
	const result = body?.result as {
		content: { text: string }[];
		isError?: boolean;
	};
	return {
		isError: !!result?.isError,
		data: JSON.parse(result?.content?.[0]?.text ?? "null"),
	};
};

test("mcp: without a valid sign-in an agent gets pointed to it, and a forged token gets nothing", async () => {
	const none = await rpc(null, "tools/list");
	assert.equal(none.status, 401);
	assert.match(
		none.headers.get("www-authenticate") ?? "",
		/resource_metadata=".*\/\.well-known\/oauth-protected-resource"/,
	);

	const me = await makeUser("forger", false);
	const { token } = await connectAgent(me.cookie);
	const [h, p, s] = token.split(".");
	const claims = JSON.parse(Buffer.from(p ?? "", "base64url").toString());
	const forged = Buffer.from(
		JSON.stringify({ ...claims, sub: "someone-else" }),
	).toString("base64url");
	assert.equal(
		(await rpc(`${h}.${forged}.${s}`, "tools/list")).status,
		401,
		"a changed token fails its signature",
	);
	assert.equal((await rpc("not.a.token", "tools/list")).status, 401);
});

test("mcp: an agent works as the person, with their role, and its changes are simply theirs", async () => {
	const owner = await makeUser("mcp-owner", false);
	const guest = await makeUser("mcp-guest", false);
	const { slug, inviteCode } = await makeWorkspace(owner);
	await gql(
		owner,
		`mutation($s: String!, $e: [String!]!) { inviteMembers(slug: $s, emails: $e, role: "guest") { id } }`,
		{ s: slug, e: [guest.email] },
	);
	await join(guest, inviteCode);
	const ownerAgent = (await connectAgent(owner.cookie)).token;
	const guestAgent = (await connectAgent(guest.cookie)).token;

	// on connecting, the agent learns what Zadaci is and who made it
	const hello = await rpc(ownerAgent, "initialize", {
		protocolVersion: "2025-06-18",
		capabilities: {},
		clientInfo: { name: "t", version: "1" },
	});
	assert.ok(
		hello.body?.result?.serverInfo?.icons?.[0]?.src?.endsWith(
			"/android-chrome-512x512.png",
		),
		"it shows Zadaci's logo",
	);
	assert.equal(hello.body?.result?.serverInfo?.title, "Zadaci");
	assert.match(
		hello.body?.result?.instructions ?? "",
		/collaborative project and task manager[\s\S]*codewithmontana/,
	);

	const tools = (await rpc(ownerAgent, "tools/list")).body?.result?.tools as {
		name: string;
		inputSchema: { required?: string[] };
	}[];
	assert.ok(tools.some((t) => t.name === "listWorkspaces"));
	assert.ok(
		tools
			.find((t) => t.name === "createTask")
			?.inputSchema.required?.includes("workspace"),
		"tools take a workspace",
	);

	const spaces = await callTool(ownerAgent, "listWorkspaces", {});
	assert.ok(
		(spaces.data.data.workspaces as { slug: string }[]).some(
			(w) => w.slug === slug,
		),
	);

	const projects = await callTool(ownerAgent, "listProjects", {
		workspace: slug,
	});
	const projectId = projects.data.projects?.[0]?.id ?? projects.data[0]?.id;
	assert.ok(projectId, JSON.stringify(projects.data));
	const made = await callTool(ownerAgent, "createTask", {
		workspace: slug,
		projectId,
		title: "Wire up the MCP server",
	});
	assert.equal(made.isError, false, JSON.stringify(made.data));
	const [task] = await db
		.select({ id: tables.task.id })
		.from(tables.task)
		.where(
			and(
				eq(tables.task.project_id, projectId),
				eq(tables.task.name, "Wire up the MCP server"),
			),
		);
	assert.ok(task, "the task exists");
	const log = await db
		.select({ via: tables.activity.via })
		.from(tables.activity)
		.where(eq(tables.activity.task_id, task.id));
	assert.ok(
		log.length && log.every((l) => !l.via),
		"logged as the person, not 'via assistant'",
	);

	// a guest's agent can do only what the guest can: the project isn't theirs to change
	const blocked = await callTool(guestAgent, "createTask", {
		workspace: slug,
		projectId,
		title: "Sneaky",
	});
	assert.equal(blocked.isError, true);
});

test("mcp: disconnecting an agent stops it at once", async () => {
	const me = await makeUser("mcp-revoker", false);
	const { token, clientId } = await connectAgent(me.cookie);
	assert.equal((await rpc(token, "tools/list")).status, 200);
	await db
		.delete(tables.oauthConsent)
		.where(
			and(
				eq(tables.oauthConsent.userId, me.id),
				eq(tables.oauthConsent.clientId, clientId),
			),
		);
	assert.equal(
		(await rpc(token, "tools/list")).status,
		401,
		"the token still looks valid, but the approval is gone",
	);
});

test("mcp: Disconnect in Settings also ends the agent's refresh token, so it asks to sign in again", async () => {
	const me = await makeUser("mcp-disconnect", false);
	const { refreshToken, clientId } = await connectAgent(me.cookie);
	// still connected: a refresh works (and hands back the next refresh token)
	const before = await refresh(refreshToken, clientId);
	assert.equal(before.status, 200, await before.clone().text());
	const next = ((await before.json()) as { refresh_token: string })
		.refresh_token;

	// Disconnect, the way Settings → Connected apps does it
	const consents = (await (
		await call("/api/auth/oauth2/get-consents", { cookie: me.cookie })
	).json()) as { id: string; clientId: string }[];
	const mine = consents.find((c) => c.clientId === clientId);
	assert.ok(mine);
	const gone = await call("/api/auth/oauth2/delete-consent", {
		method: "POST",
		cookie: me.cookie,
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ id: mine.id }),
	});
	assert.ok(gone.ok, await gone.clone().text());

	// no fresh tokens after that: the agent's app has to send the person to approve again
	assert.ok(
		(await refresh(next, clientId)).status >= 400,
		"a disconnected agent can't refresh",
	);
});

test("mcp: links to the work, the time to bill and noting an Invloo invoice on it", async () => {
	const owner = await makeUser("mcp-bill-owner", false);
	const guest = await makeUser("mcp-bill-guest", false);
	const { slug, inviteCode } = await makeWorkspace(owner);
	await gql(
		owner,
		`mutation($s: String!, $e: [String!]!) { inviteMembers(slug: $s, emails: $e, role: "guest") { id } }`,
		{ s: slug, e: [guest.email] },
	);
	await join(guest, inviteCode);
	const agent = (await connectAgent(owner.cookie)).token;
	const guestAgent = (await connectAgent(guest.cookie)).token;

	// every workspace, project and task comes with the full link to its page
	const spaces = await callTool(agent, "listWorkspaces", {});
	const space = (
		spaces.data.data.workspaces as { slug: string; url: string }[]
	).find((w) => w.slug === slug);
	assert.match(space?.url ?? "", new RegExp(`^https?://[^/]+/w/${slug}$`));
	const projects = await callTool(agent, "listProjects", { workspace: slug });
	const project = projects.data.projects[0] as { id: string; url: string };
	assert.equal(project.url, `${space?.url}/p/${project.id}`);
	const made: string[] = [];
	for (const title of ["Design the invoice", "Wire the totals"]) {
		await callTool(agent, "createTask", {
			workspace: slug,
			projectId: project.id,
			title,
		});
		const [t] = await db
			.select({ id: tables.task.id })
			.from(tables.task)
			.where(
				and(
					eq(tables.task.project_id, project.id),
					eq(tables.task.name, title),
				),
			);
		made.push(t?.id ?? "");
	}
	const [design = "", totals = ""] = made;
	const listed = await callTool(agent, "listTasks", {
		workspace: slug,
		projectId: project.id,
		limit: 100,
	});
	assert.equal(listed.isError, false, JSON.stringify(listed.data));
	const designRow = (listed.data.tasks as { id: string; url: string }[]).find(
		(t) => t.id === design,
	);
	assert.equal(designRow?.url, `${project.url}?task=${design}`);
	const found = await callTool(agent, "searchItems", {
		workspace: slug,
		query: "invoice",
	});
	assert.equal(found.data.tasks[0]?.url, `${project.url}?task=${design}`);
	const item = await callTool(agent, "getItem", {
		workspace: slug,
		kind: "task",
		id: totals,
	});
	assert.equal(item.data.url, `${project.url}?task=${totals}`);
	// without a project the list stays short
	const wide = await callTool(agent, "listTasks", {
		workspace: slug,
		limit: 100,
	});
	assert.equal(wide.isError, false);

	// tracked time: finished entries only, per task, by the day they started
	const [member] = await db
		.select({ id: tables.workspace_members.id })
		.from(tables.workspace_members)
		.innerJoin(
			tables.workspace,
			eq(tables.workspace.id, tables.workspace_members.workspace_id),
		)
		.where(
			and(
				eq(tables.workspace.slug, slug),
				eq(tables.workspace_members.user_id, owner.id),
			),
		);
	const entry = (task: string, start: string, minutes: number | null) => ({
		task_id: task,
		member_id: member?.id ?? "",
		started_at: new Date(start),
		ended_at:
			minutes === null
				? null
				: new Date(new Date(start).getTime() + minutes * 60_000),
	});
	await db
		.insert(tables.time_entry)
		.values([
			entry(design, "2026-12-01T09:00:00Z", 60),
			entry(design, "2026-12-02T09:00:00Z", 30),
			entry(totals, "2026-12-10T09:00:00Z", 10),
			entry(totals, "2026-12-11T09:00:00Z", null),
		]);
	const tools = (await rpc(agent, "tools/list")).body?.result?.tools as {
		name: string;
		annotations?: { readOnlyHint?: boolean };
	}[];
	assert.equal(
		tools.find((t) => t.name === "getTrackedTime")?.annotations?.readOnlyHint,
		true,
	);
	const all = await callTool(agent, "getTrackedTime", {
		workspace: slug,
		projectId: project.id,
	});
	assert.deepEqual(all.data, {
		tasks: [
			{
				taskId: design,
				title: "Design the invoice",
				url: `${project.url}?task=${design}`,
				seconds: 5400,
			},
			{
				taskId: totals,
				title: "Wire the totals",
				url: `${project.url}?task=${totals}`,
				seconds: 600,
			},
		],
		totalSeconds: 6000,
	});
	const early = await callTool(agent, "getTrackedTime", {
		workspace: slug,
		projectId: project.id,
		from: "2026-12-01",
		to: "2026-12-01",
	});
	assert.deepEqual(
		early.data.tasks.map((t: { seconds: number }) => t.seconds),
		[3600],
	);
	const one = await callTool(agent, "getTrackedTime", {
		workspace: slug,
		projectId: project.id,
		taskIds: [totals],
	});
	assert.equal(one.data.totalSeconds, 600);
	const stranger = await callTool(agent, "getTrackedTime", {
		workspace: slug,
		projectId: project.id,
		taskIds: ["notmytask"],
	});
	assert.equal(stranger.isError, true, "only this project's tasks");

	// linking an invoice: shown on the project and its tasks; the same url again updates it
	const invoice = {
		number: "INV-0012",
		url: "https://invloo.thegoodslab.tech/w/kamau/invoices/inv_12",
		status: "draft",
		totalMinor: 1_500_000,
		currency: "kes",
	};
	const linked = await callTool(agent, "linkInvoice", {
		workspace: slug,
		projectId: project.id,
		taskIds: [design],
		invoice,
	});
	assert.equal(linked.isError, false, JSON.stringify(linked.data));
	assert.equal(linked.data.linked.currency, "KES");
	assert.equal(linked.data.linked.projectUrl, project.url);
	await callTool(agent, "linkInvoice", {
		workspace: slug,
		projectId: project.id,
		taskIds: [design, totals],
		invoice: { ...invoice, status: "paid" },
	});
	const shown = await gql(
		owner,
		`query($s: String!, $p: ID!, $t: ID!) { workspace(slug: $s) {
			project(id: $p) { invoiceLinks { number status taskIds } }
			task(id: $t) { invoiceLinks { number url } } } }`,
		{ s: slug, p: project.id, t: totals },
	);
	const ws = shown.data?.workspace as {
		project: {
			invoiceLinks: { number: string; status: string; taskIds: string[] }[];
		};
		task: { invoiceLinks: { number: string; url: string }[] };
	};
	assert.deepEqual(ws.project.invoiceLinks, [
		{ number: "INV-0012", status: "paid", taskIds: [design, totals] },
	]);
	assert.deepEqual(ws.task.invoiceLinks, [
		{ number: "INV-0012", url: invoice.url },
	]);

	// only a real https page is shown as a link, and only editors link or unlink
	const script = await callTool(agent, "linkInvoice", {
		workspace: slug,
		projectId: project.id,
		invoice: { ...invoice, url: "javascript:alert(1)" },
	});
	assert.equal(script.isError, true);
	const sneaky = await callTool(guestAgent, "linkInvoice", {
		workspace: slug,
		projectId: project.id,
		invoice,
	});
	assert.equal(sneaky.isError, true);
	const peek = await callTool(guestAgent, "unlinkInvoice", {
		workspace: slug,
		projectId: project.id,
		url: invoice.url,
	});
	assert.equal(peek.isError, true);

	const removed = await callTool(agent, "unlinkInvoice", {
		workspace: slug,
		projectId: project.id,
		url: invoice.url,
	});
	assert.deepEqual(removed.data, { removed: true });
	assert.equal(
		(
			await db
				.select()
				.from(tables.invoice_link)
				.where(eq(tables.invoice_link.project_id, project.id))
		).length,
		0,
	);
});
