import assert from "node:assert/strict";
import { after, test } from "node:test";
import { cleanup, gql, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

const LABEL = `mutation($s: String!, $n: String!) { createLabel(slug: $s, name: $n) { id name c } }`;

test("a workspace can add its own labels and put them on tasks, but not another's", async () => {
	const owner = await makeUser("labels");
	const { slug } = await makeWorkspace(owner);
	const made = (await gql(owner, LABEL, { s: slug, n: "Customer" })).data
		?.createLabel;
	assert.equal(made.name, "Customer");
	assert.match(made.c, /^var\(--q-/);
	// the same name again (any case) is the same label, not a second one
	assert.equal(
		(await gql(owner, LABEL, { s: slug, n: "customer" })).data?.createLabel.id,
		made.id,
	);
	// two adds of a new name at once: one label, both get it
	const [a, b] = await Promise.all(
		["Urgent", "urgent"].map((n) => gql(owner, LABEL, { s: slug, n })),
	);
	assert.equal(
		a.data?.createLabel.id,
		b.data?.createLabel.id,
		JSON.stringify(b.errors),
	);

	const ws = (
		await gql(
			owner,
			`query($s: String!) { workspace(slug: $s) { labels { id name } projects { id } } }`,
			{ s: slug },
		)
	).data?.workspace;
	assert.equal(ws.labels[0].id, "design", "built-ins come first");
	assert.equal(ws.labels.at(-1).id, a.data?.createLabel.id);

	const create = (labels: string[]) =>
		gql(
			owner,
			`mutation($s: String!, $i: TaskInput!) { createTask(slug: $s, input: $i) { id labels } }`,
			{
				s: slug,
				i: { projectId: ws.projects[0].id, title: "Call back", labels },
			},
		);
	assert.deepEqual((await create(["bug", made.id])).data?.createTask.labels, [
		"bug",
		made.id,
	]);
	assert.ok((await create(["nope"])).errors, "unknown ids are refused");

	const other = await makeUser("labels-other");
	const theirs = await makeWorkspace(other);
	const foreign = (await gql(other, LABEL, { s: theirs.slug, n: "Secret" }))
		.data?.createLabel.id;
	assert.ok(
		(await create([foreign])).errors,
		"another workspace's label is refused",
	);
});

test("two saves at once can't pass the label cap or take one team name twice", async () => {
	const owner = await makeUser("labels-race");
	const { slug } = await makeWorkspace(owner);
	for (let i = 0; i < 49; i++) await gql(owner, LABEL, { s: slug, n: `L${i}` });
	const both = await Promise.all(
		["Last", "Over"].map((n) => gql(owner, LABEL, { s: slug, n })),
	);
	assert.equal(both.filter((r) => r.errors).length, 1, "only one fits in 50");

	const TEAM = `mutation($s: String!, $i: TeamInput!) { createTeam(slug: $s, input: $i) { id } }`;
	const teams = await Promise.all(
		["Design", "design"].map((name) =>
			gql(owner, TEAM, {
				s: slug,
				i: {
					name,
					icon: "icon-[solar--code-linear]",
					color: "teal",
					memberIds: [],
				},
			}),
		),
	);
	assert.equal(teams.filter((r) => r.errors).length, 1, "one Design team");
});
