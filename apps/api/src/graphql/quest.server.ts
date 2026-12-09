import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { announceChat } from "../lib/realtime.server";

// Team quests (ZAD-151): a shared weekly goal of tasks to close, set in workspace settings
// (settings.quest, 0 = off). Weeks start Monday 00:00 UTC; subtasks don't count. Reaching it
// posts once a week in #general, by whoever closed the task that got there.

type Ws = { id: string; settings?: unknown };

/** The Monday (UTC) this week started, as YYYY-MM-DD and as a moment. */
export function questWeek(now = new Date()) {
	const start = new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
	);
	start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
	return { key: start.toISOString().slice(0, 10), start };
}

const goalOf = (w: Ws) =>
	Number((w.settings as { quest?: number } | null)?.quest) || 0;

/** This week's goal and tasks closed so far; null while quests are off. */
export async function questOf(w: Ws) {
	const goal = goalOf(w);
	if (!goal) return null;
	const t = tables.task;
	const [row] = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(t)
		.innerJoin(tables.project, eq(tables.project.id, t.project_id))
		.where(
			and(
				eq(tables.project.workspace_id, w.id),
				isNull(t.parent_task_id),
				isNull(t.deleted_at),
				sql`${t.status} = 'completed'`,
				gte(t.completed_at, questWeek().start),
			),
		);
	return { goal, done: row?.n ?? 0 };
}

/** After tasks are closed: if that reached the goal, the closer celebrates in #general. */
export async function celebrateQuest(workspaceId: string, memberId: string) {
	const [w] = await db
		.select({ id: tables.workspace.id, settings: tables.workspace.settings })
		.from(tables.workspace)
		.where(eq(tables.workspace.id, workspaceId));
	if (!w) return;
	const quest = await questOf(w);
	if (!quest || quest.done < quest.goal) return;
	const { key } = questWeek();
	// one post a week: only the request that claims this week goes on
	const claimed = await db
		.update(tables.workspace)
		.set({
			settings: sql`coalesce(${tables.workspace.settings}, '{}'::jsonb) || jsonb_build_object('questWon', ${key}::text)`,
		})
		.where(
			and(
				eq(tables.workspace.id, w.id),
				sql`coalesce(${tables.workspace.settings}->>'questWon', '') <> ${key}`,
			),
		)
		.returning({ id: tables.workspace.id });
	if (!claimed.length) return;
	const c = tables.chat_channel;
	const general = and(
		eq(c.workspace_id, w.id),
		eq(c.kind, "channel"),
		eq(c.name, "general"),
		isNull(c.team_id),
	);
	let [channel] = await db.select().from(c).where(general);
	if (!channel) {
		await db
			.insert(c)
			.values({
				workspace_id: w.id,
				kind: "channel",
				name: "general",
				topic:
					"Everyone in the workspace, for anything that isn't about one project.",
			})
			.onConflictDoNothing();
		[channel] = await db.select().from(c).where(general);
	}
	if (!channel || channel.archived_at) return;
	const [message] = await db
		.insert(tables.chat_message)
		.values({
			channel_id: channel.id,
			author_id: memberId,
			body: `🎉 Team quest done: we closed ${quest.goal} tasks this week. Nice work, everyone!`,
		})
		.returning({ id: tables.chat_message.id });
	if (message) announceChat(w.id, channel.id, { type: "new", id: message.id });
}
