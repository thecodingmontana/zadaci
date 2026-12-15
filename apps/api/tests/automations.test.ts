import assert from "node:assert/strict";
import { after, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

const SET = `mutation($s: String!, $p: ID!, $a: [AutomationInput!]!) { setProjectAutomations(slug: $s, projectId: $p, automations: $a) { automations { id trigger triggerValue action actionValue } } }`;
const NOTIFS = `query($s: String!) { workspace(slug: $s) { notifications { text taskId } } }`;
const TASK = `query($s: String!, $id: ID!) { workspace(slug: $s) { task(id: $id) { status priority labels assigneeIds } } }`;
const UPDATE = `mutation($s: String!, $id: ID!, $p: TaskPatch!) { updateTask(slug: $s, id: $id, patch: $p) { id } }`;

test("a project's automations run when a task moves or gets a label", async () => {
	const owner = await makeUser("auto-owner");
	const member = await makeUser("auto-member");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(member, inviteCode);
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { projects { id } members { id isMe } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const p = ws.projects[0].id;
	const them = ws.members.find((m: { isMe: boolean }) => !m.isMe).id;

	const rules = [
		{
			trigger: "status",
			triggerValue: "completed",
			action: "notify",
			actionValue: them,
		},
		{
			trigger: "label",
			triggerValue: "bug",
			action: "priority",
			actionValue: "urgent",
		},
		{
			trigger: "label",
			triggerValue: "bug",
			action: "assign",
			actionValue: them,
		},
		// moving it on doesn't set off the Done rule above: rules don't chain
		{
			trigger: "status",
			triggerValue: "in_review",
			action: "status",
			actionValue: "completed",
		},
	];
	const saved = await gql(owner, SET, { s: slug, p, a: rules });
	assert.equal(
		saved.data?.setProjectAutomations.automations.length,
		4,
		JSON.stringify(saved.errors),
	);
	assert.ok(
		saved.data?.setProjectAutomations.automations[0].id,
		"ids are given",
	);

	// a rule naming something that doesn't exist, or a member without full rights: refused
	assert.ok(
		(
			await gql(owner, SET, {
				s: slug,
				p,
				a: [
					{
						trigger: "label",
						triggerValue: "nope",
						action: "notify",
						actionValue: "lead",
					},
				],
			})
		).errors,
	);
	assert.ok((await gql(member, SET, { s: slug, p, a: [] })).errors);

	const make = async (title: string) =>
		(
			await gql(
				owner,
				`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`,
				{ s: slug, i: { projectId: p, title, status: "todo" } },
			)
		).data?.createTask.id as string;
	const get = async (id: string) =>
		(await gql(owner, TASK, { s: slug, id })).data?.workspace.task;
	const told = async () =>
		(
			await gql(member, NOTIFS, { s: slug })
		).data?.workspace.notifications.filter(
			(n: { text: string }) => n.text === "moved it to Done",
		).length;

	const a = await make("Ship it");
	await gql(owner, UPDATE, { s: slug, id: a, p: { status: "completed" } });
	assert.equal(await told(), 1, "Done notifies the member");

	await gql(owner, UPDATE, { s: slug, id: a, p: { labels: ["bug"] } });
	const labelled = await get(a);
	assert.equal(labelled.priority, "urgent");
	assert.deepEqual(labelled.assigneeIds, [them]);

	const b = await make("Review me");
	await gql(owner, UPDATE, { s: slug, id: b, p: { status: "in_review" } });
	assert.equal((await get(b)).status, "completed");
	assert.equal(await told(), 1, "a rule's own move sets off no other rule");

	// bulk edits run them too
	const c = await make("Bulk one");
	await gql(
		owner,
		`mutation($s: String!, $ids: [ID!]!, $p: TaskPatch!) { bulkUpdateTasks(slug: $s, ids: $ids, patch: $p) }`,
		{ s: slug, ids: [c], p: { status: "completed" } },
	);
	assert.equal(await told(), 2);
});

test("an automation's notice skips people who can't see the project", async () => {
	const owner = await makeUser("auto-private-owner");
	const member = await makeUser("auto-private-member");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(member, inviteCode);
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { projects { id } members { id isMe } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const p = ws.projects[0].id;
	const them = ws.members.find((m: { isMe: boolean }) => !m.isMe).id;
	await gql(owner, SET, {
		s: slug,
		p,
		a: [
			{
				trigger: "status",
				triggerValue: "completed",
				action: "notify",
				actionValue: them,
			},
		],
	});
	// the project goes private without them after the rule was saved
	await db
		.update(tables.project)
		.set({ access: "private" as never })
		.where(eq(tables.project.id, p));

	const id = (
		await gql(
			owner,
			`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`,
			{ s: slug, i: { projectId: p, title: "Secret plan", status: "todo" } },
		)
	).data?.createTask.id as string;
	await gql(owner, UPDATE, { s: slug, id, p: { status: "completed" } });
	// the stored notice is what becomes the email and push, not just the in-app list
	const stored = await db
		.select({ id: tables.notification.id })
		.from(tables.notification)
		.where(
			and(
				eq(tables.notification.user_id, member.id),
				eq(tables.notification.task_id, id),
			),
		);
	assert.equal(stored.length, 0);
});
