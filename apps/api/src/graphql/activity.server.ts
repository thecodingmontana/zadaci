import {
	and,
	count,
	desc,
	eq,
	ilike,
	inArray,
	isNull,
	ne,
	or,
	sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, tables } from "@zadaci/db";
import { generateNanoId } from "@zadaci/db/utils";
import { viaAssistant } from "../lib/ai/assistant-scope.server";
import { queueNotifications } from "../lib/email.server";
import { ADMIN_ROLES, can } from "@zadaci/shared/lib/permissions";
import {
	badInput,
	findWorkspaces,
	type GraphQLContext,
	projectScope,
	requireUser,
} from "./schema.server";

// Workspace activity feed and per-person notifications (ported from the reference app's
// Activity, Notifications and Inbox pages). Mutations elsewhere write rows through
// logActivity() and notify().

type Q = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export function logActivity(q: Q, row: typeof tables.activity.$inferInsert) {
	return q.insert(tables.activity).values({ via: viaAssistant(), ...row });
}

export async function notify(
	q: Q,
	rows: (typeof tables.notification.$inferInsert)[],
) {
	if (!rows.length) return;
	// ids up front: what's queued is only sent if these rows were really saved
	const saved = rows.map((r) => ({ ...r, id: r.id ?? generateNanoId() }));
	await q.insert(tables.notification).values(saved);
	// emails and pushes go out at the end of the request, once its changes are saved
	await queueNotifications(saved);
}

/** User ids of the workspace's owner and admins, for "someone joined" style updates. */
export async function adminUserIds(q: Q, workspaceId: string) {
	const rows = await q
		.select({ id: tables.workspace_members.user_id })
		.from(tables.workspace_members)
		.where(
			and(
				eq(tables.workspace_members.workspace_id, workspaceId),
				isNull(tables.workspace_members.deleted_at),
				inArray(tables.workspace_members.role, [...ADMIN_ROLES] as never[]),
			),
		);
	return rows.map((r) => r.id);
}

/** User ids of a project's members, for updates about that project. */
export async function projectUserIds(q: Q, projectId: string) {
	const rows = await q
		.select({ id: tables.workspace_members.user_id })
		.from(tables.project_members)
		.innerJoin(
			tables.workspace_members,
			eq(tables.workspace_members.id, tables.project_members.member_id),
		)
		.where(
			and(
				eq(tables.project_members.project_id, projectId),
				isNull(tables.project_members.deleted_at),
				isNull(tables.workspace_members.deleted_at),
			),
		);
	return rows.map((r) => r.id);
}

export const activityTypeDefs = /* GraphQL */ `
	type Activity {
		id: ID!
		kind: String!
		verb: String!
		target: String
		extra: String
		projectId: ID
		taskId: ID
		actor: Person
		"assistant when the AI assistant made the change"
		via: String
		createdAt: String!
	}

	type Notification {
		id: ID!
		type: String!
		text: String!
		snippet: String
		projectId: ID
		projectTitle: String
		projectColor: String
		taskId: ID
		taskTitle: String
		"a chat mention or message: the conversation and the message to open at"
		chatChannelId: ID
		"a channel's name (a direct message has none)"
		chatChannelName: String
		"the message to open at (a thread reply's: its thread's first message)"
		chatMessageId: ID
		actor: Person
		read: Boolean!
		createdAt: String!
	}

	extend type Workspace {
		activity(
			filter: String
			actorId: ID
			projectId: ID
			taskId: ID
		): [Activity!]!
		notifications(unread: Boolean): [Notification!]!
		unreadNotifications: Int!
		unreadInbox: Int!
	}

	extend type Mutation {
		setNotificationRead(slug: String!, id: ID!, read: Boolean!): Notification!
		markAllNotificationsRead(slug: String!): Int!
	}
`;

const ACTIVITY_FILTERS = {
	all: undefined,
	status: and(
		eq(tables.activity.kind, "task"),
		inArray(tables.activity.verb, ["moved", "completed", "reopened"]),
	),
	comments: ilike(tables.activity.verb, "%comment%"),
	projects: eq(tables.activity.kind, "project"),
};

const actor = alias(tables.user, "actor");
const person = {
	id: actor.id,
	name: actor.name,
	email: actor.email,
	image: actor.image,
};

type Viewer = {
	id: string;
	role?: string;
	memberId?: string;
	settings?: unknown;
};

/** The viewer's notifications; a project (and its task's title) shows only if they can still see it. */
const notificationRows = (where: ReturnType<typeof and>, w: Viewer) =>
	db
		.select({
			n: tables.notification,
			actor: person,
			project: {
				id: tables.project.id,
				title: tables.project.title,
				color: tables.project.color,
			},
			taskTitle: tables.task.name,
			chat: {
				id: tables.chat_channel.id,
				kind: tables.chat_channel.kind,
				name: tables.chat_channel.name,
			},
		})
		.from(tables.notification)
		.leftJoin(actor, eq(actor.id, tables.notification.actor_id))
		.leftJoin(
			tables.task,
			and(
				eq(tables.task.id, tables.notification.task_id),
				isNull(tables.task.deleted_at),
			),
		)
		.leftJoin(
			tables.project,
			and(
				// one project per row: the task's now (it may have moved), else the one noted
				eq(
					tables.project.id,
					sql`coalesce(${tables.task.project_id}, ${tables.notification.project_id})`,
				),
				isNull(tables.project.deleted_at),
				// a task moved to a private project they're not in names neither
				projectScope(w),
			),
		)
		.leftJoin(
			tables.chat_channel,
			and(
				eq(tables.chat_channel.id, tables.notification.chat_channel_id),
				isNull(tables.chat_channel.archived_at),
			),
		)

		.where(where)
		.orderBy(desc(tables.notification.created_at))
		// shortcut: newest 100 only, add a "load more" cursor once inboxes get long
		.limit(100)
		.then((rows) =>
			rows.map((r) => ({
				id: r.n.id,
				type: r.n.type,
				text: r.n.text,
				snippet: r.n.snippet,
				projectId: r.project?.id ?? null,
				projectTitle: r.project?.title ?? null,
				projectColor: r.project?.color ?? null,
				taskId: r.project && r.taskTitle ? r.n.task_id : null,
				taskTitle: r.project ? r.taskTitle : null,
				chatChannelId: r.chat?.id ?? null,
				chatChannelName: r.chat?.kind === "channel" ? r.chat.name : null,
				chatMessageId: r.chat ? r.n.chat_message_id : null,

				actor: r.actor,
				read: !!r.n.read_at,
				createdAt: r.n.created_at.toISOString(),
			})),
		);

const unreadCount = async (where: ReturnType<typeof and>) => {
	const [row] = await db
		.select({ n: count() })
		.from(tables.notification)
		.where(where);
	return row?.n ?? 0;
};

const mine = (ctx: GraphQLContext, workspaceId: string) =>
	and(
		eq(tables.notification.user_id, requireUser(ctx).id),
		eq(tables.notification.workspace_id, workspaceId),
	);

async function requireSlug(ctx: GraphQLContext, slug: string) {
	const [workspace] = await findWorkspaces(requireUser(ctx).id, slug);
	if (!workspace) badInput("Workspace not found");
	return workspace;
}

export const activityResolvers = {
	Workspace: {
		activity: async (
			w: { id: string; role?: string; memberId?: string; settings?: unknown },
			args: {
				filter?: string | null;
				actorId?: string | null;
				projectId?: string | null;
				taskId?: string | null;
			},
		) => {
			const filter =
				ACTIVITY_FILTERS[
					(args.filter ?? "all") as keyof typeof ACTIVITY_FILTERS
				];
			const rows = await db
				.select({
					a: tables.activity,
					actor: person,
					liveProject: tables.project.id,
				})
				.from(tables.activity)
				.leftJoin(actor, eq(actor.id, tables.activity.actor_id))
				.leftJoin(
					tables.project,
					and(
						eq(tables.project.id, tables.activity.project_id),
						isNull(tables.project.deleted_at),
					),
				)
				.where(
					and(
						eq(tables.activity.workspace_id, w.id),
						filter,
						// workspace-wide events, plus events from projects the viewer can see
						can(w.role, "manageAllProjects", w.settings)
							? undefined
							: or(
									isNull(tables.activity.project_id),
									projectScope(w, tables.activity.project_id),
								),
						args.actorId
							? eq(tables.activity.actor_id, args.actorId)
							: undefined,
						args.projectId
							? eq(tables.activity.project_id, args.projectId)
							: undefined,
						args.taskId ? eq(tables.activity.task_id, args.taskId) : undefined,
					),
				)
				.orderBy(desc(tables.activity.created_at))
				// shortcut: newest 100 only, add a "load more" cursor once feeds get long
				.limit(100);
			return rows.map((r) => ({
				id: r.a.id,
				kind: r.a.kind,
				verb: r.a.verb,
				target: r.a.target,
				extra: r.a.extra,
				// only link to projects that still exist
				projectId: r.liveProject,
				taskId: r.a.task_id,
				actor: r.actor,
				via: r.a.via,
				createdAt: r.a.created_at.toISOString(),
			}));
		},
		notifications: (
			w: Viewer,
			args: { unread?: boolean | null },
			ctx: GraphQLContext,
		) =>
			notificationRows(
				and(
					mine(ctx, w.id),
					args.unread ? isNull(tables.notification.read_at) : undefined,
				),
				w,
			),
		unreadNotifications: (w: { id: string }, _: unknown, ctx: GraphQLContext) =>
			unreadCount(and(mine(ctx, w.id), isNull(tables.notification.read_at))),
		// The Inbox leaves out general updates, like the reference app.
		unreadInbox: (w: { id: string }, _: unknown, ctx: GraphQLContext) =>
			unreadCount(
				and(
					mine(ctx, w.id),
					isNull(tables.notification.read_at),
					ne(tables.notification.type, "update"),
				),
			),
	},
	Mutation: {
		setNotificationRead: async (
			_: unknown,
			args: { slug: string; id: string; read: boolean },
			ctx: GraphQLContext,
		) => {
			const workspace = await requireSlug(ctx, args.slug);
			const where = and(
				mine(ctx, workspace.id),
				eq(tables.notification.id, args.id),
			);
			const [updated] = await db
				.update(tables.notification)
				.set({ read_at: args.read ? new Date() : null })
				.where(where)
				.returning({ id: tables.notification.id });
			if (!updated) badInput("Notification not found");
			const [row] = await notificationRows(where, workspace);
			return row;
		},
		markAllNotificationsRead: async (
			_: unknown,
			args: { slug: string },
			ctx: GraphQLContext,
		) => {
			const workspace = await requireSlug(ctx, args.slug);
			const rows = await db
				.update(tables.notification)
				.set({ read_at: new Date() })
				.where(
					and(mine(ctx, workspace.id), isNull(tables.notification.read_at)),
				)
				.returning({ id: tables.notification.id });
			return rows.length;
		},
	},
};
