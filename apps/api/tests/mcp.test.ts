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

test("mcp: Invloo links an invoice to a project and reads its unbilled time, with links back", async () => {
	const owner = await makeUser("mcp-invloo", false);
	const guest = await makeUser("mcp-invloo-guest", false);
	const { slug, inviteCode } = await makeWorkspace(owner);
	await gql(
		owner,
		`mutation($s: String!, $e: [String!]!) { inviteMembers(slug: $s, emails: $e, role: "guest") { id } }`,
		{ s: slug, e: [guest.email] },
	);
	await join(guest, inviteCode);
	const agent = (await connectAgent(owner.cookie)).token;
	const guestAgent = (await connectAgent(guest.cookie)).token;

	const { projects } = (
		await callTool(agent, "listProjects", { workspace: slug })
	).data as { projects: { id: string; url: string }[] };
	const projectId = projects[0]?.id ?? "";
	assert.match(
		projects[0]?.url ?? "",
		new RegExp(`/w/${slug}/p/${projectId}$`),
	);

	const made = await callTool(agent, "createTask", {
		workspace: slug,
		projectId,
		title: "Logo",
	});
	assert.equal(made.isError, false);
	const [task] = await db
		.select({ id: tables.task.id })
		.from(tables.task)
		.where(
			and(eq(tables.task.project_id, projectId), eq(tables.task.name, "Logo")),
		);
	const [member] = await db
		.select({ id: tables.workspace_members.id })
		.from(tables.workspace_members)
		.where(eq(tables.workspace_members.user_id, owner.id));
	const started = new Date(Date.now() - 3 * 3600_000);
	await db.insert(tables.time_entry).values({
		task_id: task?.id ?? "",
		member_id: member?.id ?? "",
		started_at: started,
		ended_at: new Date(started.getTime() + 5400_000),
	});

	const listed = await callTool(agent, "listTasks", {
		workspace: slug,
		projectId,
		limit: 100,
	});
	assert.equal(listed.isError, false, JSON.stringify(listed.data));
	assert.match(listed.data.tasks[0].url, /\?task=/);

	const time = await callTool(agent, "getTrackedTime", {
		workspace: slug,
		projectId,
	});
	assert.equal(time.data.seconds, 5400);
	assert.equal(time.data.tasks[0].title, "Logo");

	const invoice = {
		workspace: "kamau",
		id: "inv_abc",
		url: "https://invloo.example/w/kamau/invoices/inv_abc",
		totalMinor: 150_000,
		currency: "KES",
	};
	const linked = await callTool(agent, "linkInvoice", {
		workspace: slug,
		projectId,
		invoice,
	});
	assert.equal(linked.isError, false, JSON.stringify(linked.data));
	// sent again it updates the same one
	await callTool(agent, "linkInvoice", {
		workspace: slug,
		projectId,
		invoice: { ...invoice, totalMinor: 200_000 },
	});
	const rows = await db
		.select({ total: tables.project_invoice.total_minor })
		.from(tables.project_invoice)
		.where(eq(tables.project_invoice.project_id, projectId));
	assert.deepEqual(rows, [{ total: 200_000 }]);

	// a guest can't edit the project, so can't link to it
	const blocked = await callTool(guestAgent, "linkInvoice", {
		workspace: slug,
		projectId,
		invoice,
	});
	assert.equal(blocked.isError, true);

	const unlinked = await callTool(agent, "unlinkInvoice", {
		workspace: slug,
		projectId,
		invoiceId: "inv_abc",
	});
	assert.equal(unlinked.data.unlinked, true);
});
