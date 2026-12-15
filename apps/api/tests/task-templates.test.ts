import assert from "node:assert/strict";
import { after, test } from "node:test";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

const CREATE = `mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id priority labels estimate description subtasks { name } } }`;
const SAVE = `mutation($s: String!, $t: ID!, $n: String!) { saveTaskTemplate(slug: $s, taskId: $t, name: $n) { id name title subtasks canDelete } }`;
const LIST = `query($s: String!) { workspace(slug: $s) { taskTemplates { id name canDelete } } }`;
const DELETE = `mutation($s: String!, $id: ID!) { deleteTaskTemplate(slug: $s, id: $id) }`;

test("a task saved as a template makes new tasks with its fields and subtasks", async () => {
	const owner = await makeUser("tpl-owner");
	const member = await makeUser("tpl-member");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(member, inviteCode);
	const p = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { projects { id } } }`,
			{
				s: slug,
			},
		)
	).data?.workspace.projects[0].id as string;

	const source = (
		await gql(owner, CREATE, {
			s: slug,
			i: {
				projectId: p,
				title: "Bug: ",
				priority: "high",
				labels: ["bug"],
				description: "Steps to reproduce",
			},
		})
	).data?.createTask.id as string;
	for (const title of ["Reproduce", "Fix", "Add a test"])
		await gql(owner, CREATE, {
			s: slug,
			i: { projectId: p, parentId: source, title },
		});

	const saved = await gql(owner, SAVE, { s: slug, t: source, n: "Bug report" });
	const tpl = saved.data?.saveTaskTemplate;
	assert.deepEqual(
		tpl?.subtasks,
		["Reproduce", "Fix", "Add a test"],
		JSON.stringify(saved.errors),
	);
	assert.equal(tpl.canDelete, true);

	const made = (
		await gql(owner, CREATE, {
			s: slug,
			i: { projectId: p, title: "Bug: login fails", templateId: tpl.id },
		})
	).data?.createTask;
	assert.equal(made.priority, "high");
	assert.deepEqual(made.labels, ["bug"]);
	assert.equal(made.description, "Steps to reproduce");
	assert.deepEqual(
		made.subtasks.map((s: { name: string }) => s.name),
		["Reproduce", "Fix", "Add a test"],
	);

	// what the person typed wins over the template
	const typed = (
		await gql(owner, CREATE, {
			s: slug,
			i: {
				projectId: p,
				title: "Small bug",
				priority: "low",
				templateId: tpl.id,
			},
		})
	).data?.createTask;
	assert.equal(typed.priority, "low");

	// only its author or an admin may delete it
	const list = (await gql(member, LIST, { s: slug })).data?.workspace
		.taskTemplates;
	assert.deepEqual(list, [
		{ id: tpl.id, name: "Bug report", canDelete: false },
	]);
	assert.ok((await gql(member, DELETE, { s: slug, id: tpl.id })).errors);
	assert.equal(
		(await gql(owner, DELETE, { s: slug, id: tpl.id })).data
			?.deleteTaskTemplate,
		true,
	);
	assert.ok(
		(
			await gql(owner, CREATE, {
				s: slug,
				i: { projectId: p, title: "x", templateId: tpl.id },
			})
		).errors,
		"a deleted template can't be used",
	);

	// another workspace's template can't be used here
	const other = await makeWorkspace(owner);
	const op = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { projects { id } } }`,
			{
				s: other.slug,
			},
		)
	).data?.workspace.projects[0].id as string;
	const theirs = (
		await gql(owner, CREATE, {
			s: other.slug,
			i: { projectId: op, title: "T" },
		})
	).data?.createTask.id as string;
	const foreign = (
		await gql(owner, SAVE, { s: other.slug, t: theirs, n: "Theirs" })
	).data?.saveTaskTemplate.id as string;
	assert.ok(
		(
			await gql(owner, CREATE, {
				s: slug,
				i: { projectId: p, title: "x", templateId: foreign },
			})
		).errors,
	);
});
