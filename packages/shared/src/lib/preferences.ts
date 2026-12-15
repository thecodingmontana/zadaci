import { z } from "zod";
import { lookChoices, SHOP_ACCENTS } from "./xp";

// Option lists for Settings, shared by the UI and the GraphQL validation (ported from the reference app).

export const LANGS = [
	["en-US", "English (US)"],
	["en-GB", "English (UK)"],
] as const;

export const DATE_FMTS = [
	["MMM d", "Oct 1"],
	["d/M", "1/10"],
	["M/d", "10/1"],
	["yyyy-MM-dd", "2026-10-01"],
] as const;

export const WEEK_STARTS = [
	["1", "Monday"],
	["0", "Sunday"],
	["6", "Saturday"],
] as const;

export const TIME_FMTS = [
	["12", "12-hour (2:30 PM)"],
	["24", "24-hour (14:30)"],
] as const;

export const HOME_OPTS = [
	["home", "Home"],
	["my-tasks", "My Tasks"],
	["inbox", "Inbox"],
] as const;

export const OPEN_TASKS = [
	["drawer", "Side panel"],
	["full", "Full page"],
] as const;

export const AVATAR_COLORS = [
	"#5A67D8",
	"#C54B78",
	"#3B82C4",
	"#23918A",
	"#C48A1E",
	"#8662C9",
] as const;

/** A stable colour per person (from their name or id), so the same initials always look the same. */
export function avatarColor(seed: string): string {
	let h = 0;
	for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) | 0;
	return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
}
export const WS_COLORS = [
	"#2F2E2A",
	"#5A67D8",
	"#3B82C4",
	"#23918A",
	"#C54B78",
	"#C48A1E",
] as const;

// the hour (0-23, the person's own time) for the morning digest and due-date reminders
export const DIGEST_HOURS = Array.from(
	{ length: 24 },
	(_, h) => [String(h), String(h)] as const,
);

export const NOTIF_KEYS = [
	"email_mention",
	"email_assign",
	"email_comment",
	"email_digest",
	"email_weekly",
	"push_mention",
	"push_assign",
	"push_comment",
	"push_due",
	"mention_all",
	"mention_team",
	"mention_ws",
	"assign_self",
	"assign_status",
	"assign_over",
] as const;

const values = <T extends readonly (readonly [string, string])[]>(list: T) =>
	list.map(([v]) => v) as unknown as [T[number][0], ...T[number][0][]];

/** The free accents, then those bought with coins (lib/xp). */
export const ACCENT_NAMES = [
	"orange",
	"indigo",
	"blue",
	"violet",
	"teal",
	"rose",
	"graphite",
	...(Object.keys(SHOP_ACCENTS) as (keyof typeof SHOP_ACCENTS)[]),
] as [string, ...string[]];

export const preferencesPatch = z
	.object({
		lang: z.enum(values(LANGS)),
		spell: z.boolean(),
		tz: z.string().max(64),
		// the browser's zone, saved quietly so "Automatic" also works for emails
		autoTz: z.string().max(64),
		digestHour: z.enum(values(DIGEST_HOURS)),
		dateFmt: z.enum(values(DATE_FMTS)),
		weekStart: z.enum(values(WEEK_STARTS)),
		timeFmt: z.enum(values(TIME_FMTS)),
		title: z.string().trim().max(100),
		avatarColor: z.enum(AVATAR_COLORS),
		home: z.enum(values(HOME_OPTS)),
		openTasks: z.enum(values(OPEN_TASKS)),
		confirmDel: z.boolean(),
		// appearance, so every device signed in to the account looks the same (unset: each keeps its own)
		theme: z.enum(["light", "dark", "system"]),
		accent: z.enum(ACCENT_NAMES),
		// coin-shop looks (lib/xp SHOP_LOOKS): unset or "none" is off
		frame: z.enum(lookChoices("frame")),
		confetti: z.enum(lookChoices("confetti")),
		voice: z.enum(lookChoices("voice")),
		appIcon: z.enum(lookChoices("icon")),
		notif: z
			.object(Object.fromEntries(NOTIF_KEYS.map((k) => [k, z.boolean()])))
			.partial()
			.strict(),
	})
	.partial()
	.strict();

export type Preferences = z.infer<typeof preferencesPatch>;

export const PREF_DEFAULTS = {
	lang: "en-US",
	spell: true,
	tz: "",
	autoTz: "",
	digestHour: "8",
	dateFmt: "MMM d",
	weekStart: "1",
	timeFmt: "12",
	title: "",
	avatarColor: "#5A67D8",
	home: "home",
	openTasks: "drawer",
	confirmDel: true,
	notif: {
		email_mention: true,
		email_assign: true,
		email_comment: false,
		email_digest: true,
		email_weekly: false,
		push_mention: true,
		push_assign: true,
		push_comment: true,
		push_due: true,
		mention_all: true,
		mention_team: true,
		mention_ws: false,
		assign_self: true,
		assign_status: true,
		assign_over: true,
	} as Record<(typeof NOTIF_KEYS)[number], boolean>,
} satisfies Required<
	Omit<
		Preferences,
		"theme" | "accent" | "frame" | "confetti" | "voice" | "appIcon"
	>
>;

type NotifKey = (typeof NOTIF_KEYS)[number];

/** Settings → Notifications: each page's lead and its toggles (key, name, hint), web and app. */
export const NOTIF_SECTIONS: Record<
	string,
	{ lead: string; rows: [NotifKey, string, string?][] }
> = {
	"notif-email": {
		lead: "Choose which emails you receive.",
		rows: [
			["email_mention", "Mentions", "When someone @mentions you."],
			["email_assign", "Assignments", "When a task is assigned to you."],
			["email_comment", "Comments", "On tasks you created or are assigned."],
			[
				"email_digest",
				"Daily digest",
				"A summary of what's unread, every weekday morning.",
			],
			[
				"email_weekly",
				"Weekly recap",
				"Monday morning: tasks you finished, focus time, your streak and new badges.",
			],
		],
	},
	"notif-push": {
		lead: "Notifications on your desktop or phone, even when Zadaci isn't open.",
		rows: [
			["push_mention", "Mentions"],
			["push_assign", "Assignments"],
			["push_comment", "Comments"],
			[
				"push_due",
				"Due date reminders",
				"The day before and the morning a task is due.",
			],
		],
	},
	"notif-mentions": {
		lead: "Decide which mentions reach you.",
		rows: [
			["mention_all", "@mentions in comments and descriptions"],
			[
				"mention_team",
				"@team mentions",
				"When your team is mentioned, e.g. @Product.",
			],
			["mention_ws", "@workspace mentions", "Announcements to everyone."],
		],
	},
	"notif-assign": {
		lead: "Updates about tasks assigned to you.",
		rows: [
			["assign_self", "When I'm assigned a task"],
			["assign_status", "When my task changes status"],
			["assign_over", "When my task is overdue"],
		],
	},
};

export const workspaceSettingsPatch = z
	.object({
		permCreate: z.boolean(),
		permGuests: z.boolean(),
		permPublic: z.boolean(),
		showDoneBoard: z.boolean(),
		// playful Zadaci: streaks on Home (opt-in)
		streaks: z.boolean(),
		// playful Zadaci: badges on member pages (opt-in)
		badges: z.boolean(),
		// playful Zadaci: XP and levels on member pages (opt-in)
		xp: z.boolean(),
		// playful Zadaci: the team's weekly goal of tasks to close, 0 = off
		quest: z.number().int().min(0).max(1000),
		// Workload on Overview: hours a person can take on each week
		capacity: z.number().int().min(1).max(168),
		// custom role permissions: permission key -> roles allowed (see lib/permissions)
		permOverrides: z
			.record(
				z.string().max(40),
				z.array(z.enum(["moderator", "member", "guest"])).max(3),
			)
			.refine((o) => Object.keys(o).length <= 40, "Too many permissions"),
	})
	.partial()
	.strict();
// permPublic: public share links (graphql/share.server) only work while it is on
export const WS_SETTINGS_DEFAULTS = {
	permCreate: true,
	permGuests: true,
	permPublic: false,
	showDoneBoard: true,
	streaks: false,
	badges: false,
	xp: false,
	quest: 0,
	capacity: 40,
	permOverrides: {} as Record<string, string[]>,
};

export type ResolvedPreferences = typeof PREF_DEFAULTS &
	Pick<
		Preferences,
		"theme" | "accent" | "frame" | "confetti" | "voice" | "appIcon"
	>;

export const ROLE_LABEL: Record<string, string> = {
	owner: "Owner",
	moderator: "Admin",
	member: "Member",
	guest: "Guest",
};

/** Formats a date with one of the DATE_FMTS patterns. */
export function formatDate(date: Date, fmt: string) {
	const d = date.getDate();
	const m = date.getMonth() + 1;
	if (fmt === "d/M") return `${d}/${m}`;
	if (fmt === "M/d") return `${m}/${d}`;
	if (fmt === "yyyy-MM-dd")
		return `${date.getFullYear()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
	return `${date.toLocaleString("en-US", { month: "short" })} ${d}`;
}

/** An hour of the day in one of the TIME_FMTS: "09:00" or "9:00 AM". */
export const hourLabel = (h: number, fmt: string) =>
	fmt === "24"
		? `${String(h).padStart(2, "0")}:00`
		: `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`;
