/// <reference types="node" />
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// the phone's secure storage, slow as the real one: it answers after the failed request
registerHooks({
	resolve(specifier, context, next) {
		if (specifier === "./storage")
			return {
				url: `data:text/javascript,${encodeURIComponent(
					"export const getItemAsync = () => new Promise((r) => setTimeout(() => r('acme'), 20)); export const setItemAsync = async () => {}; export const deleteItemAsync = async () => {};",
				)}`,
				shortCircuit: true,
			};
		return next(specifier, context);
	},
});
const { openSaved, setHasWorkspace, chooseWorkspace, currentWorkspace } =
	await import("./workspaces.ts");

test("opening offline: the saved workspace opens though the server's request failed first", async () => {
	const opening = openSaved();
	setHasWorkspace(true); // the root layout's catch, offline
	await opening;
	assert.equal(currentWorkspace(), "acme");
});

test("the server's choice wins over the saved workspace", async () => {
	const opening = openSaved();
	await chooseWorkspace(["other"]); // "acme" is no longer one of the account's
	await opening;
	assert.equal(currentWorkspace(), "other");
});
