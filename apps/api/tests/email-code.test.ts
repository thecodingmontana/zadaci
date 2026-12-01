import assert from "node:assert/strict";
import { after, test } from "node:test";
import { auth } from "../src/lib/auth";
import { captureLogs, cleanup, makeUser } from "./helpers";

after(cleanup);

// the mobile app's requests: no browser Origin, Better Auth's Expo client sends its scheme instead
// each request from its own address, so Better Auth's per-IP sign-in limit doesn't get in the way
const ip = () => `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
const fromApp = (path: string, body: object, from = ip()) =>
	auth.handler(
		new Request(`http://localhost:3000/api/auth${path}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"expo-origin": "zadaci://",
				"x-forwarded-for": from,
			},
			body: JSON.stringify(body),
		}),
	);

async function codeFor(email: string) {
	const logs = captureLogs();
	try {
		const res = await fromApp("/email-otp/send-verification-otp", {
			email,
			type: "sign-in",
		});
		assert.equal(res.status, 200, await res.clone().text());
	} finally {
		logs.restore();
	}
	const code = logs.text().match(/"signInCode":"(\d{6})"/)?.[1];
	assert.ok(code, "a code was sent");
	return code;
}

test("the app signs in with an emailed code, once, and a wrong code doesn't", async () => {
	const me = await makeUser("app-code", false);
	const code = await codeFor(me.email);

	const wrong = await fromApp("/sign-in/email-otp", {
		email: me.email,
		otp: code === "000000" ? "111111" : "000000",
	});
	assert.notEqual(wrong.status, 200, "a wrong code is refused");

	const ok = await fromApp("/sign-in/email-otp", {
		email: me.email,
		otp: code,
	});
	assert.equal(ok.status, 200, await ok.clone().text());
	assert.match(ok.headers.get("set-cookie") ?? "", /session_token=/);

	const again = await fromApp("/sign-in/email-otp", {
		email: me.email,
		otp: code,
	});
	assert.notEqual(again.status, 200, "the same code can't be used twice");
});

test("codes are only for signing in", async () => {
	// (unknown addresses get a quiet 200 either way, so nobody can probe who has an account)
	const me = await makeUser("app-code-other", false);
	const res = await fromApp("/email-otp/send-verification-otp", {
		email: me.email,
		type: "forget-password",
	});
	assert.notEqual(res.status, 200);
});

test("an account with two-step verification still needs its second step after a code", async () => {
	const me = await makeUser("app-code-2fa", true);
	const code = await codeFor(me.email);
	const res = await fromApp("/sign-in/email-otp", {
		email: me.email,
		otp: code,
	});
	const body = (await res.json()) as {
		twoFactorRedirect?: boolean;
		twoFactorMethods?: string[];
	};
	assert.equal(body.twoFactorRedirect, true);
	assert.deepEqual(body.twoFactorMethods, ["totp"]);
	assert.doesNotMatch(
		res.headers.get("set-cookie") ?? "",
		/session_token=[^;]{10,}/,
		"no session yet",
	);
});

test("codes share the per-address limit with sign-in links, and the app is told", async () => {
	const me = await makeUser("app-code-flood", false);
	const statuses: number[] = [];
	for (let i = 0; i < 6; i++)
		statuses.push(
			(
				await fromApp("/email-otp/send-verification-otp", {
					email: me.email,
					type: "sign-in",
				})
			).status,
		);
	assert.equal(statuses.at(-1), 429, statuses.join(","));
});
