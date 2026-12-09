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
export type ShopItem = keyof typeof SHOP_ACCENTS;
export const isShopItem = (item: string): item is ShopItem =>
	Object.hasOwn(SHOP_ACCENTS, item);

/** How XP is earned, in words, for the progress page (web and app). */
export const XP_WAYS: [string, string][] = [
	[
		"Finish a task",
		`10 XP, +5 when it's high priority, +10 when urgent, and up to +30 for a big estimate. It counts once it has stayed done a day.`,
	],
	["Run a focus session to the end", `${FOCUS_XP} XP`],
	["Finish a task someone else was waiting on", `+${HELPER_XP} XP`],
];
