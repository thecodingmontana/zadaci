import { createError } from "evlog";
import { and, desc, eq, gte, isNotNull, isNull, lt } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { createElement } from "react";
import { db, tables } from "@zadaci/db";
import { sendEmail } from "./email.server";
import { recordError } from "./ops.server";
import { PREF_DEFAULTS } from "@zadaci/shared/lib/preferences";
import { weekLines } from "@zadaci/shared/lib/badges";
import { fromDay } from "@zadaci/shared/lib/projects";
import { sendPushes } from "./push.server";
import { SITE_URL } from "@zadaci/shared/lib/seo";
import { env } from "../env";

// The morning job behind /api/cron/daily, run hourly by a GitHub Action: once a person's
// local clock passes their digest hour (8:00 by default) it adds "due tomorrow" reminders
// to their inbox and, on weekdays, emails a digest of what's unread.

const DAY_MS = 86_400_000;

/** A person's local date, hour and weekday; an unknown or empty time zone counts as UTC. */
export function localClock(tz: string, now: Date) {
	let parts: Intl.DateTimeFormatPart[];
	try {
		parts = new Intl.DateTimeFormat("en-CA", {
			timeZone: tz || "UTC",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			weekday: "short",
			hourCycle: "h23",
		}).formatToParts(now);
	} catch {
		return localClock("UTC", now);
	}
	const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
	return {
		day: `${get("year")}-${get("month")}-${get("day")}`,
		hour: Number(get("hour")),
		weekend: get("weekday") === "Sat" || get("weekday") === "Sun",
		monday: get("weekday") === "Mon",
	};
}

/**
 * Deletes rows nobody reads again, so these tables stop growing forever: claimed mornings, expired
 * sign-in codes, stale rate-limit counters, and notifications read more than 90 days ago.
 * Activity stays: it is the project history people scroll back through.
 */
export async function pruneOld(now = new Date()) {
	const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
	const [daily, verification, limits, notifications] = await Promise.all([
		db
			.delete(tables.daily_sent)
			.where(lt(tables.daily_sent.created_at, ago(14)))
			.returning({ id: tables.daily_sent.user_id }),
		db
			.delete(tables.verification)
			.where(lt(tables.verification.expiresAt, ago(1)))
			.returning({ id: tables.verification.id }),
		db
			.delete(tables.rateLimit)
			.where(lt(tables.rateLimit.lastRequest, ago(1).getTime()))
			.returning({ id: tables.rateLimit.id }),
		db
			.delete(tables.notification)
			.where(
				and(
					isNotNull(tables.notification.read_at),
					lt(tables.notification.read_at, ago(90)),
				),
			)
			.returning({ id: tables.notification.id }),
	]);
	return {
		daily: daily.length,
		verification: verification.length,
		rateLimit: limits.length,
		notifications: notifications.length,
	};
}

type Person = { id: string; email: string; prefs: unknown };

/**
 * Runs the morning job for everyone whose morning it is and who hasn't had it today. Stops at
 * `deadline` before taking the next person, so the function isn't killed halfway through one;
 * whoever is left is picked up by the next hourly run.
 */
export async function runDaily(now = new Date(), deadline = Infinity) {
	// shortcut: scans every user each hour, fine for thousands; page through them past that
	const people = await db
		.select({
			id: tables.user.id,
			email: tables.user.email,
			prefs: tables.user.preferences,
		})
		.from(tables.user);
	// mornings already claimed, read once, so the people done today cost no write each hour
	const done = new Set(
		(
			await db
				.select({ id: tables.daily_sent.user_id, day: tables.daily_sent.day })
				.from(tables.daily_sent)
				.where(
					gte(
						tables.daily_sent.created_at,
						new Date(now.getTime() - 2 * DAY_MS),
					),
				)
		).map((r) => `${r.id} ${r.day}`),
	);
	const result = { people: 0, reminders: 0, digests: 0, weekly: 0 };
	for (const person of people) {
		const prefs = person.prefs as {
			tz?: string;
			autoTz?: string;
			digestHour?: string;
			notif?: Record<string, boolean>;
		} | null;
		const hour = Number(prefs?.digestHour ?? PREF_DEFAULTS.digestHour);
		const clock = localClock(prefs?.tz || prefs?.autoTz || "", now);
		if (clock.hour < hour || done.has(`${person.id} ${clock.day}`)) continue;
		if (Date.now() > deadline) break;
		// claiming the day first means a second, overlapping run skips this person
		const claimed = await db
			.insert(tables.daily_sent)
			.values({ user_id: person.id, day: clock.day })
			.onConflictDoNothing()
			.returning({ day: tables.daily_sent.day });
		if (!claimed.length) continue;
		const notif = { ...PREF_DEFAULTS.notif, ...prefs?.notif };
		try {
			result.reminders += await remindDue(person.id, clock.day, {
				push: notif.push_due,
				overdue: notif.assign_over,
			});
		} catch (error) {
			// hand the day back so the next hourly run tries again, and carry on with everyone else
			await db
				.delete(tables.daily_sent)
				.where(
					and(
						eq(tables.daily_sent.user_id, person.id),
						eq(tables.daily_sent.day, clock.day),
					),
				)
				.catch(() => {});
			await recordError(
				"cron",
				`reminders failed for a person: ${String(error)}`,
			);
			continue;
		}
		result.people++;
		const digestOn =
			prefs?.notif?.email_digest ?? PREF_DEFAULTS.notif.email_digest;
		if (digestOn && !clock.weekend) {
			// Monday's digest also covers the weekend
			const since = new Date(now.getTime() - (clock.monday ? 3 : 1) * DAY_MS);
			// a failed digest is skipped for today (retrying would send the reminders twice)
			try {
				if (await sendDigest(person, since, hour)) result.digests++;
			} catch (error) {
				await recordError(
					"cron",
					`digest failed for a person: ${String(error)}`,
				);
			}
		}
		if (clock.monday && notif.email_weekly) {
			try {
				if (await sendWeekly(person, prefs?.tz || prefs?.autoTz || "UTC"))
					result.weekly++;
			} catch (error) {
				await recordError(
					"cron",
					`weekly recap failed for a person: ${String(error)}`,
				);
			}
		}
	}
	return result;
}

// Monday's recap of the person's last week, one block per workspace where something happened
async function sendWeekly(person: Person, tz: string) {
	// loaded here: the GraphQL modules import this one, and a top-level import would be a cycle
	const { weekRecap } = await import("../graphql/task-extras.server");
	const rows = await db
		.select({
			id: tables.workspace.id,
			name: tables.workspace.name,
			slug: tables.workspace.slug,
			settings: tables.workspace.settings,
			memberId: tables.workspace_members.id,
		})
		.from(tables.workspace_members)
		.innerJoin(
			tables.workspace,
			eq(tables.workspace.id, tables.workspace_members.workspace_id),
		)
		.where(
			and(
				eq(tables.workspace_members.user_id, person.id),
				isNull(tables.workspace_members.deleted_at),
				isNull(tables.workspace.deleted_at),
			),
		);
	const appUrl = (env.BETTER_AUTH_URL ?? SITE_URL).replace(/\/$/, "");
	const workspaces = (
		await Promise.all(
			rows.map(async (w) => ({
				name: w.name,
				link: `${appUrl}/w/${w.slug}`,
				lines: weekLines(await weekRecap(w, person.id, w.memberId, tz)),
			})),
		)
	).filter((w) => w.lines.length);
	if (!workspaces.length) return false;
	const settingsLink = `${appUrl}/w/${rows[0]!.slug}/settings?sec=notif-email`;
	const sent = await sendEmail(
		person.email,
		`Your week in Zadaci: ${workspaces[0]!.lines[0]}`,
		createElement((await import("../emails/weekly-recap")).default, {
			workspaces,
			settingsLink,
			baseUrl: SITE_URL,
		}),
		settingsLink,
	);
	if (!sent && env.RESEND_API_KEY)
		throw createError("the email service didn't send it");
	return sent;
}

// which reminder a due date gets, by its distance from today in days: -1 means it went overdue yesterday
export const DUE_REMINDER: Record<number, { text: string; title: string }> = {
	1: { text: "is due tomorrow", title: "Due tomorrow" },
	0: { text: "is due today", title: "Due today" },
	[-1]: { text: "is overdue", title: "Overdue" },
};

/**
 * Inbox reminders for this person's open tasks due tomorrow or today, and for ones that became
 * overdue yesterday (once, so a late task doesn't nag every morning).
 */
async function remindDue(
	userId: string,
	today: string,
	on: { push: boolean; overdue: boolean },
) {
	// due dates are stored as UTC midnight of the chosen day
	const start = fromDay(today).getTime();
	const rows = await db
		.select({
			task_id: tables.task.id,
			project_id: tables.task.project_id,
			workspace_id: tables.workspace_members.workspace_id,
			name: tables.task.name,
			slug: tables.workspace.slug,
			due: tables.task.due_date,
		})
		.from(tables.task_assignees)
		.innerJoin(
			tables.workspace_members,
			eq(tables.workspace_members.id, tables.task_assignees.member_id),
		)
		.innerJoin(tables.task, eq(tables.task.id, tables.task_assignees.task_id))
		.innerJoin(tables.project, eq(tables.project.id, tables.task.project_id))
		.innerJoin(
			tables.workspace,
			eq(tables.workspace.id, tables.workspace_members.workspace_id),
		)
		.where(
			and(
				eq(tables.workspace_members.user_id, userId),
				isNull(tables.workspace_members.deleted_at),
				isNull(tables.task_assignees.deleted_at),
				isNull(tables.task.deleted_at),
				isNull(tables.task.completed_at),
				isNull(tables.task.archived_at),
				isNull(tables.project.deleted_at),
				gte(tables.task.due_date, new Date(start - DAY_MS)),
				lt(tables.task.due_date, new Date(start + 2 * DAY_MS)),
			),
		);
	const due = rows
		.map((t) => ({
			...t,
			kind: DUE_REMINDER[
				Math.round(((t.due?.getTime() ?? 0) - start) / DAY_MS)
			],
			late: (t.due?.getTime() ?? 0) < start,
		}))
		.filter((t) => t.kind && (!t.late || on.overdue));
	if (!due.length) return 0;
	await db.insert(tables.notification).values(
		due.map((t) => ({
			user_id: userId,
			type: "update",
			text: t.kind.text,
			task_id: t.task_id,
			project_id: t.project_id,
			workspace_id: t.workspace_id,
		})),
	);
	// the reminders are saved: a push that fails now is logged, not thrown, else the day would be
	// handed back and the next run would save the same reminders again
	if (on.push) {
		const appUrl = (env.BETTER_AUTH_URL ?? SITE_URL).replace(/\/$/, "");
		await sendPushes(
			due.map((t) => ({
				userId,
				title: t.kind.title,
				body: t.name,
				url: `${appUrl}/w/${t.slug}/p/${t.project_id}?task=${t.task_id}`,
				tag: t.task_id,
				kind: "due",
				// Mark done from the notification
				category: "task" as const,
				data: { slug: t.slug, taskId: t.task_id },
			})),
		).catch((error) =>
			recordError("cron", `due-reminder push for a person: ${String(error)}`),
		);
	}
	return due.length;
}

/** Emails one summary of this person's unread notifications; false when there was nothing. */
async function sendDigest(person: Person, since: Date, hour: number) {
	const actor = alias(tables.user, "actor");
	const rows = await db
		.select({
			text: tables.notification.text,
			task_id: tables.notification.task_id,
			project_id: tables.notification.project_id,
			actor: actor.name,
			task: tables.task.name,
			slug: tables.workspace.slug,
			workspace: tables.workspace.name,
		})
		.from(tables.notification)
		.innerJoin(
			tables.workspace,
			eq(tables.workspace.id, tables.notification.workspace_id),
		)
		.leftJoin(actor, eq(actor.id, tables.notification.actor_id))
		.leftJoin(tables.task, eq(tables.task.id, tables.notification.task_id))
		.where(
			and(
				eq(tables.notification.user_id, person.id),
				isNull(tables.notification.read_at),
				gte(tables.notification.created_at, since),
			),
		)
		.orderBy(desc(tables.notification.created_at))
		.limit(30);
	if (!rows.length) return false;
	const appUrl = (env.BETTER_AUTH_URL ?? SITE_URL).replace(/\/$/, "");
	const items = rows.map((r) => {
		const about = r.task ? `“${r.task}”` : "";
		return {
			text: r.actor
				? `${r.actor} ${r.text}${about ? ` ${about}` : ""}`
				: [about, r.text].filter(Boolean).join(" "),
			workspace: r.workspace,
			link:
				r.task_id && r.project_id
					? `${appUrl}/w/${r.slug}/p/${r.project_id}?task=${r.task_id}`
					: `${appUrl}/w/${r.slug}/notifications`,
		};
	});
	const sent = await sendEmail(
		person.email,
		`Your Zadaci summary: ${items.length} ${items.length === 1 ? "update" : "updates"}`,
		createElement((await import("../emails/daily-digest")).default, {
			items,
			hour,
			settingsLink: `${appUrl}/w/${rows[0].slug}/settings?sec=notif-email`,
			baseUrl: SITE_URL,
		}),
		`${appUrl}/w/${rows[0].slug}/settings?sec=notif-email`,
	);
	// sendEmail answers false when it failed (or isn't set up): a lost digest goes to the error
	// log instead of being counted as sent
	if (!sent && env.RESEND_API_KEY)
		throw createError("the email service didn't send it");
	return sent;
}
