import assert from "node:assert/strict";
import { test } from "node:test";
import { fmtClock } from "./time";

test("a running clock: minutes under an hour, hours after", () => {
	assert.equal(fmtClock(0), "0:00");
	assert.equal(fmtClock(42), "0:42");
	assert.equal(fmtClock(725), "12:05");
	assert.equal(fmtClock(3729), "1:02:09");
	assert.equal(fmtClock(36000), "10:00:00");
});
