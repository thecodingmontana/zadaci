import assert from "node:assert/strict";
import { after, test } from "node:test";
import { db, tables } from "@zadaci/db";
import { auth } from "../src/lib/auth";
import { cleanup, gql, makeUser } from "./helpers";

after(cleanup);

/** Asks for a link the way the sign-in form does, and returns it (it's printed without Resend). */
async function linkFor(email: string, ip?: string) {
	const said: string[] = [];
	const info = console.info;
	console.info = (...a: unknown[]) => said.push(a.join(" "));
	try {
		const res = await auth.handler(
			new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost:3000",
					// sign-in links are rate-limited per address: a test of its own can ask from its own
					...(ip ? { "x-forwarded-for": ip } : {}),
				},
				body: JSON.stringify({ email, callbackURL: "/workspace" }),
			}),
		);
		assert.equal(res.status, 200);
	} finally {
		console.info = info;
	}
	const url = said.join("\n").match(/https?:\/\/\S+magic-link\/verify\S+/)?.[0];
	assert.ok(url, "a link was sent");
	return url;
}

const open = (url: string) =>
	auth.handler(
		new Request(url, { headers: { origin: "http://localhost:3000" } }),
	);

test("a sign-in link signs in once, and never skips two-step verification", async () => {
	const plain = await makeUser("plain", false);
	const first = await open(await linkFor(plain.email));
	assert.equal(first.status, 302);
	assert.match(first.headers.get("location") ?? "", /\/workspace/);
	assert.match(
		first.headers.get("set-cookie") ?? "",
		/session_token=/,
		"signed in",
	);

	const secured = await makeUser("secured", true);
	const link = await linkFor(secured.email);
	const res = await open(link);
	assert.match(
		res.headers.get("location") ?? "",
		/\/auth\/two-factor/,
		"sent to the second step",
	);
	assert.doesNotMatch(
		res.headers.get("set-cookie") ?? "",
		/session_token=[^;]{10,}/,
		"no session yet",
	);

	const fresh = `new.person-${Date.now()}@test.zadaci`;
	await open(await linkFor(fresh));
	const { db, tables } = await import("@zadaci/db");
	const { eq } = await import("drizzle-orm");
	const [made] = await db
		.select()
		.from(tables.user)
		.where(eq(tables.user.email, fresh));
	assert.match(
		made?.name ?? "",
		/^New Person/,
		"a new account gets a name from its email",
	);
	await db.delete(tables.user).where(eq(tables.user.email, fresh));

	const again = await open(link);
	assert.match(
		again.headers.get("location") ?? "",
		/error=/,
		"the same link can't be used twice",
	);
});

test("sign-in emails are limited per address, counted in the database so it holds on every server", async () => {
	const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
	const statuses: number[] = [];
	for (let i = 0; i < 6; i++) {
		const res = await auth.handler(
			new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost:3000",
					"x-forwarded-for": ip,
				},
				body: JSON.stringify({
					email: `flood-${i}@test.zadaci`,
					callbackURL: "/workspace",
				}),
			}),
		);
		statuses.push(res.status);
	}
	assert.equal(
		statuses.at(-1),
		429,
		`the sixth request in a minute is refused (${statuses.join(",")})`,
	);
	const { db, tables } = await import("@zadaci/db");
	assert.ok(
		(await db.select().from(tables.rateLimit)).length > 0,
		"the count lives in Postgres",
	);
});

test("one address gets at most 5 sign-in links an hour, whoever asks", async () => {
	const person = await makeUser("flooded", false);
	// 5 already sent this hour (asking for them here would trip the per-IP limit first)
	const key = `magic-link:${person.email.toLowerCase()}`;
	await db
		.insert(tables.rateLimit)
		.values({ id: key, key, count: 5, lastRequest: Date.now() });
	const res = await auth.handler(
		new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin: "http://localhost:3000",
			},
			body: JSON.stringify({
				email: person.email.toUpperCase(),
				callbackURL: "/workspace",
			}),
		}),
	);
	assert.equal(
		res.status,
		429,
		"the sixth is refused, however the address is written",
	);
	assert.ok(
		await linkFor((await makeUser("other", false)).email),
		"someone else still gets theirs",
	);
});

test("a link opened from an email app or another site asks whose account it is before signing in", async () => {
	const me = await makeUser("link-confirm", false);
	const link = await linkFor(me.email, "203.0.113.7");
	const fromElsewhere = await auth.handler(
		new Request(link, {
			headers: {
				"sec-fetch-site": "cross-site",
				"x-forwarded-for": "203.0.113.7",
			},
		}),
	);
	assert.equal(fromElsewhere.status, 302);
	const to = fromElsewhere.headers.get("location") ?? "";
	assert.match(to, /^\/auth\/confirm-sign-in\?/, "to the confirm page first");
	assert.doesNotMatch(
		fromElsewhere.headers.get("set-cookie") ?? "",
		/session_token=[^;]{10,}/,
		"not signed in yet",
	);

	// the confirm page finds the email the way it's stored: magic-link: + base64url(sha256(token))
	const token = new URL(link).searchParams.get("token") ?? "";
	const { createHash } = await import("node:crypto");
	const { eq } = await import("drizzle-orm");
	const [row] = await db
		.select({ value: tables.verification.value })
		.from(tables.verification)
		.where(
			eq(
				tables.verification.identifier,
				`magic-link:${createHash("sha256").update(token).digest("base64url")}`,
			),
		);
	assert.equal(
		JSON.parse(row.value).email,
		me.email,
		"the page shows the right email",
	);

	// Continue on that page is a same-origin request: it signs in
	const fromPage = await auth.handler(
		new Request(link, {
			headers: {
				"sec-fetch-site": "same-origin",
				"x-forwarded-for": "203.0.113.7",
			},
		}),
	);
	assert.match(
		fromPage.headers.get("set-cookie") ?? "",
		/session_token=/,
		`${fromPage.status} ${fromPage.headers.get("location")}`,
	);
});

test("the confirm page learns a link's email until it's used, and nothing from a made-up token", async () => {
	const person = await makeUser("confirm", false);
	const url = await linkFor(person.email, "203.0.113.77");
	const token = new URL(url).searchParams.get("token") ?? "";
	const email = async (t: string) =>
		(
			await gql(null, "query($t: String!) { signInLinkEmail(token: $t) }", {
				t,
			})
		).data?.signInLinkEmail;
	assert.equal(await email(token), person.email);
	assert.equal(await email("made-up"), null);
	await open(url);
	assert.equal(await email(token), null, "used up");
});
