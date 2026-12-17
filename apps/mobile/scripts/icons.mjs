// Generates src/icons.generated.ts: the app's icons, the same Iconify Solar glyphs the website
// draws (icon-[solar--…] classes), as SVG for react-native-svg.
// Add one to ICONS below, then: pnpm --filter @zadaci/mobile icons
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { getIconData, iconToSVG } from "@iconify/utils";

const ICONS = {
	mail: "solar:letter-linear",
	arrowRight: "solar:arrow-right-linear",
	chevronLeft: "solar:alt-arrow-left-linear",
	plus: "solar:add-linear",
	listChecks: "solar:checklist-minimalistic-linear",
	message: "solar:chat-round-line-linear",
	logOut: "solar:logout-2-linear",
	checkCircle: "solar:check-circle-bold",
	// the toast's, as on the website (components/toast/toast-card.tsx)
	success: "solar:check-linear",
	error: "solar:danger-triangle-linear",
	info: "hugeicons:diamond",
	pending: "hugeicons:loading-03",
	// setting up a workspace (app/onboarding.tsx): the website's choices draw these, named by the
	// Iconify classes in @zadaci/shared/lib/onboarding
	"solar:target-bold": "solar:target-bold",
	"solar:pallete-2-bold": "solar:pallete-2-bold",
	"hugeicons:megaphone-02": "hugeicons:megaphone-02",
	"solar:code-bold": "solar:code-bold",
	"solar:user-bold": "solar:user-bold",
	"solar:stars-bold": "solar:stars-bold",
	"hugeicons:kanban": "hugeicons:kanban",
	"solar:checklist-minimalistic-bold": "solar:checklist-minimalistic-bold",
	"hugeicons:chart-gantt": "hugeicons:chart-gantt",
	"hugeicons:table-01": "hugeicons:table-01",
	"solar:global-bold": "solar:global-bold",
	"solar:heart-bold": "solar:heart-bold",
	buildings: "solar:buildings-2-bold",
	userPlus: "solar:user-plus-bold",
	share: "solar:share-linear",
	link: "solar:link-bold",
	arrowLeft: "solar:arrow-left-linear",
	sun: "solar:sun-2-linear",
	moon: "solar:moon-linear",
	key: "solar:key-minimalistic-bold",
	tick: "hugeicons:tick-02",
	danger: "solar:danger-circle-bold",
	// the workspace screens: tabs, Home and the More page, named as the website's icon classes
	"solar:home-2-linear": "solar:home-2-linear",
	"solar:check-circle-linear": "solar:check-circle-linear",
	"solar:bell-linear": "solar:bell-linear",
	"solar:menu-dots-bold": "solar:menu-dots-bold",
	"solar:inbox-linear": "solar:inbox-linear",
	"solar:chat-round-dots-linear": "solar:chat-round-dots-linear",
	"solar:star-linear": "solar:star-linear",
	"solar:widget-2-linear": "solar:widget-2-linear",
	"solar:folder-with-files-linear": "solar:folder-with-files-linear",
	"solar:checklist-minimalistic-linear": "solar:checklist-minimalistic-linear",
	"solar:bookmark-linear": "solar:bookmark-linear",
	"solar:calendar-linear": "solar:calendar-linear",
	"solar:users-group-rounded-linear": "solar:users-group-rounded-linear",
	"hugeicons:activity-01": "hugeicons:activity-01",
	"solar:archive-linear": "solar:archive-linear",
	"solar:settings-linear": "solar:settings-linear",
	"solar:users-group-two-rounded-linear":
		"solar:users-group-two-rounded-linear",
	"solar:document-text-linear": "solar:document-text-linear",
	"solar:alarm-linear": "solar:alarm-linear",
	"solar:alt-arrow-right-linear": "solar:alt-arrow-right-linear",
	"solar:alt-arrow-down-linear": "solar:alt-arrow-down-linear",
	"solar:arrow-right-up-linear": "solar:arrow-right-up-linear",
	"solar:add-folder-linear": "solar:add-folder-linear",
	"solar:user-plus-linear": "solar:user-plus-linear",
	"solar:folder-linear": "solar:folder-linear",
	"hugeicons:plus-sign": "hugeicons:plus-sign",
	close: "hugeicons:cancel-01",
	"solar:download-minimalistic-linear": "solar:download-minimalistic-linear",
	"solar:stars-linear": "solar:stars-linear",
	"solar:bug-linear": "solar:bug-linear",
	"solar:refresh-circle-linear": "solar:refresh-circle-linear",
	"solar:pallete-2-linear": "solar:pallete-2-linear",
	"hugeicons:translate": "hugeicons:translate",
	"solar:shield-linear": "solar:shield-linear",
	"solar:smartphone-linear": "solar:smartphone-linear",
	"hugeicons:at": "hugeicons:at",
	"solar:user-check-linear": "solar:user-check-linear",
	"solar:user-linear": "solar:user-linear",
	"solar:tuning-2-linear": "solar:tuning-2-linear",
	"solar:keyboard-linear": "solar:keyboard-linear",
	"solar:key-minimalistic-linear": "solar:key-minimalistic-linear",
	"solar:devices-linear": "solar:devices-linear",
	"solar:shield-check-linear": "solar:shield-check-linear",
	"solar:gallery-add-linear": "solar:gallery-add-linear",
	"solar:user-circle-linear": "solar:user-circle-linear",
	"solar:monitor-linear": "solar:monitor-linear",
	"solar:shuffle-linear": "solar:shuffle-linear",
	"solar:trash-bin-minimalistic-linear": "solar:trash-bin-minimalistic-linear",
	"solar:hamburger-menu-linear": "solar:hamburger-menu-linear",
	"solar:magnifer-linear": "solar:magnifer-linear",
	"hugeicons:ai-magic": "hugeicons:ai-magic",
	"solar:mention-circle-linear": "solar:mention-circle-linear",
	"solar:refresh-linear": "solar:refresh-linear",
	"solar:check-read-linear": "solar:check-read-linear",
	"solar:clock-circle-linear": "solar:clock-circle-linear",
	"solar:bell-off-linear": "solar:bell-off-linear",
	"solar:sun-2-linear": "solar:sun-2-linear",
	"solar:list-linear": "solar:list-linear",
	"hugeicons:filter": "hugeicons:filter",
	"solar:sort-vertical-linear": "solar:sort-vertical-linear",
	"solar:widget-linear": "solar:widget-linear",
	"solar:table-linear": "solar:table-linear",
	"solar:lock-keyhole-linear": "solar:lock-keyhole-linear",
	"solar:star-bold": "solar:star-bold",
	"solar:chat-round-line-linear": "solar:chat-round-line-linear",
	"solar:letter-linear": "solar:letter-linear",
	"solar:danger-triangle-linear": "solar:danger-triangle-linear",
	"solar:question-circle-linear": "solar:question-circle-linear",
	"solar:chat-square-like-linear": "solar:chat-square-like-linear",
	"solar:letter-opened-linear": "solar:letter-opened-linear",
	"hugeicons:tick-02": "hugeicons:tick-02",
	"solar:magnifer-bug-linear": "solar:magnifer-bug-linear",
	"solar:code-file-linear": "solar:code-file-linear",
	"solar:file-linear": "solar:file-linear",
	"solar:file-text-linear": "solar:file-text-linear",
	"solar:gallery-linear": "solar:gallery-linear",
	"solar:pen-new-square-linear": "solar:pen-new-square-linear",
	"solar:zip-file-linear": "solar:zip-file-linear",
	"solar:calendar-add-linear": "solar:calendar-add-linear",
	"solar:tag-linear": "solar:tag-linear",
	"solar:repeat-linear": "solar:repeat-linear",
	"solar:paperclip-linear": "solar:paperclip-linear",
	"solar:record-circle-linear": "solar:record-circle-linear",
	"solar:close-circle-linear": "solar:close-circle-linear",
	"solar:danger-circle-linear": "solar:danger-circle-linear",
	"solar:buildings-2-linear": "solar:buildings-2-linear",
	"solar:pause-linear": "solar:pause-linear",
	"solar:add-circle-linear": "solar:add-circle-linear",
	// the Focus screen and its mini clock (app/focus.tsx, focus/)
	"solar:play-bold": "solar:play-bold",
	"solar:pause-bold": "solar:pause-bold",
	"solar:skip-next-linear": "solar:skip-next-linear",
	"solar:minus-linear": "solar:minus-linear",
	"solar:add-linear": "solar:add-linear",
	// your streak on Home (workspace/streak.tsx)
	"solar:flame-bold": "solar:flame-bold",
	"solar:flame-linear": "solar:flame-linear",
	"solar:cup-star-linear": "solar:cup-star-linear",
	"solar:wallet-money-linear": "solar:wallet-money-linear",
	"solar:bill-list-linear": "solar:bill-list-linear",
	"solar:snowflake-linear": "solar:snowflake-linear",
	// badges (lib/badges) and the Monday "Your week" card
	"solar:cup-star-bold": "solar:cup-star-bold",
	"solar:flag-bold": "solar:flag-bold",
	"solar:stopwatch-bold": "solar:stopwatch-bold",
	"solar:inbox-bold": "solar:inbox-bold",
	"solar:bug-bold": "solar:bug-bold",
	"solar:sun-bold": "solar:sun-bold",
	"solar:moon-bold": "solar:moon-bold",
	"solar:rocket-bold": "solar:rocket-bold",
	"solar:hand-heart-bold": "solar:hand-heart-bold",
};

// and every icon the website draws anywhere (its components, pages and the shared lists of
// project, team, template and file-type icons), so the app can always use the website's own
const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory()
			? walk(new URL(`${e.name}/`, dir))
			: /\.tsx?$/.test(e.name)
				? [new URL(e.name, dir)]
				: [],
	);
for (const url of [
	...walk(new URL("../../web/src/", import.meta.url)),
	...walk(new URL("../../../packages/shared/src/", import.meta.url)),
]) {
	const source = readFileSync(url, "utf8");
	for (const [, set, name] of source.matchAll(
		/icon-\[([a-z0-9-]+?)--([a-z0-9-]+)\]/g,
	))
		ICONS[`${set}:${name}`] ??= `${set}:${name}`;
}

const require = createRequire(import.meta.url);
const sets = {};
const icons = {};
for (const [name, id] of Object.entries(ICONS)) {
	const [set, icon] = id.split(":");
	sets[set] ??= require(`@iconify-json/${set}/icons.json`);
	const data = getIconData(sets[set], icon);
	if (!data) throw new Error(`No icon ${id}`);
	const svg = iconToSVG(data);
	// brand logos drawn in near-black (Anthropic, GitHub…) would vanish in dark mode: they take
	// the text colour instead, as the unpainted ones do (the Icon's svg fills with currentColor)
	// flags keep their own colours, dark stripes included
	const body =
		set === "circle-flags"
			? svg.body
			: svg.body.replace(/fill="#([0-9a-f]{3}|[0-9a-f]{6})"/gi, (all, hex) => {
					const full =
						hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
					const v = Number.parseInt(full, 16);
					return ((v >> 16) + ((v >> 8) & 255) + (v & 255)) / 3 < 60
						? 'fill="currentColor"'
						: all;
				});
	icons[name] = { body, viewBox: svg.attributes.viewBox };
}

writeFileSync(
	new URL("../src/icons.generated.ts", import.meta.url),
	`// Generated by scripts/icons.mjs. Don't edit.\nexport const ICONS = ${JSON.stringify(icons, null, "\t")} as const;\n\nexport type IconName = keyof typeof ICONS;\n`,
);
console.log(`${Object.keys(icons).length} icons`);

// The note editor runs as web code in the app (src/notes/editor.tsx), where the website's Tailwind
// icon classes don't exist: the icon-[…] classes its shared parts use become CSS masks here.
const editorIcons = new Set();
for (const url of [
	...walk(new URL("../../../packages/shared/src/notes/", import.meta.url)),
	...walk(new URL("../src/notes/", import.meta.url)),
]) {
	const source = readFileSync(url, "utf8");
	for (const [, set, name] of source.matchAll(
		/icon-\[([a-z0-9-]+?)--([a-z0-9-]+)\]/g,
	))
		editorIcons.add(`${set}--${name}`);
}
const css = [...editorIcons].sort().map((key) => {
	const [set, name] = key.split("--");
	sets[set] ??= require(`@iconify-json/${set}/icons.json`);
	const data = getIconData(sets[set], name);
	if (!data) throw new Error(`No icon ${set}:${name}`);
	const svg = iconToSVG(data);
	const src = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${svg.attributes.viewBox}">${svg.body}</svg>`;
	const url = `url("data:image/svg+xml,${encodeURIComponent(src)}")`;
	return `.icon-\\[${key}\\]{--svg:${url}}`;
});
writeFileSync(
	new URL("../src/notes/icons.generated.css", import.meta.url),
	`/* Generated by scripts/icons.mjs. Don't edit. */\n[class*="icon-["]{display:inline-block;flex-shrink:0;width:1em;height:1em;background-color:currentColor;-webkit-mask:var(--svg) no-repeat center/100% 100%;mask:var(--svg) no-repeat center/100% 100%}\n${css.join("\n")}\n`,
);
console.log(`${css.length} editor icons`);
