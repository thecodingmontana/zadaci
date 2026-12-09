import assert from "node:assert/strict";
import { after, test } from "node:test";
import { handlers } from "../src/routes/api/intake";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

// fresh addresses each run: rate limits are kept in the database
const run = Math.floor(Math.random() * 250);
const post = (token: string, body: unknown, ip = `203.0.113.${run}`) =>
	handlers.POST({
		request: new Request("https://x/api/intake/t", {
			method: "POST",
			headers: { "content-type": "application/json", "x-forwarded-for": ip },
			body: JSON.stringify(body),
		}),
		params: { token },
	});

test("intake form: editors turn it on, anyone with the link files a task, bots don't", async () => {
	const owner = await makeUser("owner");
	const { slug, inviteCode } = await makeWorkspace(owner);
	const Q = `query($s: String!) { workspace(slug: $s) { projects { id title intakeForm } tasks { id name description priority } } }`;
	const SET = `mutation($s: String!, $p: ID!, $on: Boolean!) { setIntakeForm(slug: $s, projectId: $p, on: $on) }`;
	const [p] = (await gql(owner, Q, { s: slug })).data?.workspace.projects;
	assert.equal(p.intakeForm, null, "off by default");

	const guest = await makeUser("guest");
	await join(guest, inviteCode);
	const url = (await gql(owner, SET, { s: slug, p: p.id, on: true })).data
		?.setIntakeForm;
	assert.match(url, /\/f\/[0-9a-f]{32}$/);
	const token = url.split("/").pop();

	const info = await handlers.GET({
		request: new Request(url),
		params: { token },
	});
	assert.equal((await info.json()).project, p.title);

	assert.equal((await post(token, { title: "" })).status, 400);
	const before = (await gql(owner, Q, { s: slug })).data?.workspace.tasks
		.length;
	// the hidden field: answered as if it worked, but nothing is made
	assert.equal(
		(await post(token, { title: "Buy now", website: "spam.example" })).status,
		200,
	);
	const res = await post(token, {
		title: "Printer on 3rd floor is jammed",
		details: "Since Monday.",
		priority: "high",
		name: "Ana",
		email: "ana@example.test",
	});
	assert.equal(res.status, 200);
	const tasks = (await gql(owner, Q, { s: slug })).data?.workspace.tasks;
	assert.equal(tasks.length, before + 1);
	const t = tasks.find(
		(x: { name: string }) => x.name === "Printer on 3rd floor is jammed",
	);
	assert.equal(t.priority, "high");
	assert.match(
		t.description,
		/Since Monday\.[\s\S]*by Ana <ana@example\.test>/,
	);

	for (let i = 0; i < 10; i++)
		await post(token, { title: `n${i}` }, `198.51.100.${run}`);
	assert.equal(
		(await post(token, { title: "one too many" }, `198.51.100.${run}`)).status,
		429,
		"ten an hour per sender",
	);

	await gql(owner, SET, { s: slug, p: p.id, on: false });
	assert.equal(
		(await post(token, { title: "late" })).status,
		404,
		"off means gone",
	);
});
