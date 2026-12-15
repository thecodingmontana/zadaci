// XP and levels (playful Zadaci, ZAD-149), worked out from what's already recorded. Anti-farming:
// a task counts only once it has stayed done for a day, subtasks never count, and a day earns
// DAILY_CAP at most. There's no leaderboard: you see your own level, and others' on their page.

export const DAILY_CAP = 100;
const PRIORITY_XP: Record<string, number> = { urgent: 10, high: 5 };
const ESTIMATE_XP: Record<string, number> = {
	"4h": 5,
	"1d": 10,
	"2d": 15,
	"3d": 20,
	"5d": 25,
	"8d": 30,
};

/** What one finished task is worth: more when it was urgent or estimated big. */
export const taskXp = (priority: string, estimate: string | null) =>
	10 +
	(PRIORITY_XP[priority] ?? 0) +
	(estimate ? (ESTIMATE_XP[estimate] ?? 0) : 0);
export const FOCUS_XP = 5;
export const HELPER_XP = 5;

/** The total from dated XP, each day capped. */
export function totalXp(events: { day: string; xp: number }[]) {
	const days = new Map<string, number>();
	for (const e of events) days.set(e.day, (days.get(e.day) ?? 0) + e.xp);
	let total = 0;
	for (const xp of days.values()) total += Math.min(xp, DAILY_CAP);
	return total;
}

/** XP needed to reach a level: 0, 50, 150, 300, 500… */
const reach = (level: number) => 25 * (level - 1) * level;

/** The level for an XP total, with how far into it you are. */
export function levelOf(xp: number) {
	let level = 1;
	while (reach(level + 1) <= xp) level++;
	return { level, from: reach(level), to: reach(level + 1) };
}

// Coins (ZAD-150): every XP earned is a coin, spent only on looks, never on anything that helps.
/** Accents bought with coins: price, the colour in light mode, then in dark. */
export const SHOP_ACCENTS = {
	gold: { price: 150, colors: ["#a16207", "#f0c35a"] },
	forest: { price: 300, colors: ["#2f7d32", "#7cc47f"] },
	ocean: { price: 500, colors: ["#0f6e99", "#5fbde6"] },
	crimson: { price: 800, colors: ["#c22f3c", "#f08a92"] },
} as const;

type LookKind = "frame" | "confetti" | "voice" | "icon";
type Look = {
	kind: LookKind;
	name: string;
	price: number;
	/** frame rings and icon backgrounds; confetti uses the accent's colours */
	colors?: readonly string[];
	/** confetti pieces: glyphs, or plain squares when empty */
	shapes?: readonly string[];
	/** a voice's line added to Zad's instructions */
	prompt?: string;
};

/** The other looks (ZAD-164); each key is also what an unlock stores, so keep it under 24 characters. */
export const SHOP_LOOKS = {
	"frame-gold": {
		kind: "frame",
		name: "Gold frame",
		price: 100,
		colors: ["#d4a017", "#f6d36b"],
	},
	"frame-ocean": {
		kind: "frame",
		name: "Ocean frame",
		price: 250,
		colors: ["#0f6e99", "#5fbde6"],
	},
	"frame-rainbow": {
		kind: "frame",
		name: "Rainbow frame",
		price: 600,
		colors: ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ef4444"],
	},
	"confetti-classic": {
		kind: "confetti",
		name: "Confetti",
		price: 100,
		shapes: [],
	},
	"confetti-stars": {
		kind: "confetti",
		name: "Stars",
		price: 200,
		shapes: ["★"],
	},
	"confetti-hearts": {
		kind: "confetti",
		name: "Hearts",
		price: 200,
		shapes: ["♥"],
	},
	"confetti-party": {
		kind: "confetti",
		name: "Party",
		price: 400,
		shapes: ["🎉", "✨", "🥳"],
	},
	"voice-coach": {
		kind: "voice",
		name: "Cheerful coach",
		price: 250,
		prompt:
			"Speak like an upbeat coach: warm and encouraging, cheering progress in a few words. Facts, names and dates stay exact.",
	},
	"voice-brief": {
		kind: "voice",
		name: "Dry and brief",
		price: 250,
		prompt:
			"Be dry and brief: the shortest complete answer, no pleasantries, deadpan humour at most.",
	},
	"voice-pirate": {
		kind: "voice",
		name: "Pirate",
		price: 500,
		prompt:
			"Talk like a friendly pirate (ahoy, matey, aye), but keep task names, dates and numbers exact and easy to read.",
	},
	"icon-midnight": {
		kind: "icon",
		name: "Midnight app icon",
		price: 300,
		colors: ["#161616"],
	},
	"icon-gold": {
		kind: "icon",
		name: "Gold app icon",
		price: 700,
		colors: ["#d4a017"],
	},
} as const satisfies Record<string, Look>;
export type LookItem = keyof typeof SHOP_LOOKS;

/** The looks of one kind, as [key, look] pairs in shop order. */
export const looksOf = (kind: LookKind) =>
	(Object.entries(SHOP_LOOKS) as [LookItem, Look][]).filter(
		([, l]) => l.kind === kind,
	);
/** The looks of one kind and "none", for the preferences that pick one. */
export const lookChoices = (kind: LookKind) =>
	["none", ...looksOf(kind).map(([k]) => k)] as [string, ...string[]];

export type AccentItem = keyof typeof SHOP_ACCENTS;
export type ShopItem = AccentItem | LookItem;
export const isShopItem = (item: string): item is ShopItem =>
	Object.hasOwn(SHOP_ACCENTS, item) || Object.hasOwn(SHOP_LOOKS, item);
export const shopPrice = (item: ShopItem) =>
	item in SHOP_ACCENTS
		? SHOP_ACCENTS[item as keyof typeof SHOP_ACCENTS].price
		: SHOP_LOOKS[item as LookItem].price;
/** A frame's colours, or nothing when it isn't a shop frame. */
export const frameColors = (frame: unknown): readonly string[] | undefined => {
	const look = (SHOP_LOOKS as Record<string, Look>)[String(frame)];
	return look?.kind === "frame" ? look.colors : undefined;
};
/** A voice's line for Zad's instructions, or nothing. */
export const voicePrompt = (voice: unknown): string | undefined =>
	(SHOP_LOOKS as Record<string, Look>)[String(voice)]?.kind === "voice"
		? (SHOP_LOOKS as Record<string, Look>)[String(voice)]?.prompt
		: undefined;

/** How XP is earned, in words, for the progress page (web and app). */
export const XP_WAYS: [string, string][] = [
	[
		"Finish a task",
		`10 XP, +5 when it's high priority, +10 when urgent, and up to +30 for a big estimate. It counts once it has stayed done a day.`,
	],
	["Run a focus session to the end", `${FOCUS_XP} XP`],
	["Finish a task someone else was waiting on", `+${HELPER_XP} XP`],
];
