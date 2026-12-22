import { createPublicKey, verify } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, tables } from "@zadaci/db";
import { type AiContext, run } from "./ai/gql.server";
import { userClock } from "./ai/limits.server";
import { MORE_TOOLS } from "./ai/more-tools.server";
import {
	projectUrl,
	READ_TOOLS,
	taskUrl,
	workspaceUrl,
} from "./ai/tools.server";
import { WRITE_TOOLS } from "./ai/write-tools.server";
import { MCP_RESOURCE } from "./auth";
import { takeAllowance } from "./rate-limit.server";
import { requestLog } from "../evlog";

// Zadaci as an MCP server: an AI agent (Claude Code, Cursor, Codex…) that signed in as a person
// over OAuth uses Zad's own tools, as that person, with their role in each workspace. Every
// call goes through the app's GraphQL API, so every permission check applies unchanged.

const ISSUER = new URL(MCP_RESOURCE).origin;

// What an agent knows about Zadaci the moment it connects (MCP clients add this to the model's
// context). Only facts from the README: no made-up numbers or claims.
const ABOUT = `Zadaci (https://zadaci.vercel.app) is a collaborative project and task manager for teams: plan projects in the view that suits the work, keep docs and meeting notes next to them, and share exactly what each person should see. It was designed and built by @codewithmontana (https://x.com/codewithmontana); questions or problems: thecodingmontana@gmail.com.

What it has:
- Workspaces with roles (Owner, Admin, Member, Guest), email invites, invite links and teams.
- Projects with board, list, table, calendar, timeline, files and activity views, saved views, statuses, leads, milestones, and private or workspace-wide sharing.
- Tasks with subtasks, assignees, priorities, labels, due and start dates, estimates, dependencies, repeating tasks, comments with @mentions and reactions, attachments, favorites, bulk edits and time tracking.
- My Tasks, Inbox and Notifications, a workspace activity feed, reminders, a morning email digest and web push.
- Notes (Notion-style pages with blocks, embeds and covers), Bookmarks (links filed in collections) and team Chat (channels, direct messages, threads, project and task chats).
- Zad, the built-in assistant; and this MCP server, so outside AI agents can work in Zadaci too.`;

/** The server's instructions, naming only what this connection lists. */
function instructions(scope: {
	readOnly: boolean;
	toolsets: Set<string> | null;
}) {
	const how = scope.readOnly
		? "This connection is read-only: you can look things up, not change them."
		: "Use listProjects and searchItems to find ids before changing anything. Your changes are the person's own and show up live for their team.";
	const sets = scope.toolsets
		? ` Tool groups here: ${[...scope.toolsets].join(", ")}.`
		: "";
	return `${ABOUT}

How to work here: you act as the signed-in person, with exactly their role in each workspace (you can't do anything they can't). Start with listWorkspaces to get a workspace slug; every other tool takes it as "workspace". ${how}${sets}`;
}
const CALLS_PER_MINUTE = 120;
const b64 = (s: string) => Buffer.from(s, "base64url");

/** The person and app behind an agent's access token, or null if it isn't a live, valid token for /api/mcp. */
export async function verifyAgentToken(token: string) {
	const [h, p, sig] = token.split(".");
	if (!h || !p || !sig) return null;
	let header: { alg?: string; kid?: string };
	let claims: {
		sub?: string;
		azp?: string;
		iss?: string;
		aud?: string | string[];
		exp?: number;
	};
	try {
		header = JSON.parse(b64(h).toString());
		claims = JSON.parse(b64(p).toString());
	} catch {
		return null;
	}
	if (header.alg !== "RS256" || !header.kid) return null;
	const { sub, azp } = claims;
	if (!sub || !azp) return null;
	// the key and the consent in one round trip; the consent only counts once the signature holds
	const [[key], [consent]] = await Promise.all([
		db
			.select({ publicKey: tables.jwks.publicKey })
			.from(tables.jwks)
			.where(eq(tables.jwks.id, header.kid)),
		// still approved: disconnecting the app deletes the consent, so this stops it at once
		db
			.select({ id: tables.oauthConsent.id })
			.from(tables.oauthConsent)
			.where(
				and(
					eq(tables.oauthConsent.userId, sub),
					eq(tables.oauthConsent.clientId, azp),
				),
			),
	]);
	if (!key) return null;
	const signed = verify(
		"RSA-SHA256",
		Buffer.from(`${h}.${p}`),
		createPublicKey({ key: JSON.parse(key.publicKey), format: "jwk" }),
		b64(sig),
	);
	if (!signed) return null;
	if (claims.iss !== ISSUER || ![claims.aud].flat().includes(MCP_RESOURCE))
		return null;
	if (!claims.exp || claims.exp * 1000 <= Date.now()) return null;
	return consent ? { userId: sub, clientId: azp } : null;
}

// one plain shape for all of Zad's tools (the SDK checks each call against the tool's schema before it runs)
type AnyTool = {
	name: string;
	description: string;
	inputSchema?: unknown;
	execute?: (args: unknown, options: { context: AiContext }) => unknown;
};
const TOOLS = [
	...READ_TOOLS,
	...WRITE_TOOLS,
	...MORE_TOOLS,
] as unknown as AnyTool[];
const READ_ONLY = new Set([
	...READ_TOOLS.map((t) => t.name),
	"listMembers",
	"listWorkspaces",
	"getTrackedTime",
]);
// hard to undo; archiving and bulk edits can be reversed in the app, so they aren't
const DESTRUCTIVE = new Set(["deleteTasks", "unlinkInvoice"]);
const IDEMPOTENT = new Set(["linkInvoice", "unlinkInvoice", "stopTimer"]);
// the reads every connection gets; the rest come in groups a client can narrow to (?toolsets=)
const CORE = new Set([
	"listWorkspaces",
	"listProjects",
	"listMembers",
	"listTasks",
	"searchItems",
	"getItem",
]);
export const TOOLSETS: Record<string, string[]> = {
	tasks: [
		"createTask",
		"updateTask",
		"bulkUpdateTasks",
		"deleteTasks",
		"restoreTasks",
		"startTimer",
		"stopTimer",
		"addComment",
	],
	projects: [
		"createProject",
		"updateProject",
		"archiveProject",
		"addMilestone",
	],
	notes: ["createNote", "editNote", "addComment", "saveBookmark"],
	billing: ["getTrackedTime", "linkInvoice", "unlinkInvoice"],
};
type Scope = { readOnly: boolean; toolsets: Set<string> | null };
const listed = (name: string, scope: Scope) =>
	(!scope.readOnly || READ_ONLY.has(name)) &&
	(!scope.toolsets ||
		CORE.has(name) ||
		[...scope.toolsets].some((t) => TOOLSETS[t]?.includes(name)));
const annotations = (name: string) => ({
	readOnlyHint: READ_ONLY.has(name),
	...(!READ_ONLY.has(name) && { destructiveHint: DESTRUCTIVE.has(name) }),
	...(IDEMPOTENT.has(name) && { idempotentHint: true }),
	// everything stays inside Zadaci
	openWorldHint: false,
});
// one answer can't flood the agent's context (lists are capped too; this is the backstop)
const MAX_REPLY = 60_000;
const workspaceArg = z
	.string()
	.min(1)
	.max(64)
	.describe("the workspace's slug, from listWorkspaces");

type Reply = { content: { type: "text"; text: string }[]; isError: boolean };
const reply = (result: unknown): Reply => {
	const text = JSON.stringify(result);
	const big = text.length > MAX_REPLY;
	return {
		content: [
			{
				type: "text",
				text: big
					? JSON.stringify({
							error:
								"That answer is too big. Narrow it: a project, fewer ids or a limit.",
						})
					: text,
			},
		],
		isError:
			big || !!(result && typeof result === "object" && "error" in result),
	};
};
type Add = (
	name: string,
	description: string,
	shape: z.ZodRawShape,
	// oxlint-disable-next-line typescript/no-explicit-any -- the schema above types these
	handler: (args: any) => Promise<Reply>,
) => void;

/** One MCP server for this person's request (stateless: Vercel functions keep no sessions). */
function serverFor(user: AiContext["user"], today: string, scope: Scope) {
	const server = new McpServer(
		{
			name: "zadaci",
			title: "Zadaci",
			version: "1.0.0",
			websiteUrl: ISSUER,
			// the logo agents show for this server (MCP 2025-11-25 server icons)
			icons: [
				{
					src: `${ISSUER}/android-chrome-512x512.png`,
					mimeType: "image/png",
					sizes: ["512x512"],
				},
				{
					src: `${ISSUER}/android-chrome-192x192.png`,
					mimeType: "image/png",
					sizes: ["192x192"],
				},
			],
		},
		{ instructions: instructions(scope) },
	);
	const ctx = (slug: string): AiContext => ({
		user,
		slug,
		today,
		edited: new Set(),
		asYou: true,
	});
	// registers a tool only if this connection lists it; its schema refuses unknown keys
	const add: Add = (name, description, shape, handler) => {
		if (!listed(name, scope)) return;
		server.registerTool(
			name,
			{
				description,
				inputSchema: z.object(shape).strict(),
				annotations: annotations(name),
			},
			async (args: Record<string, unknown>) => {
				// which tools agents use, for the logs (never the arguments)
				requestLog()?.set?.({ mcp: { tool: name } });
				return handler(args);
			},
		);
	};

	add(
		"listWorkspaces",
		"List the Zadaci workspaces you belong to, with their slugs, your role and links. Every other tool needs a workspace slug.",
		{},
		async () => {
			const res = await run<{
				workspaces: { slug: string; name: string; role: string }[];
			}>(ctx(""), `query { workspaces { slug name role } }`);
			return reply(
				"error" in res
					? res
					: {
							data: {
								workspaces: res.data.workspaces.map((w) => ({
									...w,
									url: workspaceUrl(w.slug),
								})),
							},
						},
			);
		},
	);
	for (const tool of TOOLS)
		add(
			tool.name,
			tool.description,
			{
				...(tool.inputSchema as z.ZodObject<z.ZodRawShape>).shape,
				workspace: workspaceArg,
			},
			async ({ workspace, ...args }: { workspace: string }) =>
				reply(await tool.execute?.(args, { context: ctx(workspace) })),
		);
	invoiceTools(add, ctx);
	return server;
}

// For Invloo (the invoicing app), once a business connects Zadaci there: the time to bill, and
// noting the invoice on the work. MCP only; Zad doesn't invoice.
const idArg = z.string().min(1).max(16);
const dayArg = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.describe("YYYY-MM-DD, in your time zone, inclusive");
const LINK_FIELDS = "number url status totalMinor currency taskIds updatedAt";

function invoiceTools(add: Add, ctx: (slug: string) => AiContext) {
	add(
		"getTrackedTime",
		"Logged time on a project's tasks, per task with a total, to bill. Finished entries only; from/to filter by the day an entry started.",
		{
			workspace: workspaceArg,
			projectId: idArg,
			taskIds: z.array(idArg).max(200).optional(),
			from: dayArg.optional(),
			to: dayArg.optional(),
		},
		async ({
			workspace,
			projectId,
			taskIds,
			from,
			to,
		}: {
			workspace: string;
			projectId: string;
			taskIds?: string[];
			from?: string;
			to?: string;
		}) => {
			const res = await run<{
				trackedTime: {
					tasks: { taskId: string; title: string; seconds: number }[];
					totalSeconds: number;
				};
			}>(
				ctx(workspace),
				`query($slug: String!, $p: ID!, $t: [ID!], $f: String, $to: String) {
					trackedTime(slug: $slug, projectId: $p, taskIds: $t, from: $f, to: $to) {
						tasks { taskId title seconds } totalSeconds } }`,
				{ p: projectId, t: taskIds ?? null, f: from ?? null, to: to ?? null },
			);
			if ("error" in res) return reply(res);
			const { tasks, totalSeconds } = res.data.trackedTime;
			return reply({
				tasks: tasks.map((t) => ({
					taskId: t.taskId,
					title: t.title,
					url: taskUrl(workspace, projectId, t.taskId),
					seconds: t.seconds,
				})),
				totalSeconds,
			});
		},
	);
	add(
		"linkInvoice",
		'Show an Invloo invoice on a project (and some of its tasks) as "Invoiced: INV-0012" with a link. The same url again updates it. Needs edit rights.',
		{
			workspace: workspaceArg,
			projectId: idArg,
			taskIds: z
				.array(idArg)
				.max(200)
				.optional()
				.describe(
					"tasks of this project it covers; leave out for the whole project",
				),
			invoice: z
				.object({
					number: z.string().min(1).max(40).describe("e.g. INV-0012"),
					url: z
						.string()
						.url()
						.max(500)
						.describe("the invoice's https page in Invloo"),
					status: z.string().min(1).max(20).describe("e.g. draft, sent, paid"),
					totalMinor: z
						.number()
						.int()
						.min(0)
						.describe("whole minor units (cents)"),
					currency: z.string().length(3).describe("e.g. KES"),
				})
				.strict(),
		},
		async ({
			workspace,
			projectId,
			taskIds,
			invoice,
		}: {
			workspace: string;
			projectId: string;
			taskIds?: string[];
			invoice: Record<string, unknown>;
		}) => {
			const res = await run<{ linkInvoice: Record<string, unknown> }>(
				ctx(workspace),
				`mutation($slug: String!, $p: ID!, $t: [ID!], $i: InvoiceLinkInput!) {
					linkInvoice(slug: $slug, projectId: $p, taskIds: $t, invoice: $i) { ${LINK_FIELDS} } }`,
				{ p: projectId, t: taskIds ?? null, i: invoice },
			);
			return reply(
				"error" in res
					? res
					: {
							linked: {
								...res.data.linkInvoice,
								projectUrl: projectUrl(workspace, projectId),
							},
						},
			);
		},
	);
	add(
		"unlinkInvoice",
		"Take an Invloo invoice's link off a project and its tasks, by the url it was linked with. Needs edit rights.",
		{
			workspace: workspaceArg,
			projectId: idArg,
			url: z.string().min(1).max(500),
		},
		async ({
			workspace,
			projectId,
			url,
		}: {
			workspace: string;
			projectId: string;
			url: string;
		}) => {
			const res = await run<{ unlinkInvoice: boolean }>(
				ctx(workspace),
				`mutation($slug: String!, $p: ID!, $u: String!) {
					unlinkInvoice(slug: $slug, projectId: $p, url: $u) }`,
				{ p: projectId, u: url },
			);
			return reply("error" in res ? res : { removed: res.data.unlinkInvoice });
		},
	);
}

const challenge = (status: number, error: string) =>
	new Response(JSON.stringify({ error }), {
		status,
		headers: {
			"content-type": "application/json",
			// tells the agent where to sign in (RFC 9728)
			"www-authenticate": `Bearer resource_metadata="${ISSUER}/.well-known/oauth-protected-resource"${status === 401 ? `, error="invalid_token"` : ""}`,
		},
	});

/** POST /api/mcp: one MCP request from a signed-in agent. */
export async function mcpResponse(request: Request) {
	const token = request.headers
		.get("authorization")
		?.match(/^Bearer (.+)$/i)?.[1];
	const who = token ? await verifyAgentToken(token) : null;
	if (!who) return challenge(401, "Sign in to Zadaci first");
	// opt-in narrowing: ?read_only=true lists only reads, ?toolsets=tasks,billing only those groups
	const query = new URL(request.url).searchParams;
	const sets = query
		.get("toolsets")
		?.split(",")
		.map((t) => t.trim())
		.filter(Boolean);
	const unknown = sets?.filter((t) => !TOOLSETS[t]);
	if (unknown?.length)
		return Response.json(
			{
				error: `Unknown toolset ${unknown.join(", ")}. Toolsets: ${Object.keys(TOOLSETS).join(", ")}`,
			},
			{ status: 400 },
		);
	const scope = {
		readOnly: query.get("read_only") === "true",
		toolsets: sets?.length ? new Set(sets) : null,
	};
	// the allowance, the person and their day in one round trip (the reads cost nothing if refused)
	const [allowed, [user], clock] = await Promise.all([
		takeAllowance(`mcp:${who.userId}`, 1, CALLS_PER_MINUTE, 60_000),
		db
			.select({
				id: tables.user.id,
				email: tables.user.email,
				name: tables.user.name,
			})
			.from(tables.user)
			.where(eq(tables.user.id, who.userId)),
		userClock(who.userId),
	]);
	if (!allowed)
		return challenge(429, "Too many requests. Slow down for a minute.");
	if (!user) return challenge(401, "That account is gone");
	const server = serverFor(user, clock.today, scope);
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	await server.connect(transport);
	return transport.handleRequest(request);
}
