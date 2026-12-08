import assert from "node:assert/strict";
import { test } from "node:test";
import { fcmData, fcmGone } from "./fcm.server";

const err = (code: string, message = "") => ({
	error: { message, details: [{ errorCode: code }] },
});

test("FCM: only an unregistered or unreadable token forgets the phone", () => {
	assert.equal(fcmGone(404, err("UNREGISTERED")), true);
	assert.equal(fcmGone(400, err("UNREGISTERED")), true);
	assert.equal(
		fcmGone(
			400,
			err(
				"INVALID_ARGUMENT",
				"The registration token is not a valid FCM registration token",
			),
		),
		true,
	);
	// a message FCM rejects is also a 400: the phone stays
	assert.equal(
		fcmGone(
			400,
			err("INVALID_ARGUMENT", "Invalid value at message.android.ttl"),
		),
		false,
	);
	assert.equal(fcmGone(400, null), false);
	assert.equal(fcmGone(503, err("UNAVAILABLE")), false);
});

test("FCM: a data-only message the app draws, with its buttons and data", () => {
	const data = fcmData({
		title: "Grace",
		body: "Lunch?",
		url: "https://x/w/goods/chat?c=c1",
		kind: "mention",
		subtitle: "sent you a message",
		group: "c1",
		category: "chat",
		data: { slug: "goods", channelId: "c1" },
	});
	assert.equal(data.title, "Grace");
	assert.equal(data.message, "Lunch?");
	assert.equal(data.channelId, "mention");
	assert.equal(data.categoryId, "chat");
	assert.equal(data.threadIdentifier, "c1");
	assert.equal(data.tag, undefined);
	assert.deepEqual(JSON.parse(data.body), {
		slug: "goods",
		channelId: "c1",
		url: "https://x/w/goods/chat?c=c1",
	});
	// FCM only takes strings in data
	for (const v of Object.values(data)) assert.equal(typeof v, "string");
});

test("FCM: a running timer stays in the bar and carries where its clock starts", () => {
	const data = fcmData({
		title: "Fix sign-in",
		body: "Timer running",
		url: "https://x/w/goods/p/p1?task=t1",
		tag: "zadaci-timer",
		kind: "timer",
		sticky: true,
		category: "timer",
		data: { slug: "goods", taskId: "t1", timerFrom: "1765200000000" },
	});
	assert.equal(data.sticky, "true");
	assert.equal(data.tag, "zadaci-timer");
	assert.equal(data.categoryId, "timer");
	assert.equal(JSON.parse(data.body).timerFrom, "1765200000000");
	assert.equal(
		fcmData({ title: "t", url: "u" }).sticky,
		undefined,
		"others can be swiped away",
	);
});
