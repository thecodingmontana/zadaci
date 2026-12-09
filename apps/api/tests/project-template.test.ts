import assert from "node:assert/strict";
import { after, test } from "node:test";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

test("project templates: mark one, then start new projects from it", async () => {
	const owner = await makeUser("owner");
	const { slug, inviteCode } = await makeWorkspace(owner);
	const member = await makeUser("member");
	await join(member, inviteCode);
	const Q = `query($s: String!) { workspace(slug: $s) { projects { id title isTemplate } } }`;
	const SET = `mutation($s: String!, $p: ID!, $t: Boolean!) { setProjectTemplate(slug: $s, projectId: $p, template: $t) { id isTemplate } }`;
	const USE = `mutation($s: String!, $p: ID!, $title: String) { duplicateProject(slug: $s, projectId: $p, title: $title) { id title isTemplate } }`;
	const TASKS = `query($s: String!, $p: ID!) { workspace(slug: $s) { project(id: $p) { tasks { id } } } }`;
	const [src] = (await gql(owner, Q, { s: slug })).data?.workspace.projects;
	assert.equal(src.isTemplate, false);

	assert.ok(
		(await gql(member, USE, { s: slug, p: src.id, title: "Mine" })).errors,
		"only a template can be used as one",
	);
	assert.ok(
		(await gql(member, SET, { s: slug, p: src.id, t: true })).errors,
		"marking needs full access",
	);
	assert.equal(
		(await gql(owner, SET, { s: slug, p: src.id, t: true })).data
			?.setProjectTemplate.isTemplate,
		true,
	);

	const made = (
		await gql(member, USE, { s: slug, p: src.id, title: " Launch Q1 " })
	).data?.duplicateProject;
	assert.equal(made.title, "Launch Q1");
	assert.equal(
		made.isTemplate,
		false,
		"the new project isn't a template itself",
	);
	const count = async (p: string) =>
		(await gql(owner, TASKS, { s: slug, p })).data?.workspace.project.tasks
			.length;
	assert.equal(await count(made.id), await count(src.id), "tasks come along");
});
