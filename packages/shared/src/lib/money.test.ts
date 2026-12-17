import assert from "node:assert/strict";
import { test } from "node:test";
import { currencyDigits, formatMinor, toMinor } from "./money";

test("amounts become whole minor units by each currency's decimals", () => {
	assert.equal(currencyDigits("KES"), 2);
	assert.equal(currencyDigits("JPY"), 0);
	assert.equal(toMinor("1,500.50", "KES"), 150050);
	assert.equal(toMinor("0.1", "USD"), 10);
	assert.equal(toMinor("1500", "JPY"), 1500);
	assert.equal(toMinor("-3", "KES"), null);
	assert.equal(toMinor("abc", "KES"), null);
	assert.match(formatMinor(150050, "KES"), /1,500\.50/);
});
