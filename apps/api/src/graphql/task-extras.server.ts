import { createError } from "evlog";
import { waitUntil } from "@vercel/functions";
import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	isNull,
	type AnyColumn,
	type SQL,
	sql,
} from "drizzle-orm";
import { customAlphabet } from "nanoid";
import { z } from "zod";
import { db, tables } from "@zadaci/db";
import { isEmoji } from "../lib/emoji";
import { isUploadUrl, MAX_BYTES } from "@zadaci/shared/lib/files";
import { SITE_URL } from "@zadaci/shared/lib/seo";
import { fmtDuration } from "@zadaci/shared/lib/time";
import { isZone, localDay, streak } from "@zadaci/shared/lib/streak";
import { longestRun } from "@zadaci/shared/lib/badges";
import {
	FOCUS_XP,
	HELPER_XP,
	levelOf,
	taskXp,
	totalXp,
	isShopItem,
	shopPrice,
} from "@zadaci/shared/lib/xp";
import { env } from "../env";
import { questOf } from "./quest.server";
import { calendarFeedUrl } from "../lib/calendar-feed.server";
import { taskEmailAddress } from "../lib/task-email.server";
import { sendPushes } from "../lib/push.server";
import { queueCommentSync } from "../lib/github-comments.server";
import { hasRight } from "@zadaci/shared/lib/permissions";
import { taskKey } from "@zadaci/shared/lib/tasks";
import { logActivity, notify } from "./activity.server";
import { requireNote } from "./notes.server";
import { projectAudience, requireProject } from "./projects.server";
import {
	badInput,
	findWorkspaces,
	forbidden,
	type GraphQLContext,
	requireUser,
} from "./schema.server";
import { cloudinary, signCloudinary } from "./settings.server";
import { requireTask } from "./tasks.server";

// Comments (with reactions and @mentions), attachments and saved views
// (reference drawer.js comments/attachments and project saved views).

type TaskRow = typeof tables.task.$inferSelect;
type Q = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

// a timer left running counts for 12 hours at most
const MAX_TIMER = sql`interval '12 hours'`;
const e = tables.time_entry;
// a focus session ends at focus_until on its own (least() skips the null of a plain stopwatch)
const ENDED = sql`least(coalesce(${e.ended_at}, now()), ${e.focus_until})`;
const SECONDS = sql<number>`coalesce(sum(extract(epoch from ${ENDED} - ${e.started_at})), 0)::int`;
// running: not stopped, and not a focus session whose time is up
const LIVE = and(
	isNull(e.ended_at),
	sql`(${e.focus_until} is null or ${e.focus_until} > now())`,
);
// the days (YYYY-MM-DD in tz) with a finished task or a full focus session, the last 400 days
async function activeDays(
	workspaceId: string,
	userId: string,
	memberId: string,
	tz: string,
) {
	const a = tables.activity;
	const day = (col: typeof a.created_at | typeof e.started_at) =>
		sql<string>`(${col} at time zone ${tz})::date::text`;
	const [done, focused] = await Promise.all([
		db
			.selectDistinct({ d: day(a.created_at) })
			.from(a)
			.where(
				and(
					eq(a.workspace_id, workspaceId),
					eq(a.actor_id, userId),
					eq(a.verb, "completed"),
					sql`${a.created_at} > now() - interval '400 days'`,
				),
			),
		db
			.selectDistinct({ d: day(e.started_at) })
			.from(e)
			.where(
				and(
					eq(e.member_id, memberId),
					isNotNull(e.focus_until),
					sql`${ENDED} >= ${e.focus_until}`,
					sql`${e.started_at} > now() - interval '400 days'`,
				),
			),
	]);
	return [...done, ...focused].map((r) => r.d);
}

// which badges the viewer has earned by now (lib/badges has the rules in words)
async function earnedBadges(
	workspaceId: string,
	userId: string,
	memberId: string,
	tz: string,
) {
	const a = tables.activity;
	const n = tables.notification;
	const t = tables.task;
	const done = sql`${a.workspace_id} = ${workspaceId} and ${a.actor_id} = ${userId} and ${a.verb} = 'completed'`;
	const hour = sql`extract(hour from ${a.created_at} at time zone ${tz})`;
	const [[row], days] = await Promise.all([
		db.execute<Record<string, boolean>>(sql`select
			(select count(*) from ${e} where ${e.member_id} = ${memberId} and ${e.focus_until} is not null
				and ${ENDED} >= ${e.focus_until}) >= 100 as focus100,
			(select count(*) >= 10 and count(*) filter (where ${n.read_at} is null) = 0 from ${n}
				where ${n.user_id} = ${userId} and ${n.workspace_id} = ${workspaceId}) as inbox0,
			exists (select 1 from ${a} join ${t} on ${t.id} = ${a.task_id} where ${done}
				and ('bug' = any(${t.labels}) or exists (select 1 from ${tables.task_github_pr} pr
					where pr.task_id = ${t.id} and pr.state = 'merged'))) as bug,
			exists (select 1 from ${a} where ${done} and ${hour} between 4 and 6) as early,
			exists (select 1 from ${a} where ${done} and (${hour} >= 23 or ${hour} < 4)) as owl,
			exists (select 1 from ${tables.project} where ${tables.project.workspace_id} = ${workspaceId}
				and ${tables.project.lead_id} = ${memberId} and ${tables.project.status} = 'complete') as shipped,
			exists (select 1 from ${a} join ${tables.task_dependency} d on d.depends_on_id = ${a.task_id}
				join ${tables.task_assignees} ta on ta.task_id = d.task_id
				where ${done} and ta.member_id <> ${memberId}) as helper`),
		activeDays(workspaceId, userId, memberId, tz),
	]);
	const earned = Object.keys(row ?? {}).filter((k) => row![k]);
	if (longestRun(days) >= 7) earned.push("streak7");
	return earned;
}

/**
 * A person's last seven days in a workspace, up to their local midnight (on a Monday: last week).
 * Streak and badges stay null while the workspace hasn't turned them on.
 */
export async function weekRecap(
	w: { id: string; settings?: unknown },
	userId: string,
	memberId: string,
	tz: string,
) {
	const zone = isZone(tz) ? tz : "UTC";
	const on = (w.settings ?? {}) as { streaks?: boolean; badges?: boolean };
	const today = sql`((now() at time zone ${zone})::date::timestamp at time zone ${zone})`;
	const inWeek = (col: SQL | AnyColumn) =>
		sql`${col} >= ${today} - interval '7 days' and ${col} < ${today}`;
	const a = tables.activity;
	const [[done], [focus], badges, days] = await Promise.all([
		db
			.select({ n: sql<number>`count(*)::int` })
			.from(a)
			.where(
				and(
					eq(a.workspace_id, w.id),
					eq(a.actor_id, userId),
					eq(a.verb, "completed"),
					inWeek(a.created_at),
				),
			),
		db
			.select({
				seconds: SECONDS,
				sessions: sql<number>`(count(*) filter (where ${ENDED} >= ${e.focus_until}))::int`,
			})
			.from(e)
			.where(
				and(
					eq(e.member_id, memberId),
					isNotNull(e.focus_until),
					inWeek(e.started_at),
				),
			),
		on.badges
			? db
					.select({ id: tables.member_badge.badge })
					.from(tables.member_badge)
					.where(
						and(
							eq(tables.member_badge.member_id, memberId),
							inWeek(tables.member_badge.earned_at),
						),
					)
			: null,
		on.streaks ? activeDays(w.id, userId, memberId, zone) : null,
	]);
	return {
		tasksDone: done?.n ?? 0,
		focusSeconds: focus?.seconds ?? 0,
		focusSessions: focus?.sessions ?? 0,
		streakDays: days ? streak(days, localDay(zone)).days : null,
		badges: badges?.map((b) => b.id) ?? null,
	};
}

async function memberLevel(
	workspaceId: string,
	userId: string,
	memberId: string,
) {
	const [xp, bought] = await Promise.all([
		memberXpTotal(workspaceId, userId, memberId),
		db
			.select({
				item: tables.member_unlock.item,
				cost: tables.member_unlock.cost,
			})
			.from(tables.member_unlock)
			.where(eq(tables.member_unlock.member_id, memberId)),
	]);
	const spent = bought.reduce((sum, b) => sum + b.cost, 0);
	return {
		xp,
		...levelOf(xp),
		coins: Math.max(0, xp - spent),
		unlocks: bought.map((b) => b.item),
	};
}

// a member's XP (lib/xp has the rules), days in UTC
async function memberXpTotal(
	workspaceId: string,
	userId: string,
	memberId: string,
) {
	const t = tables.task;
	const a = tables.activity;
	const day = (col: SQL | AnyColumn) =>
		sql<string>`(${col} at time zone 'UTC')::date::text`;
	const [tasks, focus, helped] = await Promise.all([
		// finished by them, still done a day later, and not a subtask
		db
			.select({
				day: day(t.completed_at),
				priority: t.priority,
				estimate: t.estimate,
			})
			.from(t)
			.innerJoin(tables.project, eq(tables.project.id, t.project_id))
			.where(
				and(
					eq(tables.project.workspace_id, workspaceId),
					isNull(t.parent_task_id),
					sql`${t.status} = 'completed'`,
					sql`${t.completed_at} < now() - interval '24 hours'`,
					sql`exists (select 1 from ${a} where ${a.task_id} = ${t.id} and ${a.actor_id} = ${userId} and ${a.verb} = 'completed')`,
				),
			),
		db
			.select({ day: day(e.started_at) })
			.from(e)
			.where(
				and(
					eq(e.member_id, memberId),
					isNotNull(e.focus_until),
					sql`${ENDED} >= ${e.focus_until}`,
				),
			),
		// tasks they finished that someone else's task was waiting on
		db
			.selectDistinct({ id: t.id, day: day(t.completed_at) })
			.from(t)
			.innerJoin(
				tables.task_dependency,
				eq(tables.task_dependency.depends_on_id, t.id),
			)
			.innerJoin(
				tables.task_assignees,
				eq(tables.task_assignees.task_id, tables.task_dependency.task_id),
			)
			.innerJoin(tables.project, eq(tables.project.id, t.project_id))
			.where(
				and(
					eq(tables.project.workspace_id, workspaceId),
					sql`${t.status} = 'completed'`,
					sql`${t.completed_at} < now() - interval '24 hours'`,
					sql`${tables.task_assignees.member_id} <> ${memberId}`,
					sql`exists (select 1 from ${a} where ${a.task_id} = ${t.id} and ${a.actor_id} = ${userId} and ${a.verb} = 'completed')`,
				),
			),
	]);
	return totalXp([
		...tasks.map((r) => ({ day: r.day, xp: taskXp(r.priority, r.estimate) })),
		...focus.map((r) => ({ day: r.day, xp: FOCUS_XP })),
		...helped.map((r) => ({ day: r.day, xp: HELPER_XP })),
	]);
}

const badgesOf = (memberId: string) =>
	db
		.select({
			id: tables.member_badge.badge,
			earnedAt: tables.member_badge.earned_at,
		})
		.from(tables.member_badge)
		.where(eq(tables.member_badge.member_id, memberId))
		.orderBy(asc(tables.member_badge.earned_at))
		.then((rows) =>
			rows.map((r) => ({ ...r, earnedAt: r.earnedAt.toISOString() })),
		);

const stopRunning = (q: Q, memberId: string) =>
	q
		.update(tables.time_entry)
		.set({
			ended_at: sql`least(now(), ${e.started_at} + ${MAX_TIMER}, ${e.focus_until})`,
		})
		.where(
			and(
				eq(tables.time_entry.member_id, memberId),
				isNull(tables.time_entry.ended_at),
			),
		);

/**
 * Puts the person's timer in their phone's notification bar (app only, one notification, tag
 * zadaci-timer): running, with a clock that counts on its own and Stop; or stopped, with the time
 * logged and Start again. Sent after every start and stop, from any device, so the phone always
 * shows what the server has.
 */
async function pushTimer(userId: string, slug: string, memberId: string) {
	const [last] = await db
		.select({
			taskId: e.task_id,
			startedAt: e.started_at,
			endedAt: e.ended_at,
			focusUntil: e.focus_until,
			name: tables.task.name,
			projectId: tables.task.project_id,
		})
		.from(e)
		.innerJoin(tables.task, eq(tables.task.id, e.task_id))
		.where(eq(e.member_id, memberId))
		.orderBy(desc(e.started_at))
		.limit(1);
	if (!last) return;
	const focus = last.focusUntil?.getTime();
	const running = !last.endedAt && (!focus || focus > Date.now());
	const [total] = await db
		.select({ s: SECONDS })
		.from(e)
		.where(eq(e.task_id, last.taskId));
	const site = (env.BETTER_AUTH_URL ?? SITE_URL).replace(/\/$/, "");
	await sendPushes([
		{
			userId,
			appOnly: true,
			title: last.name,
			body: running
				? focus
					? "Focusing"
					: "Timer running"
				: `Stopped · ${fmtDuration(total?.s ?? 0)} logged`,
			url: `${site}/w/${slug}/p/${last.projectId}?task=${last.taskId}`,
			tag: "zadaci-timer",
			kind: "timer",
			sticky: running,
			category: running ? "timer" : "timerStopped",
			data: {
				slug,
				taskId: last.taskId,
				projectId: last.projectId,
				// the app's chronometer counts from here (patches/expo-notifications)
				...(running &&
					(focus
						? { timerTo: String(focus) }
						: { timerFrom: String(last.startedAt.getTime()) })),
			},
		},
	]);
}

export const taskExtrasTypeDefs = /* GraphQL */ `
	type Reaction {
		emoji: String!
		count: Int!
		mine: Boolean!
		names: [String!]!
	}

	type TaskComment {
		id: ID!
		text: String!
		createdAt: String!
		author: Person
		authorMemberId: ID
		isMine: Boolean!
		reactions: [Reaction!]!
		"note comments: the passage it's about, the comment it replies to, and whether it's resolved"
		quote: String
		parentId: ID
		resolved: Boolean!
	}

	type Attachment {
		id: ID!
		projectId: ID!
		taskId: ID
		"the task key when the file is on a task"
		taskKey: String
		name: String!
		url: String!
		mime: String
		size: Int!
		uploadedBy: ID
		createdAt: String!
	}

	type SavedView {
		id: ID!
		projectId: ID!
		name: String!
		type: String!
		filters: JSON!
	}

	extend type Task {
		comments: [TaskComment!]!
		attachments: [Attachment!]!
		"seconds logged on the task by everyone, the running timers included"
		timeSpent: Int!
		"when the viewer's own timer on this task started, while it runs"
		myTimerStartedAt: String
	}

	"the viewer's running timer"
	type RunningTimer {
		taskId: ID!
		taskName: String!
		projectId: ID!
		startedAt: String!
		"when a focus session (Pomodoro) ends on its own; null for a stopwatch"
		focusUntil: String
	}

	type Streak {
		days: Int!
		activeToday: Boolean!
		"days off the week's freeze covered, newest first"
		frozen: [String!]!
		freezeLeft: Boolean!
		"the longest streak on record (the last 400 days)"
		best: Int!
		"the days that counted in the last 12 weeks, YYYY-MM-DD, for the progress page's calendar"
		recent: [String!]!
	}

	type Badge {
		"an id from lib/badges (streak7, focus100, inbox0, bug, early, owl, shipped, helper)"
		id: String!
		earnedAt: String!
	}

	"a member's XP and level (lib/xp): their total, and the XP where this level starts and the next does"
	type MemberLevel {
		xp: Int!
		level: Int!
		from: Int!
		to: Int!
		"coins left: one per XP earned, less what unlocks cost"
		coins: Int!
		"looks bought with coins (lib/xp SHOP_ACCENTS and SHOP_LOOKS)"
		unlocks: [String!]!
	}

	"a person's last seven days (on a Monday: last week)"
	type WeekRecap {
		tasksDone: Int!
		focusSeconds: Int!
		focusSessions: Int!
		"null unless the workspace has streaks on"
		streakDays: Int
		"badges earned this week; null unless the workspace has badges on"
		badges: [String!]
	}

	"this week's team quest (Monday to Sunday, UTC): the goal and tasks closed so far"
	type Quest {
		goal: Int!
		done: Int!
	}

	type FocusTotal {
		seconds: Int!
		sessions: Int!
	}

	extend type Workspace {
		"the viewer's running timer in this workspace, if any"
		myTimer: RunningTimer
		"the viewer's focus sessions started since a moment (their local midnight, for today)"
		myFocus(since: String!): FocusTotal!
		"the viewer's streak, counted in their time zone; null unless the workspace turned streaks on"
		myStreak(tz: String!): Streak
		"checks for newly earned badges and returns all of the viewer's; null unless badges are on"
		myBadges(tz: String!): [Badge!]
		"a member's XP and level; null unless the workspace turned XP on"
		memberXp(memberId: ID!): MemberLevel
		"the viewer's last seven days up to their local midnight"
		myWeek(tz: String!): WeekRecap
		"the team's weekly quest; null unless the workspace set one"
		quest: Quest
		"the viewer's private calendar link (.ics) of their open tasks with due dates"
		calendarFeed: String
		"a member's badges; null unless the workspace turned badges on"
		memberBadges(memberId: ID!): [Badge!]
	}

	extend type Project {
		attachments: [Attachment!]!
		savedViews: [SavedView!]!
		"the viewer's address for emailing tasks into this project; null while email to task is off"
		taskEmail: String
	}

	extend type Mutation {
		"starts the viewer's timer on a task (stopping any other one of theirs)"
		startTimer(slug: String!, taskId: ID!, focusSeconds: Int): Boolean!
		"stops the viewer's running timer"
		stopTimer(slug: String!): Boolean!
		"buys a look with the viewer's coins; needs XP on in the workspace"
		unlockLook(slug: String!, item: String!): MemberLevel!
		addComment(slug: String!, taskId: ID!, text: String!): TaskComment!
		deleteComment(slug: String!, id: ID!): Boolean!
		reactToComment(slug: String!, id: ID!, emoji: String!): TaskComment!
		"upload slot for a task file, or a project file when taskId is left out"
		attachmentUpload(
			slug: String!
			taskId: ID
			projectId: ID
		): CloudinaryUpload!
		addAttachment(
			slug: String!
			taskId: ID
			projectId: ID
			name: String!
			url: String!
			mime: String
			size: Int!
		): Attachment!
		renameAttachment(slug: String!, id: ID!, name: String!): Attachment!
		removeAttachment(slug: String!, id: ID!): Boolean!
		saveView(
			slug: String!
			projectId: ID!
			name: String!
			type: String!
			filters: JSON!
		): SavedView!
		renameView(slug: String!, id: ID!, name: String!): SavedView!
		deleteView(slug: String!, id: ID!): Boolean!
	}
`;

/** Different emoji one comment can collect, so reactions never pile data onto it. */
const MAX_REACTIONS = 20;
const fileId = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 16);

export const commentRows = (where: ReturnType<typeof and>) =>
	db
		.select({
			comment: tables.comment,
			name: tables.user.name,
			email: tables.user.email,
			image: tables.user.image,
			userId: tables.user.id,
		})
		.from(tables.comment)
		.innerJoin(
			tables.workspace_members,
			eq(tables.workspace_members.id, tables.comment.author_id),
		)
		.innerJoin(
			tables.user,
			eq(tables.user.id, tables.workspace_members.user_id),
		)
		.where(where)
		.orderBy(asc(tables.comment.created_at));

const taskComments = (taskId: string) =>
	commentRows(
		and(
			eq(tables.comment.entity_type, "task"),
			eq(tables.comment.entity_id, taskId),
			isNull(tables.comment.deleted_at),
		),
	);

/** Comment rows shaped for GraphQL, with reactions resolved to people's names. */
export async function shape(
	rows: Awaited<ReturnType<typeof commentRows>>,
	viewerUserId: string,
) {
	const reactorIds = [
		...new Set(
			rows.flatMap((r) =>
				Object.values(
					(r.comment.reactions ?? {}) as Record<string, string[]>,
				).flat(),
			),
		),
	];
	const people = reactorIds.length
		? await db
				.select({
					memberId: tables.workspace_members.id,
					name: tables.user.name,
					userId: tables.user.id,
				})
				.from(tables.workspace_members)
				.innerJoin(
					tables.user,
					eq(tables.user.id, tables.workspace_members.user_id),
				)
				.where(inArray(tables.workspace_members.id, reactorIds))
		: [];
	const nameOf = new Map(people.map((p) => [p.memberId, p]));
	return rows.map((r) => {
		const reactions = (r.comment.reactions ?? {}) as Record<string, string[]>;
		return {
			id: r.comment.id,
			text: r.comment.content,
			createdAt: r.comment.created_at.toISOString(),
			author: { id: r.userId, name: r.name, email: r.email, image: r.image },
			authorMemberId: r.comment.author_id,
			isMine: r.userId === viewerUserId,
			quote: (r.comment.anchor as { quote?: string } | null)?.quote ?? null,
			parentId: r.comment.parent_id,
			resolved: !!r.comment.resolved_at,
			reactions: Object.entries(reactions)
				.filter(([, ids]) => ids.length)
				.map(([emoji, ids]) => ({
					emoji,
					count: ids.length,
					mine: ids.some((id) => nameOf.get(id)?.userId === viewerUserId),
					names: ids.map((id) => nameOf.get(id)?.name ?? "Someone"),
				})),
		};
	});
}

export async function oneComment(id: string, viewerUserId: string) {
	const [comment] = await shape(
		await commentRows(eq(tables.comment.id, id)),
		viewerUserId,
	);
	if (!comment) badInput("Comment not found");
	return comment;
}

/** The comment and its task or note, checked against the viewer's rights on it. */
async function requireComment(ctx: GraphQLContext, slug: string, id: string) {
	const [comment] = await db
		.select()
		.from(tables.comment)
		.where(and(eq(tables.comment.id, id), isNull(tables.comment.deleted_at)));
	if (comment?.entity_type === "note")
		return {
			comment,
			...(await requireNote(ctx, slug, comment.entity_id, "comment")),
		};
	if (comment?.entity_type !== "task") badInput("Comment not found");
	return {
		comment,
		...(await requireTask(ctx, slug, comment.entity_id, "comment")),
	};
}

/** Assignee, earlier commenters and @mentioned people hear about a new comment. */
async function notifyComment(
	workspaceId: string,
	actorUserId: string,
	task: TaskRow,
	text: string,
) {
	const everyone = await db
		.select({
			memberId: tables.workspace_members.id,
			userId: tables.user.id,
			name: tables.user.name,
			role: tables.workspace_members.role,
		})
		.from(tables.workspace_members)
		.innerJoin(
			tables.user,
			eq(tables.user.id, tables.workspace_members.user_id),
		)
		.where(
			and(
				eq(tables.workspace_members.workspace_id, workspaceId),
				isNull(tables.workspace_members.deleted_at),
			),
		);
	// only people who can see the project hear about it: the snippet quotes the comment
	const sees = await projectAudience(task.project_id);
	const people = everyone.filter(sees);
	const mentioned = new Set(
		people.filter((p) => text.includes(`@${p.name}`)).map((p) => p.userId),
	);
	// every assignee follows their task
	const assignees = await db
		.select({ memberId: tables.task_assignees.member_id })
		.from(tables.task_assignees)
		.where(
			and(
				eq(tables.task_assignees.task_id, task.id),
				isNull(tables.task_assignees.deleted_at),
			),
		);
	const earlier = await db
		.select({ memberId: tables.comment.author_id })
		.from(tables.comment)
		.where(
			and(
				eq(tables.comment.entity_type, "task"),
				eq(tables.comment.entity_id, task.id),
			),
		);
	const followers = new Set(
		[...assignees, ...earlier]
			.map((r) => r.memberId)
			.map((id) => people.find((p) => p.memberId === id)?.userId)
			.filter((id): id is string => !!id),
	);
	const snippet = text.slice(0, 200);
	const base = {
		workspace_id: workspaceId,
		actor_id: actorUserId,
		snippet,
		task_id: task.id,
		project_id: task.project_id,
	};
	await notify(db, [
		...[...mentioned]
			.filter((id) => id !== actorUserId)
			.map((user_id) => ({
				...base,
				user_id,
				type: "mention",
				text: "mentioned you in",
			})),
		...[...followers]
			.filter((id) => id !== actorUserId && !mentioned.has(id))
			.map((user_id) => ({
				...base,
				user_id,
				type: "comment",
				text: "commented on",
			})),
	]);
}

const attachmentShape = (
	a: typeof tables.task_attachment.$inferSelect,
	taskKey: string | null = null,
) => ({
	id: a.id,
	projectId: a.project_id,
	taskId: a.task_id,
	taskKey,
	name: a.name,
	url: a.url,
	mime: a.mime,
	size: a.size,
	uploadedBy: a.uploaded_by,
	createdAt: a.created_at.toISOString(),
});

const viewShape = (v: typeof tables.saved_view.$inferSelect) => ({
	id: v.id,
	projectId: v.project_id,
	name: v.name,
	type: v.type,
	filters: v.filters,
});

const VIEW_TYPES = z.enum(["list", "board", "table"]);
const VIEW_NAME = z.string().trim().min(1, "Name the view").max(100);
// filters are { f, op, v[] } rows (reference view engine)
const FILTERS = z
	.array(
		z.object({
			f: z.string().max(20),
			op: z.enum(["is", "not"]),
			v: z.array(z.string().max(40)).max(50),
		}),
	)
	.max(20);

/**
 * Cloudinary can't cap the size of a signed upload, so the file's real size is checked once it's
 * there; one over the limit for its kind is deleted and not recorded.
 * shortcut: a file uploaded but never recorded isn't checked; sweep the folders on a schedule if
 * storage abuse ever shows up.
 */
/** A just-uploaded file over its size limit is deleted again and refused. */
export async function checkUploadedSize(url: string) {
	const { cloud, key, secret } = cloudinary();
	const [, , kind, , ...rest] = new URL(url).pathname.split("/");
	const resourceType = kind === "image" || kind === "video" ? kind : "raw";
	const head = await fetch(url, { method: "HEAD" }).catch(() => null);
	const bytes = Number(head?.headers.get("content-length") ?? Number.NaN);
	if (head?.ok && bytes <= MAX_BYTES[resourceType]) return;
	// only a file we could measure is deleted: a made-up url (another file's id with a wrong
	// extension) fails the check and must not delete that other file
	if (!head?.ok) badInput("Couldn't check that file. Try uploading it again.");
	// the public id is the path after the version, without the extension (raw files keep it)
	const path = rest.filter((p, i) => !(i === 0 && /^v\d+$/.test(p))).join("/");
	const publicId =
		resourceType === "raw" ? path : path.replace(/\.[^./]+$/, "");
	const timestamp = Math.floor(Date.now() / 1000);
	const form = new FormData();
	form.set("public_id", publicId);
	form.set("timestamp", String(timestamp));
	form.set("api_key", key);
	form.set(
		"signature",
		signCloudinary({ public_id: publicId, timestamp }, secret),
	);
	await fetch(
		`https://api.cloudinary.com/v1_1/${cloud}/${resourceType}/destroy`,
		{
			method: "POST",
			body: form,
		},
	).catch(() => {});
	badInput(
		`That file is over ${MAX_BYTES[resourceType] / 1024 / 1024} MB, the limit for this kind of file`,
	);
}

export const taskExtrasResolvers = {
	Task: {
		// shortcut: one query per task; only the task drawer asks for these, batch them before lists do
		timeSpent: async (t: TaskRow) => {
			const [row] = await db
				.select({ s: SECONDS })
				.from(tables.time_entry)
				.where(eq(tables.time_entry.task_id, t.id));
			return row?.s ?? 0;
		},
		myTimerStartedAt: async (t: TaskRow, _: unknown, ctx: GraphQLContext) => {
			const [row] = await db
				.select({ at: tables.time_entry.started_at })
				.from(tables.time_entry)
				.innerJoin(
					tables.workspace_members,
					eq(tables.workspace_members.id, tables.time_entry.member_id),
				)
				.where(
					and(
						eq(tables.time_entry.task_id, t.id),
						LIVE,
						eq(tables.workspace_members.user_id, requireUser(ctx).id),
					),
				);
			return row?.at.toISOString() ?? null;
		},
		comments: async (t: TaskRow, _: unknown, ctx: GraphQLContext) =>
			shape(await taskComments(t.id), requireUser(ctx).id),
		attachments: (t: TaskRow) =>
			db
				.select()
				.from(tables.task_attachment)
				.where(
					and(
						eq(tables.task_attachment.task_id, t.id),
						isNull(tables.task_attachment.deleted_at),
					),
				)
				.orderBy(asc(tables.task_attachment.created_at))
				.then((rows) => rows.map((r) => attachmentShape(r))),
	},
	Project: {
		taskEmail: async (
			p: { id: string; workspace_id: string },
			_: unknown,
			ctx: GraphQLContext,
		) => {
			if (!ctx.user) return null;
			const [m] = await db
				.select({ id: tables.workspace_members.id })
				.from(tables.workspace_members)
				.where(
					and(
						eq(tables.workspace_members.user_id, ctx.user.id),
						eq(tables.workspace_members.workspace_id, p.workspace_id),
					),
				);
			return m ? taskEmailAddress(m.id, p.id) : null;
		},
		// every file on the project's tasks (Files tab)
		attachments: (p: { id: string; key?: string }) =>
			db
				.select({
					a: tables.task_attachment,
					number: tables.task.number,
					taskDeleted: tables.task.deleted_at,
				})
				.from(tables.task_attachment)
				.leftJoin(
					tables.task,
					eq(tables.task.id, tables.task_attachment.task_id),
				)
				.where(
					and(
						eq(tables.task_attachment.project_id, p.id),
						isNull(tables.task_attachment.deleted_at),
					),
				)
				.orderBy(asc(tables.task_attachment.created_at))
				.then((rows) =>
					rows
						.filter((r) => !r.taskDeleted)
						.map((r) =>
							attachmentShape(
								r.a,
								r.number && p.key ? taskKey(p.key, r.number) : null,
							),
						),
				),
		savedViews: (p: { id: string }) =>
			db
				.select()
				.from(tables.saved_view)
				.where(
					and(
						eq(tables.saved_view.project_id, p.id),
						isNull(tables.saved_view.deleted_at),
					),
				)
				.orderBy(asc(tables.saved_view.created_at))
				.then((rows) => rows.map(viewShape)),
	},
	Workspace: {
		myTimer: async (w: { memberId?: string }) => {
			if (!w.memberId) return null;
			const [row] = await db
				.select({
					taskId: tables.time_entry.task_id,
					taskName: tables.task.name,
					projectId: tables.task.project_id,
					startedAt: tables.time_entry.started_at,
					focusUntil: e.focus_until,
				})
				.from(tables.time_entry)
				.innerJoin(tables.task, eq(tables.task.id, tables.time_entry.task_id))
				.where(and(eq(tables.time_entry.member_id, w.memberId), LIVE));
			return row
				? {
						...row,
						startedAt: row.startedAt.toISOString(),
						focusUntil: row.focusUntil?.toISOString() ?? null,
					}
				: null;
		},
		myStreak: async (
			w: { id: string; memberId?: string; settings?: unknown },
			args: { tz: string },
			ctx: GraphQLContext,
		) => {
			const on = (w.settings as { streaks?: boolean } | null)?.streaks;
			if (!on || !w.memberId) return null;
			const tz = isZone(args.tz) ? args.tz : "UTC";
			const days = await activeDays(w.id, requireUser(ctx).id, w.memberId, tz);
			const today = localDay(tz);
			const now = streak(days, today);
			const since = new Date(Date.parse(`${today}T00:00:00Z`) - 83 * 86_400_000)
				.toISOString()
				.slice(0, 10);
			return {
				...now,
				// a freeze can make today's run longer than any unbroken one
				best: Math.max(longestRun(days), now.days),
				recent: [...new Set(days.filter((d) => d >= since))].sort(),
			};
		},
		myBadges: async (
			w: { id: string; memberId?: string; settings?: unknown },
			args: { tz: string },
			ctx: GraphQLContext,
		) => {
			const on = (w.settings as { badges?: boolean } | null)?.badges;
			if (!on || !w.memberId) return null;
			const tz = isZone(args.tz) ? args.tz : "UTC";
			const earned = await earnedBadges(
				w.id,
				requireUser(ctx).id,
				w.memberId,
				tz,
			);
			if (earned.length)
				await db
					.insert(tables.member_badge)
					.values(earned.map((badge) => ({ member_id: w.memberId!, badge })))
					.onConflictDoNothing();
			return badgesOf(w.memberId);
		},
		myWeek: (
			w: { id: string; memberId?: string; settings?: unknown },
			args: { tz: string },
			ctx: GraphQLContext,
		) =>
			w.memberId
				? weekRecap(w, requireUser(ctx).id, w.memberId, args.tz)
				: null,
		quest: (w: { id: string; settings?: unknown }) => questOf(w),
		calendarFeed: (w: { memberId?: string }) =>
			w.memberId ? calendarFeedUrl(w.memberId) : null,
		memberXp: async (
			w: { id: string; settings?: unknown },
			args: { memberId: string },
		) => {
			if (!(w.settings as { xp?: boolean } | null)?.xp) return null;
			const [member] = await db
				.select({
					id: tables.workspace_members.id,
					userId: tables.workspace_members.user_id,
				})
				.from(tables.workspace_members)
				.where(
					and(
						eq(tables.workspace_members.id, args.memberId),
						eq(tables.workspace_members.workspace_id, w.id),
					),
				);
			if (!member) return null;
			return memberLevel(w.id, member.userId, member.id);
		},
		memberBadges: async (
			w: { id: string; settings?: unknown },
			args: { memberId: string },
		) => {
			const on = (w.settings as { badges?: boolean } | null)?.badges;
			if (!on) return null;
			const [member] = await db
				.select({ id: tables.workspace_members.id })
				.from(tables.workspace_members)
				.where(
					and(
						eq(tables.workspace_members.id, args.memberId),
						eq(tables.workspace_members.workspace_id, w.id),
					),
				);
			return member ? badgesOf(member.id) : [];
		},
		myFocus: async (w: { memberId?: string }, args: { since: string }) => {
			const since = new Date(args.since);
			if (!w.memberId || Number.isNaN(since.getTime()))
				return { seconds: 0, sessions: 0 };
			const [row] = await db
				.select({
					seconds: SECONDS,
					// a session counts once it ran its full length; stopping early still logs the time
					sessions: sql<number>`(count(*) filter (where ${ENDED} >= ${e.focus_until}))::int`,
				})
				.from(e)
				.where(
					and(
						eq(e.member_id, w.memberId),
						isNotNull(e.focus_until),
						gte(e.started_at, since),
					),
				);
			return row ?? { seconds: 0, sessions: 0 };
		},
	},
	Mutation: {
		startTimer: async (
			_: unknown,
			args: { slug: string; taskId: string; focusSeconds?: number | null },
			ctx: GraphQLContext,
		) => {
			const secs = args.focusSeconds;
			if (
				secs != null &&
				!(Number.isInteger(secs) && secs >= 1 && secs <= 3 * 3600)
			)
				badInput("A focus session is at most 3 hours");
			const { workspace, task } = await requireTask(
				ctx,
				args.slug,
				args.taskId,
				"edit",
			);
			const member = workspace.memberId ?? "";
			await db.transaction(async (tx) => {
				await stopRunning(tx, member);
				// a start at the same moment (another tab, an agent) already got the one running timer
				await tx
					.insert(tables.time_entry)
					.values({
						task_id: task.id,
						member_id: member,
						focus_until: secs
							? sql`now() + make_interval(secs => ${secs})`
							: null,
					})
					.onConflictDoNothing();
			});
			waitUntil(pushTimer(requireUser(ctx).id, args.slug, member));
			return true;
		},
		unlockLook: async (
			_: unknown,
			args: { slug: string; item: string },
			ctx: GraphQLContext,
		) => {
			const user = requireUser(ctx);
			const [w] = await findWorkspaces(user.id, args.slug);
			if (!w?.memberId) badInput("Workspace not found");
			if (!(w.settings as { xp?: boolean } | null)?.xp)
				badInput("XP is off in this workspace");
			if (!isShopItem(args.item)) badInput("There's no such look");
			const now = await memberLevel(w.id, user.id, w.memberId);
			if (now.unlocks.includes(args.item)) return now;
			const price = shopPrice(args.item);
			if (now.coins < price) badInput(`That needs ${price} coins`);
			// shortcut: two buys at the same instant could both pass the balance check; fine for cosmetics
			await db
				.insert(tables.member_unlock)
				.values({ member_id: w.memberId, item: args.item, cost: price })
				.onConflictDoNothing();
			return memberLevel(w.id, user.id, w.memberId);
		},
		stopTimer: async (
			_: unknown,
			args: { slug: string },
			ctx: GraphQLContext,
		) => {
			const [workspace] = await findWorkspaces(requireUser(ctx).id, args.slug);
			if (!workspace) badInput("Workspace not found");
			await stopRunning(db, workspace.memberId ?? "");
			waitUntil(
				pushTimer(requireUser(ctx).id, args.slug, workspace.memberId ?? ""),
			);
			return true;
		},
		addComment: async (
			_: unknown,
			args: { slug: string; taskId: string; text: string },
			ctx: GraphQLContext,
		) => {
			const text = args.text.trim();
			if (!text) badInput("Write a comment first");
			if (text.length > 10_000)
				badInput("Keep comments under 10,000 characters");
			const { user, workspace, task } = await requireTask(
				ctx,
				args.slug,
				args.taskId,
				"comment",
			);
			const [row] = await db
				.insert(tables.comment)
				.values({
					entity_type: "task",
					entity_id: task.id,
					author_id: workspace.memberId ?? "",
					content: text,
				})
				.returning({ id: tables.comment.id });
			if (!row) throw createError("Comment insert returned nothing");
			await logActivity(db, {
				workspace_id: workspace.id,
				actor_id: user.id,
				kind: "task",
				verb: "commented on",
				target: task.name,
				project_id: task.project_id,
				task_id: task.id,
			});
			await notifyComment(workspace.id, user.id, task, text);
			queueCommentSync(row.id);
			return oneComment(row.id, user.id);
		},

		deleteComment: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { comment, workspace, right } = await requireComment(
				ctx,
				args.slug,
				args.id,
			);
			// your own comments, or anyone's with full access to the project
			if (comment.author_id !== workspace.memberId && !hasRight(right, "full"))
				forbidden();
			await db
				.update(tables.comment)
				.set({ deleted_at: new Date() })
				.where(eq(tables.comment.id, comment.id));
			queueCommentSync(comment.id);
			return true;
		},

		reactToComment: async (
			_: unknown,
			args: { slug: string; id: string; emoji: string },
			ctx: GraphQLContext,
		) => {
			if (!isEmoji(args.emoji)) badInput("Pick an emoji");
			const { comment, workspace, user } = await requireComment(
				ctx,
				args.slug,
				args.id,
			);
			const used = Object.entries(
				(comment.reactions ?? {}) as Record<string, string[]>,
			).filter(([, ids]) => ids.length > 0);
			if (
				!used.some(([emoji]) => emoji === args.emoji) &&
				used.length >= MAX_REACTIONS
			)
				badInput(
					`A comment can have up to ${MAX_REACTIONS} different reactions`,
				);
			const me = workspace.memberId ?? "";
			const list = sql`coalesce(${tables.comment.reactions} -> ${args.emoji}::text, '[]'::jsonb)`;
			// toggled in one statement, so two people reacting at once both count
			await db
				.update(tables.comment)
				.set({
					reactions: sql`jsonb_set(${tables.comment.reactions}, array[${args.emoji}::text], case when ${list} ? ${me}::text then ${list} - ${me}::text else ${list} || to_jsonb(${me}::text) end)`,
				})
				.where(eq(tables.comment.id, comment.id));
			return oneComment(comment.id, user.id);
		},

		attachmentUpload: async (
			_: unknown,
			args: { slug: string; taskId?: string | null; projectId?: string | null },
			ctx: GraphQLContext,
		) => {
			const target = await fileTarget(ctx, args.slug, args);
			const { cloud, key, secret } = cloudinary();
			const params = {
				folder: target.folder,
				public_id: fileId(),
				timestamp: Math.floor(Date.now() / 1000),
			};
			return {
				url: `https://api.cloudinary.com/v1_1/${cloud}/auto/upload`,
				apiKey: key,
				timestamp: params.timestamp,
				signature: signCloudinary(params, secret),
				publicId: params.public_id,
				folder: params.folder,
			};
		},

		addAttachment: async (
			_: unknown,
			args: {
				slug: string;
				taskId?: string | null;
				projectId?: string | null;
				name: string;
				url: string;
				mime?: string | null;
				size: number;
			},
			ctx: GraphQLContext,
		) => {
			const target = await fileTarget(ctx, args.slug, args);
			const { cloud } = cloudinary();
			// only files we signed a slot for: our Cloudinary account and this task or project folder
			if (!isUploadUrl(args.url, cloud, target.folder))
				badInput("That file didn't come from this upload");
			await checkUploadedSize(args.url);
			const name = z.string().trim().min(1).max(255).safeParse(args.name);
			if (!name.success) badInput("The file needs a name");
			const [row] = await db
				.insert(tables.task_attachment)
				.values({
					project_id: target.projectId,
					task_id: target.task?.id ?? null,
					name: name.data,
					url: args.url,
					mime: args.mime?.slice(0, 120) ?? null,
					size: Math.max(0, Math.min(args.size, 2 ** 31 - 1)),
					uploaded_by: target.workspace.memberId ?? null,
				})
				.returning();
			if (!row) throw createError("Attachment insert returned nothing");
			await logActivity(db, {
				workspace_id: target.workspace.id,
				actor_id: target.userId,
				kind: target.task ? "task" : "project",
				verb: target.task ? "added a file to" : "uploaded a file to",
				target: target.task?.name ?? target.projectTitle,
				extra: name.data,
				project_id: target.projectId,
				task_id: target.task?.id ?? null,
			});
			return attachmentShape(row);
		},

		renameAttachment: async (
			_: unknown,
			args: { slug: string; id: string; name: string },
			ctx: GraphQLContext,
		) => {
			const file = await requireFile(ctx, args.slug, args.id);
			const name = z
				.string()
				.trim()
				.min(1, "The file needs a name")
				.max(255)
				.safeParse(args.name);
			if (!name.success)
				badInput(name.error.issues[0]?.message ?? "Invalid name");
			const [row] = await db
				.update(tables.task_attachment)
				.set({ name: name.data })
				.where(eq(tables.task_attachment.id, file.id))
				.returning();
			if (!row) badInput("File not found");
			return attachmentShape(row);
		},

		removeAttachment: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const file = await requireFile(ctx, args.slug, args.id);
			await db
				.update(tables.task_attachment)
				.set({ deleted_at: new Date() })
				.where(eq(tables.task_attachment.id, file.id));
			return true;
		},

		saveView: async (
			_: unknown,
			args: {
				slug: string;
				projectId: string;
				name: string;
				type: string;
				filters: unknown;
			},
			ctx: GraphQLContext,
		) => {
			const { workspace, project } = await requireProject(
				ctx,
				args.slug,
				args.projectId,
				{
					right: "edit",
				},
			);
			const [row] = await db
				.insert(tables.saved_view)
				.values({
					project_id: project.id,
					name: parseOr(VIEW_NAME, args.name),
					type: parseOr(VIEW_TYPES, args.type),
					filters: parseOr(FILTERS, args.filters),
					created_by: workspace.memberId ?? null,
				})
				.returning();
			if (!row) throw createError("View insert returned nothing");
			return viewShape(row);
		},

		renameView: async (
			_: unknown,
			args: { slug: string; id: string; name: string },
			ctx: GraphQLContext,
		) => {
			const view = await requireView(ctx, args.slug, args.id);
			const [row] = await db
				.update(tables.saved_view)
				.set({ name: parseOr(VIEW_NAME, args.name) })
				.where(eq(tables.saved_view.id, view.id))
				.returning();
			if (!row) badInput("View not found");
			return viewShape(row);
		},

		deleteView: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const view = await requireView(ctx, args.slug, args.id);
			await db
				.update(tables.saved_view)
				.set({ deleted_at: new Date() })
				.where(eq(tables.saved_view.id, view.id));
			return true;
		},
	},
};

function parseOr<T>(schema: z.ZodType<T>, value: unknown): T {
	const result = schema.safeParse(value);
	if (!result.success)
		badInput(result.error.issues[0]?.message ?? "Invalid input");
	return result.data;
}

async function requireView(ctx: GraphQLContext, slug: string, id: string) {
	const [view] = await db
		.select()
		.from(tables.saved_view)
		.where(
			and(eq(tables.saved_view.id, id), isNull(tables.saved_view.deleted_at)),
		);
	if (!view) badInput("View not found");
	await requireProject(ctx, slug, view.project_id, { right: "edit" });
	return view;
}

/** Where an upload goes: a task you can edit, or a project you can edit. */
async function fileTarget(
	ctx: GraphQLContext,
	slug: string,
	args: { taskId?: string | null; projectId?: string | null },
) {
	if (args.taskId) {
		const { user, workspace, task } = await requireTask(
			ctx,
			slug,
			args.taskId,
			"edit",
		);
		return {
			userId: user.id,
			workspace,
			task,
			projectId: task.project_id,
			projectTitle: "",
			folder: `zadaci/tasks/${task.id}`,
		};
	}
	if (!args.projectId) badInput("Pick a task or a project for the file");
	const { user, workspace, project } = await requireProject(
		ctx,
		slug,
		args.projectId,
		{
			right: "edit",
		},
	);
	return {
		userId: user.id,
		workspace,
		task: null,
		projectId: project.id,
		projectTitle: project.title,
		folder: `zadaci/projects/${project.id}`,
	};
}

/** A file in a project the viewer can edit. */
async function requireFile(ctx: GraphQLContext, slug: string, id: string) {
	const [file] = await db
		.select()
		.from(tables.task_attachment)
		.where(
			and(
				eq(tables.task_attachment.id, id),
				isNull(tables.task_attachment.deleted_at),
			),
		);
	if (!file) badInput("File not found");
	await requireProject(ctx, slug, file.project_id, { right: "edit" });
	return file;
}
