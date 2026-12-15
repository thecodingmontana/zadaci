import assert from "node:assert/strict";
import { after, test } from "node:test";
import { eq } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { handlers } from "../src/routes/api/calendar";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

const get = (url: string) =>
	handlers.GET({
		request: new Request(url),
		params: { token: url.split("/").pop() ?? "" },
	});

test("calendar feed: a private .ics of the viewer's open tasks with due dates", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const Q = `query($s: String!) { workspace(slug: $s) { memberId calendarFeed tasks { id status } } }`;
	const ws = (await gql(owner, Q, { s: slug })).data?.workspace;
	assert.match(ws.calendarFeed, /\/api\/calendar\/[0-9a-f]{32}\.ics$/);
	const again = (await gql(owner, Q, { s: slug })).data?.workspace;
	assert.equal(again.calendarFeed, ws.calendarFeed, "the same link every time");

	assert.ok(ws.memberId);
	const [open, done] = ws.tasks.filter(
		(t: { status: string }) => t.status !== "completed",
	);
	await db
		.update(tables.task)
		.set({
			name: "Ship, then; rest \\ ok",
			due_date: new Date("2026-12-24T00:00:00Z"),
		})
		.where(eq(tables.task.id, open.id));
	await db
		.update(tables.task)
		.set({
			due_date: new Date("2026-12-25T00:00:00Z"),
			status: "completed" as never,
		})
		.where(eq(tables.task.id, done.id));
	await db
		.insert(tables.task_assignees)
		.values([
			{ task_id: open.id, member_id: ws.memberId, assigned_at: new Date() },
			{ task_id: done.id, member_id: ws.memberId, assigned_at: new Date() },
		])
		.onConflictDoNothing();

	const res = await get(ws.calendarFeed);
	assert.equal(res.status, 200);
	assert.match(res.headers.get("content-type") ?? "", /text\/calendar/);
	const ics = await res.text();
	assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
	assert.match(ics, new RegExp(`UID:${open.id}@zadaci`));
	assert.match(ics, /DTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20261225/);
	assert.ok(
		ics.includes(String.raw`SUMMARY:Ship\, then\; rest \\ ok`),
		"text is escaped",
	);
	assert.doesNotMatch(ics, new RegExp(done.id), "finished tasks drop off");

	assert.equal((await get("https://x/api/calendar/nope.ics")).status, 404);

	// unassigned: the task leaves the feed; removed from the workspace: the link stops working
	await db
		.update(tables.task_assignees)
		.set({ deleted_at: new Date() })
		.where(eq(tables.task_assignees.task_id, open.id));
	assert.doesNotMatch(
		await (await get(ws.calendarFeed)).text(),
		new RegExp(open.id),
	);
	await db
		.update(tables.workspace_members)
		.set({ deleted_at: new Date() })
		.where(eq(tables.workspace_members.id, ws.memberId));
	assert.equal((await get(ws.calendarFeed)).status, 404);
});

test("calendar feed: tasks in a project the person can no longer see drop off", async () => {
	const owner = await makeUser("owner");
	const amina = await makeUser("amina");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(amina, inviteCode);
	const Q = `query($s: String!) { workspace(slug: $s) { memberId calendarFeed tasks { id projectId } } }`;
	const ws = (await gql(amina, Q, { s: slug })).data?.workspace;
	const [task] = ws.tasks;
	await db
		.update(tables.task)
		.set({ due_date: new Date("2026-12-24T00:00:00Z") })
		.where(eq(tables.task.id, task.id));
	await db
		.insert(tables.task_assignees)
		.values({
			task_id: task.id,
			member_id: ws.memberId,
			assigned_at: new Date(),
		})
		.onConflictDoNothing();
	const feed = async () => (await get(ws.calendarFeed)).text();
	assert.match(
		await feed(),
		new RegExp(task.id),
		"a workspace project: in the feed",
	);

	// the project goes private without her: still assigned, but out of her feed
	await db
		.update(tables.project)
		.set({ access: "private" as never })
		.where(eq(tables.project.id, task.projectId));
	assert.doesNotMatch(await feed(), new RegExp(task.id));
});
