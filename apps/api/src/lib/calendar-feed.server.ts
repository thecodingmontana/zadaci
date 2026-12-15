import { randomBytes } from "node:crypto";
import { and, asc, eq, isNotNull, isNull, notInArray } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { STATUS } from "@zadaci/db/enums";
import { projectScope } from "../graphql/schema.server";
import { MCP_RESOURCE } from "./auth";

// Calendar feed (ZAD-156): a private .ics link per person per workspace that Google, Apple and
// Outlook calendars subscribe to. It lists the open tasks assigned to them that have a due date,
// as all-day events. Anyone holding the link can read those task names, so it's never shown
// to anyone but its owner.
// shortcut: milestones and two-way Google Calendar sync aren't in it; add them if asked.

const origin = new URL(MCP_RESOURCE).origin;
const t = tables.task;

/** The viewer's feed link, made on first ask. */
export async function calendarFeedUrl(memberId: string) {
	await db
		.insert(tables.calendar_feed)
		.values({ token: randomBytes(16).toString("hex"), member_id: memberId })
		.onConflictDoNothing();
	const [row] = await db
		.select({ token: tables.calendar_feed.token })
		.from(tables.calendar_feed)
		.where(eq(tables.calendar_feed.member_id, memberId));
	return row ? `${origin}/api/calendar/${row.token}.ics` : null;
}

// RFC 5545: escape \ ; , and newlines, and fold lines at 75 characters
const esc = (s: string) =>
	s.replace(/[;,\\]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
const fold = (line: string) => line.match(/.{1,74}/gu)?.join("\r\n ") ?? line;
const day = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");

/** The .ics text for a feed token; null for a link that doesn't exist (or was removed). */
export async function calendarIcs(token: string) {
	const [feed] = await db
		.select({
			memberId: tables.calendar_feed.member_id,
			role: tables.workspace_members.role,
			workspaceId: tables.workspace.id,
			settings: tables.workspace.settings,
			slug: tables.workspace.slug,
			name: tables.workspace.name,
		})
		.from(tables.calendar_feed)
		.innerJoin(
			tables.workspace_members,
			eq(tables.workspace_members.id, tables.calendar_feed.member_id),
		)
		.innerJoin(
			tables.workspace,
			eq(tables.workspace.id, tables.workspace_members.workspace_id),
		)
		.where(
			and(
				eq(tables.calendar_feed.token, token),
				// a removed member's (or a deleted workspace's) link stops working
				isNull(tables.workspace_members.deleted_at),
				isNull(tables.workspace.deleted_at),
			),
		);
	if (!feed) return null;
	const rows = await db
		.select({
			id: t.id,
			name: t.name,
			due: t.due_date,
			projectId: t.project_id,
			project: tables.project.title,
		})
		.from(tables.task_assignees)
		.innerJoin(t, eq(t.id, tables.task_assignees.task_id))
		.innerJoin(tables.project, eq(tables.project.id, t.project_id))
		.where(
			and(
				eq(tables.task_assignees.member_id, feed.memberId),
				isNull(tables.task_assignees.deleted_at),
				isNotNull(t.due_date),
				notInArray(t.status, [STATUS.COMPLETED, STATUS.ABANDONED]),
				isNull(t.deleted_at),
				isNull(t.archived_at),
				isNull(tables.project.deleted_at),
				// still assigned in a project they were taken off (or that went private): left out
				projectScope(
					{
						id: feed.workspaceId,
						role: feed.role,
						memberId: feed.memberId,
						settings: feed.settings,
					},
					t.project_id,
				),
			),
		)
		.orderBy(asc(t.due_date))
		.limit(1000);
	const stamp = `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
	const lines = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Zadaci//Tasks//EN",
		"CALSCALE:GREGORIAN",
		`X-WR-CALNAME:${esc(`Zadaci · ${feed.name}`)}`,
		"REFRESH-INTERVAL;VALUE=DURATION:PT1H",
		...rows.flatMap((r) => {
			const due = r.due as Date;
			const next = new Date(due.getTime() + 86_400_000);
			const url = `${origin}/w/${feed.slug}/p/${r.projectId}?task=${r.id}`;
			return [
				"BEGIN:VEVENT",
				`UID:${r.id}@zadaci`,
				`DTSTAMP:${stamp}`,
				`DTSTART;VALUE=DATE:${day(due)}`,
				`DTEND;VALUE=DATE:${day(next)}`,
				`SUMMARY:${esc(r.name)}`,
				`DESCRIPTION:${esc(`${r.project}\n${url}`)}`,
				`URL:${url}`,
				"TRANSP:TRANSPARENT",
				"END:VEVENT",
			];
		}),
		"END:VCALENDAR",
	];
	return `${lines.map(fold).join("\r\n")}\r\n`;
}
