import assert from "node:assert/strict";
import { test } from "node:test";
import {
	currencyDigits,
	flag,
	formatMinor,
	invlooCurrency,
	toMinor,
} from "./money";

test("amounts become whole minor units by each currency's decimals", () => {
	assert.equal(currencyDigits("KES"), 2);
	assert.equal(currencyDigits("JPY"), 0);
	assert.equal(toMinor("1,500.50", "KES"), 150050);
	assert.equal(toMinor("0.1", "USD"), 10);
	assert.equal(toMinor("1500", "JPY"), 1500);
	assert.equal(toMinor("-3", "KES"), null);
	assert.equal(toMinor("abc", "KES"), null);
	// halves round up on the digits, not in floating point
	assert.equal(toMinor("1.005", "USD"), 101);
	assert.equal(toMinor("1.004", "USD"), 100);
	assert.equal(toMinor("2.675", "USD"), 268);
	assert.equal(toMinor(".5", "USD"), 50);
	assert.equal(toMinor("1500.5", "JPY"), 1501);
	assert.equal(toMinor("0.004", "USD"), null);
	assert.equal(toMinor("1.2.3", "USD"), null);
	assert.match(formatMinor(150050, "KES"), /1,500\.50/);
});

test("Invloo's currencies, with their flags", () => {
	assert.equal(flag("KE"), "🇰🇪");
	assert.equal(flag("eu"), "🇪🇺");
	assert.equal(invlooCurrency("kes")?.country, "KE");
	assert.equal(invlooCurrency("JPY"), undefined);
});
