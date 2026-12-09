import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import {
	DUE_REMINDER,
	localClock,
	pruneOld,
	runDaily,
} from "../src/lib/daily.server";
import { authorized } from "../src/routes/api/cron/daily";
import { cleanup, gql, makeUser, makeWorkspace, captureLogs } from "./helpers";

after(cleanup);

test("each person's morning follows their own time zone", () => {
	const now = new Date("2026-10-21T05:30:00Z"); // a Wednesday
	assert.deepEqual(localClock("Africa/Nairobi", now), {
		day: "2026-10-21",
		hour: 8,
		weekend: false,
		monday: false,
	});
	assert.equal(localClock("", now).hour, 5, "no time zone counts as UTC");
	assert.equal(
		localClock("Not/AZone", now).hour,
		5,
		"a broken time zone counts as UTC",
	);
	assert.equal(
		localClock("Pacific/Kiritimati", new Date("2026-10-23T12:00:00Z")).weekend,
		true,
	);
});

test("the cron endpoint only answers to the secret", () => {
	assert.equal(authorized("Bearer s3cret", "s3cret"), true);
	assert.equal(authorized("Bearer wrong", "s3cret"), false);
	assert.equal(authorized(null, "s3cret"), false);
	assert.equal(
		authorized("Bearer ", ""),
		false,
		"no secret configured locks the endpoint",
	);
});

test("due tomorrow, due today and newly overdue tasks get one reminder at the chosen hour, never twice", async () => {
	const owner = await makeUser("owner");
	await db
		.update(tables.user)
		.set({ preferences: { autoTz: "Africa/Nairobi", digestHour: "9" } })
		.where(eq(tables.user.id, owner.id));
	const { slug } = await makeWorkspace(owner);
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { members { id isMe } projects { id } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const me = ws.members.find((m: { isMe: boolean }) => m.isMe).id;
	const create = (title: string, dueDate: string) =>
		gql(
			owner,
			`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`,
			{
				s: slug,
				i: { projectId: ws.projects[0].id, title, assigneeId: me, dueDate },
			},
		);
	const id = async (title: string, day: string) =>
		(await create(title, day)).data?.createTask.id as string;
	const tomorrow = await id("Pricing copy", "2026-10-22");
	const today = await id("Standup notes", "2026-10-21");
	const lateYesterday = await id("Invoice", "2026-10-20");
	await id("Old report", "2026-10-18"); // overdue for days: already reminded, no nagging
	await id("Later", "2026-10-25");
	const reminders = async () =>
		(
			await db
				.select({
					task: tables.notification.task_id,
					text: tables.notification.text,
				})
				.from(tables.notification)
				.where(
					and(
						eq(tables.notification.user_id, owner.id),
						eq(tables.notification.type, "update"),
					),
				)
		)
			.filter((r) => r.text.startsWith("is "))
			.sort((a, b) => a.text.localeCompare(b.text));

	await runDaily(new Date("2026-10-21T05:30:00Z")); // 8:30 in Nairobi: before their 9:00
	assert.equal((await reminders()).length, 0);

	// a run out of time takes nobody on, so nobody is marked done without their reminders
	await runDaily(new Date("2026-10-21T06:30:00Z"), 0);
	assert.equal((await reminders()).length, 0);
	await runDaily(new Date("2026-10-21T06:30:00Z")); // 9:30
	assert.deepEqual(await reminders(), [
		{ task: today, text: "is due today" },
		{ task: tomorrow, text: "is due tomorrow" },
		{ task: lateYesterday, text: "is overdue" },
	]);

	await runDaily(new Date("2026-10-21T07:30:00Z")); // the next hourly run
	assert.equal(
		(await reminders()).length,
		3,
		"a later run the same day sends nothing again",
	);
});

test("overdue alerts follow the 'When my task is overdue' setting", async () => {
	const owner = await makeUser("owner");
	await db
		.update(tables.user)
		.set({ preferences: { notif: { assign_over: false } } })
		.where(eq(tables.user.id, owner.id));
	const { slug } = await makeWorkspace(owner);
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { members { id isMe } projects { id } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const me = ws.members.find((m: { isMe: boolean }) => m.isMe).id;
	const add = (title: string, dueDate: string) =>
		gql(
			owner,
			`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`,
			{
				s: slug,
				i: { projectId: ws.projects[0].id, title, assigneeId: me, dueDate },
			},
		);
	await add("Late", "2026-11-03");
	await add("Today", "2026-11-04");
	await runDaily(new Date("2026-11-04T12:00:00Z"));
	const texts = (
		await db
			.select({ text: tables.notification.text })
			.from(tables.notification)
			.where(eq(tables.notification.user_id, owner.id))
	).map((r) => r.text);
	assert.ok(
		texts.includes(DUE_REMINDER[0].text),
		"today's reminder still comes",
	);
	assert.ok(
		!texts.includes(DUE_REMINDER[-1].text),
		"no overdue alert when it's turned off",
	);
});

test("the saved browser zone must be a real time zone", async () => {
	const user = await makeUser("tz");
	const save = (patch: object) =>
		gql(user, `mutation($p: JSON!) { updatePreferences(patch: $p) }`, {
			p: patch,
		});
	assert.equal(
		(await save({ autoTz: "Europe/Berlin", digestHour: "7" })).data
			?.updatePreferences.digestHour,
		"7",
	);
	assert.ok(
		(await save({ autoTz: "Mars/Olympus" })).errors,
		"unknown zones are refused",
	);
	assert.ok((await save({ digestHour: "24" })).errors, "hours stop at 23");
});

test("the account keeps its theme and accent, so every device can follow it", async () => {
	const user = await makeUser("look");
	const save = (patch: object) =>
		gql(user, `mutation($p: JSON!) { updatePreferences(patch: $p) }`, {
			p: patch,
		});
	const saved = (await save({ theme: "dark", accent: "forest" })).data
		?.updatePreferences;
	assert.equal(saved.theme, "dark");
	assert.equal(saved.accent, "forest");
	assert.ok(
		(await save({ accent: "neon" })).errors,
		"unknown accents are refused",
	);
	assert.ok(
		(await save({ theme: "dim" })).errors,
		"unknown themes are refused",
	);
});

test("if one person's reminders fail, the next hourly run tries them again", async () => {
	const owner = await makeUser("owner");
	await db
		.update(tables.user)
		.set({ preferences: { autoTz: "UTC", digestHour: "9" } })
		.where(eq(tables.user.id, owner.id));
	const { slug } = await makeWorkspace(owner);
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { members { id isMe } projects { id } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const me = ws.members.find((m: { isMe: boolean }) => m.isMe).id;
	await gql(
		owner,
		`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`,
		{
			s: slug,
			i: {
				projectId: ws.projects[0].id,
				title: "Ship it",
				assigneeId: me,
				dueDate: "2026-12-02",
			},
		},
	);
	const mine = () =>
		db
			.select()
			.from(tables.notification)
			.where(
				and(
					eq(tables.notification.user_id, owner.id),
					eq(tables.notification.text, "is due today"),
				),
			);
	const claimed = () =>
		db
			.select()
			.from(tables.daily_sent)
			.where(
				and(
					eq(tables.daily_sent.user_id, owner.id),
					eq(tables.daily_sent.day, "2026-12-02"),
				),
			);
	const now = new Date("2026-12-02T09:30:00Z");

	// the reminder write fails for this person
	const real = db.insert.bind(db);
	const insert = mock.method(db, "insert", ((table: unknown) => {
		if (table === tables.notification) throw new Error("database hiccup");
		return real(table as never);
	}) as typeof db.insert);
	const error = captureLogs();
	try {
		await runDaily(now);
	} finally {
		insert.mock.restore();
		error.restore();
	}
	assert.equal((await claimed()).length, 0, "the day is handed back");
	assert.equal((await mine()).length, 0);

	await runDaily(now);
	assert.equal((await mine()).length, 1, "the next run sends it");
});

test("the hourly run deletes rows nobody reads again, and keeps the recent ones", async () => {
	const owner = await makeUser("pruner");
	const { slug } = await makeWorkspace(owner);
	const [ws] = await db
		.select({ id: tables.workspace.id })
		.from(tables.workspace)
		.where(eq(tables.workspace.slug, slug));
	const now = new Date("2026-12-02T09:00:00Z");
	const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
	await db.insert(tables.daily_sent).values([
		{ user_id: owner.id, day: "2026-10-01", created_at: daysAgo(60) },
		{ user_id: owner.id, day: "2026-12-01", created_at: daysAgo(1) },
	]);
	const note = { user_id: owner.id, workspace_id: ws.id, type: "update" };
	await db.insert(tables.notification).values([
		{ ...note, text: "old read", read_at: daysAgo(100) },
		{ ...note, text: "old unread", created_at: daysAgo(100) },
		{ ...note, text: "recent read", read_at: daysAgo(5) },
	]);
	const key = `prune-${owner.id}`;
	await db.insert(tables.rateLimit).values([
		{
			id: `${key}-a`,
			key: `${key}-a`,
			count: 1,
			lastRequest: daysAgo(3).getTime(),
		},
		{ id: `${key}-b`, key: `${key}-b`, count: 1, lastRequest: now.getTime() },
	]);

	await pruneOld(now);

	const days = await db
		.select({ day: tables.daily_sent.day })
		.from(tables.daily_sent)
		.where(eq(tables.daily_sent.user_id, owner.id));
	assert.deepEqual(
		days.map((d) => d.day),
		["2026-12-01"],
	);
	const texts = (
		await db
			.select({ text: tables.notification.text })
			.from(tables.notification)
			.where(eq(tables.notification.user_id, owner.id))
	).map((n) => n.text);
	assert.ok(!texts.includes("old read"));
	assert.ok(texts.includes("old unread") && texts.includes("recent read"));
	const limits = await db
		.select({ id: tables.rateLimit.id })
		.from(tables.rateLimit)
		.where(eq(tables.rateLimit.id, `${key}-b`));
	assert.equal(limits.length, 1);
});
