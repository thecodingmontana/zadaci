import assert from "node:assert/strict";
import { after, test } from "node:test";

// env is read once at import, so the domain is set before the server code loads
process.env.INBOUND_EMAIL_DOMAIN = "in.example.test";
const { cleanup, gql, makeUser, makeWorkspace } = await import("./helpers");
const { tasksFromEmail } = await import("../src/lib/task-email.server");
const { takeAllowance } = await import("../src/lib/rate-limit.server");

after(cleanup);

test("email to task: each person's project address files mail as a task made by them", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const Q = `query($s: String!) { workspace(slug: $s) { projects { id taskEmail } tasks { id name description projectId } } }`;
	const ws = (await gql(owner, Q, { s: slug })).data?.workspace;
	const [p] = ws.projects;
	assert.match(p.taskEmail, /^[a-z2-9]{14}@in\.example\.test$/);
	const again = (await gql(owner, Q, { s: slug })).data?.workspace.projects[0];
	assert.equal(again.taskEmail, p.taskEmail, "the same address every time");

	const email = {
		id: `e-${Date.now()}`,
		from: "a@b.test",
		subject: "Fix the login page",
		text: "It 500s.",
	};
	// the same address in "to" and "received_for", one with a name: one task
	const made = await tasksFromEmail(
		[`Inbox <${p.taskEmail.toUpperCase()}>`, p.taskEmail, "someone@else.test"],
		email,
	);
	assert.equal(made.length, 1);
	assert.deepEqual(
		await tasksFromEmail([p.taskEmail], email),
		[],
		"Resend retrying the same email makes no second task",
	);
	const tasks = (await gql(owner, Q, { s: slug })).data?.workspace.tasks;
	const t = tasks.find((x: { id: string }) => x.id === made[0]);
	assert.equal(t.name, "Fix the login page");
	assert.equal(t.projectId, p.id);
	assert.match(t.description, /It 500s\./);

	assert.deepEqual(
		await tasksFromEmail(["nope0000000000@in.example.test"], {
			id: "e-unknown",
			from: "a@b.test",
			subject: "x",
			text: "",
		}),
		[],
		"an unknown address makes nothing",
	);
});

test("email to task: a flood to one address stops after the hourly limit", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	const Q = `query($s: String!) { workspace(slug: $s) { projects { taskEmail } } }`;
	const address = (await gql(owner, Q, { s: slug })).data?.workspace.projects[0]
		.taskEmail as string;
	// the hour's allowance already used up
	assert.ok(
		await takeAllowance(
			`inbound-email:${address.split("@")[0]}`,
			50,
			50,
			60 * 60_000,
		),
	);
	const made = await tasksFromEmail([address], {
		id: `flood-${Date.now()}`,
		from: "a@b.test",
		subject: "One more",
		text: "",
	});
	assert.deepEqual(made, [], "no task once the address is over its limit");
});
