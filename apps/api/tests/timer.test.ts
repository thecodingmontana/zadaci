import assert from "node:assert/strict";
import { after, test } from "node:test";
import { and, eq, isNull } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

const TIME = `query($s: String!, $id: ID!) { workspace(slug: $s) { task(id: $id) { timeSpent myTimerStartedAt } } }`;
const START = `mutation($s: String!, $t: ID!) { startTimer(slug: $s, taskId: $t) }`;

test("one running timer per person; time adds up and a forgotten timer counts 12 hours at most", async () => {
	const owner = await makeUser("owner");
	const { slug, inviteCode } = await makeWorkspace(owner);
	const tasks = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { tasks { id } } }`,
			{ s: slug },
		)
	).data?.workspace.tasks;
	const [a, b] = tasks;

	assert.equal(
		(await gql(owner, START, { s: slug, t: a.id })).data?.startTimer,
		true,
	);
	assert.ok(
		(await gql(owner, TIME, { s: slug, id: a.id })).data?.workspace.task
			.myTimerStartedAt,
		"running on A",
	);
	await gql(owner, START, { s: slug, t: b.id });
	assert.equal(
		(await gql(owner, TIME, { s: slug, id: a.id })).data?.workspace.task
			.myTimerStartedAt,
		null,
		"starting B stopped A",
	);

	// pretend B's timer was left running for two days
	await db
		.update(tables.time_entry)
		.set({ started_at: new Date(Date.now() - 48 * 3600_000) })
		.where(eq(tables.time_entry.task_id, b.id));
	await gql(owner, `mutation($s: String!) { stopTimer(slug: $s) }`, {
		s: slug,
	});
	const spent = (await gql(owner, TIME, { s: slug, id: b.id })).data?.workspace
		.task;
	assert.equal(spent.myTimerStartedAt, null);
	assert.equal(spent.timeSpent, 12 * 3600, "capped at 12 hours");

	const guest = await makeUser("viewer");
	await join(guest, inviteCode);
	assert.ok(
		(await gql(await makeUser("outsider"), START, { s: slug, t: a.id })).errors,
		"outsiders can't log time",
	);
});

test("two starts at the same moment (two tabs, an agent) leave one running timer", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const [a, b] = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { tasks { id } } }`,
			{ s: slug },
		)
	).data?.workspace.tasks;
	const results = await Promise.all([
		gql(owner, START, { s: slug, t: a.id }),
		gql(owner, START, { s: slug, t: b.id }),
		gql(owner, START, { s: slug, t: a.id }),
	]);
	for (const r of results)
		assert.equal(r.errors, undefined, JSON.stringify(r.errors));
	const memberId = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { members { id isMe } } }`,
			{ s: slug },
		)
	).data?.workspace.members.find((m: { isMe: boolean }) => m.isMe).id;
	const running = await db
		.select()
		.from(tables.time_entry)
		.where(
			and(
				eq(tables.time_entry.member_id, memberId),
				isNull(tables.time_entry.ended_at),
			),
		);
	assert.equal(running.length, 1, "time isn't counted twice");
});

test("myTimer is the viewer's own running timer, with its task, and none once stopped", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const MINE = `query($s: String!) { workspace(slug: $s) { myTimer { taskId taskName projectId startedAt } tasks { id name projectId } } }`;
	const before = (await gql(owner, MINE, { s: slug })).data?.workspace;
	assert.equal(before.myTimer, null, "nothing running yet");
	const [a] = before.tasks;
	await gql(owner, START, { s: slug, t: a.id });
	const mine = (await gql(owner, MINE, { s: slug })).data?.workspace.myTimer;
	assert.deepEqual(
		{ taskId: mine.taskId, taskName: mine.taskName, projectId: mine.projectId },
		{ taskId: a.id, taskName: a.name, projectId: a.projectId },
	);
	assert.ok(Date.parse(mine.startedAt) <= Date.now());
	await gql(owner, `mutation($s: String!) { stopTimer(slug: $s) }`, {
		s: slug,
	});
	assert.equal(
		(await gql(owner, MINE, { s: slug })).data?.workspace.myTimer,
		null,
		"stopped",
	);
});

test("a focus session ends on its own at focusUntil and counts toward today's focus", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const [a] = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { tasks { id } } }`,
			{
				s: slug,
			},
		)
	).data?.workspace.tasks;
	const FOCUS = `mutation($s: String!, $t: ID!, $m: Int) { startTimer(slug: $s, taskId: $t, focusSeconds: $m) }`;
	const MINE = `query($s: String!, $since: String!) { workspace(slug: $s) { myTimer { focusUntil } myFocus(since: $since) { seconds sessions } } }`;
	const since = new Date(Date.now() - 3600_000).toISOString();

	assert.ok(
		(await gql(owner, FOCUS, { s: slug, t: a.id, m: 0 })).errors,
		"0 seconds",
	);
	await gql(owner, FOCUS, { s: slug, t: a.id, m: 25 * 60 });
	const running = (await gql(owner, MINE, { s: slug, since })).data?.workspace;
	assert.ok(running.myTimer.focusUntil, "a focus session says when it ends");
	assert.equal(
		running.myFocus.sessions,
		0,
		"not a session until it runs its length",
	);

	// pretend it started an hour ago: it ended after its 25 minutes, with nobody pressing Stop
	await db
		.update(tables.time_entry)
		.set({
			started_at: new Date(Date.now() - 3600_000 + 1000),
			focus_until: new Date(Date.now() - 3600_000 + 1000 + 25 * 60_000),
		})
		.where(eq(tables.time_entry.task_id, a.id));
	const done = (await gql(owner, MINE, { s: slug, since })).data?.workspace;
	assert.equal(done.myTimer, null, "no longer running");
	assert.deepEqual(done.myFocus, { seconds: 25 * 60, sessions: 1 });
	assert.equal(
		(await gql(owner, TIME, { s: slug, id: a.id })).data?.workspace.task
			.timeSpent,
		25 * 60,
	);

	// a stopwatch afterwards closes the old session at its end, not now
	await gql(owner, START, { s: slug, t: a.id });
	const [closed] = await db
		.select()
		.from(tables.time_entry)
		.where(
			and(
				eq(tables.time_entry.task_id, a.id),
				isNull(tables.time_entry.ended_at),
			),
		);
	assert.equal(closed?.focus_until, null, "the stopwatch is the one running");
	assert.equal(
		(await gql(owner, MINE, { s: slug, since })).data?.workspace.myFocus
			.sessions,
		1,
		"the stopwatch isn't a focus session",
	);
});

test("streaks: off until the workspace turns them on, then days with a finished task or focus session", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const STREAK = `query($s: String!, $tz: String!) { workspace(slug: $s) { myStreak(tz: $tz) { days activeToday freezeLeft best recent } } }`;
	assert.equal(
		(await gql(owner, STREAK, { s: slug, tz: "Africa/Nairobi" })).data
			?.workspace.myStreak,
		null,
		"off by default",
	);
	const [w] = await db
		.select()
		.from(tables.workspace)
		.where(eq(tables.workspace.slug, slug));
	await db
		.update(tables.workspace)
		.set({ settings: { ...w?.settings, streaks: true } })
		.where(eq(tables.workspace.slug, slug));
	const off = (await gql(owner, STREAK, { s: slug, tz: "Africa/Nairobi" })).data
		?.workspace.myStreak;
	assert.deepEqual(off, {
		days: 0,
		activeToday: false,
		freezeLeft: true,
		best: 0,
		recent: [],
	});

	const [a] = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { tasks { id } } }`,
			{ s: slug },
		)
	).data?.workspace.tasks;
	await gql(
		owner,
		`mutation($s: String!, $id: ID!) { updateTask(slug: $s, id: $id, patch: { status: "completed" }) { id } }`,
		{ s: slug, id: a.id },
	);
	const on = (await gql(owner, STREAK, { s: slug, tz: "Not/AZone" })).data
		?.workspace.myStreak;
	assert.equal(
		on.days,
		1,
		"finishing a task today counts (an unknown zone counts in UTC)",
	);
	assert.equal(on.activeToday, true);
	assert.equal(on.best, 1);
	assert.deepEqual(
		on.recent,
		[new Date().toISOString().slice(0, 10)],
		"today is on the calendar",
	);
});

test("badges: off until turned on, then earned from real work and kept", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const MINE = `query($s: String!) { workspace(slug: $s) { memberId myBadges(tz: "Africa/Nairobi") { id earnedAt } } }`;
	assert.equal(
		(await gql(owner, MINE, { s: slug })).data?.workspace.myBadges,
		null,
		"off by default",
	);
	const [w] = await db
		.select()
		.from(tables.workspace)
		.where(eq(tables.workspace.slug, slug));
	await db
		.update(tables.workspace)
		.set({ settings: { ...w?.settings, badges: true } })
		.where(eq(tables.workspace.slug, slug));
	assert.deepEqual(
		(await gql(owner, MINE, { s: slug })).data?.workspace.myBadges,
		[],
	);

	const [a] = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { tasks { id } } }`,
			{ s: slug },
		)
	).data?.workspace.tasks;
	await db
		.update(tables.task)
		.set({ labels: ["bug"] })
		.where(eq(tables.task.id, a.id));
	await gql(
		owner,
		`mutation($s: String!, $id: ID!) { updateTask(slug: $s, id: $id, patch: { status: "completed" }) { id } }`,
		{ s: slug, id: a.id },
	);
	const mine = (await gql(owner, MINE, { s: slug })).data?.workspace;
	assert.ok(
		mine.myBadges.some((b: { id: string }) => b.id === "bug"),
		"finishing a Bug task earns Bug squasher",
	);
	const theirs = (
		await gql(
			owner,
			`query($s: String!, $m: ID!) { workspace(slug: $s) { memberBadges(memberId: $m) { id } } }`,
			{
				s: slug,
				m: mine.memberId,
			},
		)
	).data?.workspace.memberBadges;
	assert.deepEqual(
		theirs.map((b: { id: string }) => b.id),
		mine.myBadges.map((b: { id: string }) => b.id),
	);
});

test("myWeek counts the last seven days up to local midnight", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const WEEK = `query($s: String!) { workspace(slug: $s) { myWeek(tz: "UTC") { tasksDone focusSeconds focusSessions streakDays badges } } }`;
	const [w] = await db
		.select()
		.from(tables.workspace)
		.where(eq(tables.workspace.slug, slug));
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { memberId tasks { id } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const day = 86_400_000;
	const midnight = new Date(
		new Date().toISOString().slice(0, 10) + "T00:00:00Z",
	).getTime();
	await db.insert(tables.activity).values(
		[2, 3, 9].map((n) => ({
			workspace_id: w!.id,
			actor_id: owner.id,
			kind: "task",
			verb: "completed",
			created_at: new Date(midnight - n * day + 3600_000),
		})),
	);
	await db.insert(tables.time_entry).values({
		task_id: ws.tasks[0].id,
		member_id: ws.memberId,
		started_at: new Date(midnight - day),
		focus_until: new Date(midnight - day + 25 * 60_000),
		ended_at: new Date(midnight - day + 30 * 60_000),
	});
	assert.deepEqual(
		(await gql(owner, WEEK, { s: slug })).data?.workspace.myWeek,
		{
			tasksDone: 2,
			focusSeconds: 1500,
			focusSessions: 1,
			streakDays: null,
			badges: null,
		},
	);
});

test("XP: off until turned on; a finished task counts once it has stayed done a day", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { memberId tasks { id } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const XP = `query($s: String!, $m: ID!) { workspace(slug: $s) { memberXp(memberId: $m) { xp level from to } } }`;
	assert.equal(
		(await gql(owner, XP, { s: slug, m: ws.memberId })).data?.workspace
			.memberXp,
		null,
		"off by default",
	);
	const [w] = await db
		.select()
		.from(tables.workspace)
		.where(eq(tables.workspace.slug, slug));
	await db
		.update(tables.workspace)
		.set({ settings: { ...w?.settings, xp: true } })
		.where(eq(tables.workspace.slug, slug));
	const [a] = ws.tasks;
	await db
		.update(tables.task)
		.set({ priority: "urgent" as never })
		.where(eq(tables.task.id, a.id));
	await gql(
		owner,
		`mutation($s: String!, $id: ID!) { updateTask(slug: $s, id: $id, patch: { status: "completed" }) { id } }`,
		{ s: slug, id: a.id },
	);
	assert.equal(
		(await gql(owner, XP, { s: slug, m: ws.memberId })).data?.workspace.memberXp
			.xp,
		0,
		"not yet: done just now",
	);
	await db
		.update(tables.task)
		.set({ completed_at: new Date(Date.now() - 2 * 86_400_000) })
		.where(eq(tables.task.id, a.id));
	assert.deepEqual(
		(await gql(owner, XP, { s: slug, m: ws.memberId })).data?.workspace
			.memberXp,
		{
			xp: 20,
			level: 1,
			from: 0,
			to: 50,
		},
	);
	const BUY = `mutation($s: String!, $i: String!) { unlockLook(slug: $s, item: $i) { coins unlocks } }`;
	const poor = await gql(owner, BUY, { s: slug, i: "gold" });
	assert.match(String(poor.errors?.[0]?.message), /150 coins/);
	const odd = await gql(owner, BUY, { s: slug, i: "plaid" });
	assert.match(String(odd.errors?.[0]?.message), /no such look/);
	// a gift row stands in for a month of work, then gold costs 150 of the 20 + 200
	await db
		.insert(tables.member_unlock)
		.values({ member_id: ws.memberId, item: "gift", cost: -200 });
	assert.deepEqual(
		(await gql(owner, BUY, { s: slug, i: "gold" })).data?.unlockLook,
		{ coins: 70, unlocks: ["gift", "gold"] },
	);
	// a frame picked but not bought doesn't show to others; once bought it does
	const PREF = `mutation($p: JSON!) { updatePreferences(patch: $p) }`;
	const FRAME = `query($s: String!) { workspace(slug: $s) { members { isMe frame } } }`;
	const myFrame = async () =>
		(await gql(owner, FRAME, { s: slug })).data?.workspace.members.find(
			(m: { isMe: boolean }) => m.isMe,
		).frame;
	await gql(owner, PREF, { p: { frame: "frame-gold" } });
	assert.equal(await myFrame(), null);
	assert.match(
		String(
			(await gql(owner, BUY, { s: slug, i: "frame-gold" })).errors?.[0]
				?.message,
		),
		/100 coins/,
	);
	await db
		.insert(tables.member_unlock)
		.values({ member_id: ws.memberId, item: "gift2", cost: -100 });
	assert.equal(
		(await gql(owner, BUY, { s: slug, i: "frame-gold" })).data?.unlockLook
			.coins,
		70,
	);
	assert.equal(await myFrame(), "frame-gold");
	const bad = await gql(owner, PREF, { p: { frame: "frame-plaid" } });
	assert.ok(bad.errors?.length, "only shop frames can be picked");
});

test("team quest: off until set; reaching the goal cheers once in #general", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const Q = `query($s: String!) { workspace(slug: $s) { id quest { goal done } tasks { id status parentId } } }`;
	const SET = `mutation($s: String!, $n: Int!) { updateWorkspace(slug: $s, input: { settings: { quest: $n } }) { id } }`;
	const DONE = `mutation($s: String!, $id: ID!) { updateTask(slug: $s, id: $id, patch: { status: "completed" }) { id } }`;
	let ws = (await gql(owner, Q, { s: slug })).data?.workspace;
	assert.equal(ws.quest, null, "off by default");
	await gql(owner, SET, { s: slug, n: 1000 });
	const before = (await gql(owner, Q, { s: slug })).data?.workspace.quest.done;
	await gql(owner, SET, { s: slug, n: before + 1 });
	const open = ws.tasks.filter(
		(t: { status: string; parentId: string | null }) =>
			t.status !== "completed" && !t.parentId,
	);
	assert.ok(open.length >= 2, "the sample workspace has open tasks");
	const cheers = async () =>
		(
			await db
				.select({ body: tables.chat_message.body })
				.from(tables.chat_message)
				.innerJoin(
					tables.chat_channel,
					eq(tables.chat_channel.id, tables.chat_message.channel_id),
				)
				.where(eq(tables.chat_channel.workspace_id, ws.id))
		).filter((m) => m.body.startsWith("🎉 Team quest done"));
	await gql(owner, DONE, { s: slug, id: open[0].id });
	ws = (await gql(owner, Q, { s: slug })).data?.workspace;
	assert.deepEqual(ws.quest, { goal: before + 1, done: before + 1 });
	assert.equal((await cheers()).length, 1, "cheered in #general");
	await gql(owner, DONE, { s: slug, id: open[1].id });
	assert.equal((await cheers()).length, 1, "once a week");
	assert.ok(
		(await gql(owner, SET, { s: slug, n: -1 })).errors,
		"a goal can't be negative",
	);
});
