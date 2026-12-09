import assert from "node:assert/strict";
import { after, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

test("a task can have several assignees; each is told once and finds it in their own tasks", async () => {
	const owner = await makeUser("owner");
	const amina = await makeUser("amina");
	const brian = await makeUser("brian");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(amina, inviteCode);
	await join(brian, inviteCode);
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { members { id name } projects { id } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const id = (name: string) =>
		ws.members.find((m: { name: string }) => m.name === name).id;

	const created = await gql(
		owner,
		`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id assigneeId assigneeIds } }`,
		{
			s: slug,
			i: {
				projectId: ws.projects[0].id,
				title: "Launch post",
				assigneeIds: [id("amina"), id("brian"), id("amina")],
			},
		},
	);
	const task = created.data?.createTask;
	assert.ok(task, JSON.stringify(created.errors));
	assert.deepEqual(
		[...task.assigneeIds].sort(),
		[id("amina"), id("brian")].sort(),
		"duplicates collapse",
	);

	const told = async (userId: string) =>
		(
			await db
				.select()
				.from(tables.notification)
				.where(
					and(
						eq(tables.notification.user_id, userId),
						eq(tables.notification.task_id, task.id),
					),
				)
		).length;
	assert.equal(await told(amina.id), 1);
	assert.equal(await told(brian.id), 1);

	const mine = (
		await gql(
			brian,
			`query($s: String!, $a: ID) { workspace(slug: $s) { tasks(assigneeId: $a) { id } } }`,
			{ s: slug, a: id("brian") },
		)
	).data?.workspace.tasks;
	assert.ok(
		mine.some((t: { id: string }) => t.id === task.id),
		"the second assignee sees it in My Tasks",
	);

	const UPDATE = `mutation($s: String!, $id: ID!, $p: TaskPatch!) { updateTask(slug: $s, id: $id, patch: $p) { assigneeIds } }`;
	assert.deepEqual(
		(
			await gql(owner, UPDATE, {
				s: slug,
				id: task.id,
				p: { assigneeIds: [id("brian")] },
			})
		).data?.updateTask.assigneeIds,
		[id("brian")],
	);
	assert.equal(
		await told(brian.id),
		1,
		"staying assigned doesn't notify again",
	);
	assert.deepEqual(
		(await gql(owner, UPDATE, { s: slug, id: task.id, p: { assigneeIds: [] } }))
			.data?.updateTask.assigneeIds,
		[],
	);
	assert.ok(
		(
			await gql(owner, UPDATE, {
				s: slug,
				id: task.id,
				p: { assigneeIds: ["nobody00000000"] },
			})
		).errors,
		"only workspace members",
	);
});

test("a task moved into a private project drops assignees who can't see it, and their old notification names neither", async () => {
	const owner = await makeUser("owner");
	const bob = await makeUser("bob");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(bob, inviteCode);
	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { members { id name } } }`,
			{ s: slug },
		)
	).data?.workspace;
	const bobId = ws.members.find((m: { name: string }) => m.name === "bob").id;
	const newProject = async (title: string) => {
		const r = await gql(
			owner,
			`mutation($s: String!, $i: ProjectInput!) { createProject(slug: $s, input: $i) { id } }`,
			{
				s: slug,
				i: { title, icon: "icon-[solar--folder-linear]", color: "indigo" },
			},
		);
		assert.ok(r.data?.createProject, JSON.stringify(r.errors));
		return r.data.createProject.id as string;
	};
	const open = await newProject("Open");
	const secret = await newProject("Secret plans");
	await gql(
		owner,
		`mutation($s: String!, $p: ID!) { setProjectAccess(slug: $s, projectId: $p, access: "private") { id } }`,
		{ s: slug, p: secret },
	);
	const made = await gql(
		owner,
		`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id } }`,
		{ s: slug, i: { projectId: open, title: "Plan", assigneeIds: [bobId] } },
	);
	const task = made.data?.createTask;
	assert.ok(task, JSON.stringify(made.errors));
	const moved = await gql(
		owner,
		`mutation($s: String!, $id: ID!, $p: TaskPatch!) { updateTask(slug: $s, id: $id, patch: $p) { id assigneeIds } }`,
		{ s: slug, id: task.id, p: { projectId: secret, title: "Acquire rival" } },
	);
	assert.deepEqual(
		moved.data?.updateTask.assigneeIds,
		[],
		JSON.stringify(moved.errors),
	);

	const notes = (
		await gql(
			bob,
			`query($s: String!) { workspace(slug: $s) { notifications { taskId taskTitle projectTitle } } }`,
			{ s: slug },
		)
	).data?.workspace.notifications;
	assert.ok(notes.length, "bob was told when assigned");
	for (const n of notes) {
		assert.notEqual(n.taskTitle, "Acquire rival");
		assert.notEqual(n.projectTitle, "Secret plans");
	}
});
