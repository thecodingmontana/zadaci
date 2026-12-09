import assert from "node:assert/strict";
import { after, test } from "node:test";
import { db, tables } from "@zadaci/db";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

const code = (res: Awaited<ReturnType<typeof gql>>) =>
	res.errors?.[0]?.extensions?.code;
const CREATE = `mutation($s: String!, $i: ProjectInput!) { createProject(slug: $s, input: $i) { id key status leadId myAccess startDate dueDate } }`;
const UPDATE = `mutation($s: String!, $p: ID!, $i: ProjectPatch!) { updateProject(slug: $s, projectId: $p, input: $i) { id status } }`;
const LIST = `query($s: String!) { workspace(slug: $s) { members { id isMe } projects { id title } projectStats { projectId total done memberIds } } }`;
const input = (title: string, template = "blank") => ({
	title,
	icon: "icon-[solar--global-linear]",
	color: "teal",
	template,
});

test("creating from a template adds starter tasks, a key and a lead, at the top of the list", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const res = await gql(owner, CREATE, {
		s: slug,
		i: input("Website Redesign", "product"),
	});
	const created = res.data?.createProject;
	assert.ok(created, JSON.stringify(res.errors));
	assert.equal(created.key, "WR");
	assert.equal(created.status, "planning");
	assert.equal(created.myAccess, "full");
	assert.ok(created.startDate, "starts today");
	assert.equal(created.dueDate, null, "no target date unless one is picked");

	const ws = (await gql(owner, LIST, { s: slug })).data?.workspace;
	assert.equal(ws.projects[0].id, created.id, "new projects go first");
	const stats = ws.projectStats.find(
		(s: { projectId: string }) => s.projectId === created.id,
	);
	assert.equal(stats.total, 6);
	assert.equal(stats.done, 0);
	assert.equal(
		created.leadId,
		ws.members.find((m: { isMe: boolean }) => m.isMe).id,
	);
	assert.deepEqual(stats.memberIds, [created.leadId]);
});

test("project creation follows 'Members can create projects', and guests never create", async () => {
	const owner = await makeUser("owner");
	const member = await makeUser("member");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(member, inviteCode);
	assert.ok(
		(await gql(member, CREATE, { s: slug, i: input("Mine") })).data,
		"allowed by default",
	);
	await gql(
		owner,
		`mutation($s: String!) { updateWorkspace(slug: $s, input: { settings: { permCreate: false } }) { id } }`,
		{ s: slug },
	);
	assert.equal(
		code(await gql(member, CREATE, { s: slug, i: input("Blocked") })),
		"FORBIDDEN",
	);
});

test("status changes need edit rights and land in the project's activity", async () => {
	const owner = await makeUser("owner");
	const member = await makeUser("member");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(member, inviteCode);
	const projectId = (await gql(owner, LIST, { s: slug })).data?.workspace
		.projects[0].id;

	assert.equal(
		code(
			await gql(member, UPDATE, {
				s: slug,
				p: projectId,
				i: { status: "risk" },
			}),
		),
		"FORBIDDEN",
		"comment only",
	);
	assert.equal(
		(await gql(owner, UPDATE, { s: slug, p: projectId, i: { status: "risk" } }))
			.data?.updateProject.status,
		"risk",
	);
	const feed = (
		await gql(
			owner,
			`query($s: String!, $p: ID) { workspace(slug: $s) { activity(projectId: $p) { verb extra } } }`,
			{ s: slug, p: projectId },
		)
	).data?.workspace.activity;
	assert.deepEqual(feed[0], {
		verb: "changed status of project",
		extra: "to At Risk",
	});
	assert.equal(
		code(
			await gql(owner, UPDATE, {
				s: slug,
				p: projectId,
				i: { status: "nope" },
			}),
		),
		"BAD_USER_INPUT",
	);
});

test("milestones are added and removed by editors", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const projectId = (await gql(owner, LIST, { s: slug })).data?.workspace
		.projects[0].id;
	const added = await gql(
		owner,
		`mutation($s: String!, $p: ID!) { addMilestone(slug: $s, projectId: $p, name: "Launch", date: "2026-12-01") { id } }`,
		{ s: slug, p: projectId },
	);
	const MS = `query($s: String!, $p: ID!) { workspace(slug: $s) { project(id: $p) { milestones { name date } } } }`;
	assert.deepEqual(
		(await gql(owner, MS, { s: slug, p: projectId })).data?.workspace.project
			.milestones,
		[{ name: "Launch", date: "2026-12-01" }],
	);
	await gql(
		owner,
		`mutation($s: String!, $p: ID!, $id: ID!) { deleteMilestone(slug: $s, projectId: $p, id: $id) }`,
		{ s: slug, p: projectId, id: added.data?.addMilestone.id },
	);
	assert.deepEqual(
		(await gql(owner, MS, { s: slug, p: projectId })).data?.workspace.project
			.milestones,
		[],
	);
});

// The list loads every project's milestones in one query and joins in the linked repo: each
// project must still get only its own.
test("the project list gives each project its own milestones and GitHub repo", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const [a, b] = await Promise.all(
		["Alpha2", "Beta"].map(
			async (t) =>
				(await gql(owner, CREATE, { s: slug, i: input(t) })).data?.createProject
					.id,
		),
	);
	const add = (p: string, name: string, date: string) =>
		gql(
			owner,
			`mutation($s: String!, $p: ID!, $n: String!, $d: String!) { addMilestone(slug: $s, projectId: $p, name: $n, date: $d) { id } }`,
			{ s: slug, p, n: name, d: date },
		);
	await add(a, "Launch", "2026-12-09");
	await add(a, "Beta", "2026-12-02");
	await add(b, "Kickoff", "2026-12-05");
	await db
		.insert(tables.project_github)
		.values({ project_id: b, repo: "acme/beta", nonce: "n" });
	const projects = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { projects { id githubRepo milestones { name date } } } }`,
			{ s: slug },
		)
	).data?.workspace.projects as {
		id: string;
		githubRepo: string | null;
		milestones: { name: string }[];
	}[];
	const of = (id: string) => projects.find((p) => p.id === id);
	assert.deepEqual(
		of(a)?.milestones.map((m) => m.name),
		["Beta", "Launch"],
		"earliest first",
	);
	assert.deepEqual(
		of(b)?.milestones.map((m) => m.name),
		["Kickoff"],
	);
	assert.equal(of(a)?.githubRepo, null);
	assert.equal(of(b)?.githubRepo, "acme/beta");
	assert.ok(
		projects
			.filter((p) => p.id !== a && p.id !== b)
			.every((p) => !p.milestones.length),
	);
});

test("project stats count what the task lists show: archived and abandoned tasks don't count", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const projectId = (await gql(owner, LIST, { s: slug })).data?.workspace
		.projects[0].id;
	const tasks = (
		await gql(
			owner,
			`query($s: String!, $p: ID) { workspace(slug: $s) { tasks(projectId: $p) { id } } }`,
			{ s: slug, p: projectId },
		)
	).data?.workspace.tasks;
	await gql(
		owner,
		`mutation($s: String!, $id: ID!) { archiveTask(slug: $s, id: $id, archived: true) { id } }`,
		{ s: slug, id: tasks[0].id },
	);
	await gql(
		owner,
		`mutation($s: String!, $id: ID!, $p: TaskPatch!) { updateTask(slug: $s, id: $id, patch: $p) { id } }`,
		{ s: slug, id: tasks[1].id, p: { status: "abandoned" } },
	);
	const stats = (
		await gql(owner, LIST, { s: slug })
	).data?.workspace.projectStats.find(
		(x: { projectId: string }) => x.projectId === projectId,
	);
	assert.equal(stats.total, tasks.length - 2);
});

test("projectExists tells a deleted project from one you can't open", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const EXISTS = `query($s: String!, $id: ID!) { workspace(slug: $s) { projectExists(id: $id) projectDeleted(id: $id) } }`;
	const id = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { projects { id } } }`,
			{ s: slug },
		)
	).data?.workspace.projects[0].id;
	assert.equal(
		(await gql(owner, EXISTS, { s: slug, id })).data?.workspace.projectExists,
		true,
	);
	await gql(
		owner,
		`mutation($s: String!, $p: ID!) { deleteProject(slug: $s, projectId: $p) }`,
		{ s: slug, p: id },
	);
	const gone = (await gql(owner, EXISTS, { s: slug, id })).data?.workspace;
	assert.deepEqual(
		gone,
		{ projectExists: false, projectDeleted: true },
		"deleted: the page sends you to Projects",
	);
	const bad = (await gql(owner, EXISTS, { s: slug, id: "nope0000nope0000" }))
		.data?.workspace;
	assert.deepEqual(
		bad,
		{ projectExists: false, projectDeleted: false },
		"a bad link: the page says not found",
	);
});

test("moving a project up skips past projects you can't see, so the button always moves it", async () => {
	const owner = await makeUser("owner");
	const member = await makeUser("member");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(member, inviteCode);
	const make = async (title: string) =>
		(await gql(owner, CREATE, { s: slug, i: input(title) })).data?.createProject
			.id as string;
	const a = await make("A");
	const hidden = await make("Hidden");
	const c = await make("C"); // newest first: C, Hidden, A, …
	await gql(
		owner,
		`mutation($s: String!, $p: ID!) { setProjectAccess(slug: $s, projectId: $p, access: "private") { id } }`,
		{ s: slug, p: hidden },
	);
	const seen = async () =>
		(
			(await gql(member, LIST, { s: slug })).data?.workspace.projects as {
				id: string;
			}[]
		)
			.map((p) => p.id)
			.filter((id) => [a, c].includes(id));
	assert.deepEqual(await seen(), [c, a]);

	const moved = await gql(
		member,
		`mutation($s: String!, $p: ID!) { moveProject(slug: $s, projectId: $p, direction: "up") }`,
		{ s: slug, p: a },
	);
	assert.equal(moved.data?.moveProject, true, JSON.stringify(moved.errors));
	assert.deepEqual(
		await seen(),
		[a, c],
		"A moved above C in the member's sidebar",
	);
});

test("two projects created at the same moment get different keys", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const made = await Promise.all(
		[1, 2, 3, 4].map(() =>
			gql(owner, CREATE, { s: slug, i: input("Website") }),
		),
	);
	const keys = made.map((r) => r.data?.createProject.key);
	assert.equal(
		new Set(keys).size,
		keys.length,
		`all different: ${keys.join(", ")}`,
	);
});

test("two project moves at the same moment both stick", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	for (const t of ["A", "B", "C", "D"])
		await gql(owner, CREATE, { s: slug, i: input(t) });
	const order = async () =>
		(
			(await gql(owner, LIST, { s: slug })).data?.workspace.projects as {
				id: string;
			}[]
		).map((p) => p.id);
	const [p0, p1, p2, p3, ...rest] = await order();
	const MOVE = `mutation($s: String!, $p: ID!) { moveProject(slug: $s, projectId: $p, direction: "up") }`;
	await Promise.all([p1, p3].map((p) => gql(owner, MOVE, { s: slug, p })));
	assert.deepEqual(await order(), [p1, p0, p3, p2, ...rest]);
});
