// Who made Zadaci and what it's built with: the website's Credits and the app's Credits page.

/** Where people reach a person: support links and the reply-to on every email. */
export const SUPPORT_EMAIL = "thecodingmontana@gmail.com";
export const REPO_URL = "https://github.com/thecodingmontana/zadaci";
export const SPONSOR_URL = "https://github.com/sponsors/thecodingmontana";
/** The Android app: GitHub sends this to the newest release's APK, so it never goes stale. */
export const APK_URL = `${REPO_URL}/releases/latest/download/zadaci.apk`;

export const MAKER = {
	handle: "@codewithmontana",
	url: "https://x.com/codewithmontana",
	// 44pt on screen: 3x for the sharpest phones, not the 460px original
	avatar: "https://avatars.githubusercontent.com/u/63234437?v=4&s=132",
};

type Credit = [name: string, link: string, logo?: string];
/** A group of credits; a credit without a logo in the icon sets gets a lettered tile. */
export type CreditGroup = { title: string; items: Credit[] };

// shared by both lists
const TS: Credit = [
	"TypeScript",
	"https://www.typescriptlang.org",
	"icon-[logos--typescript-icon]",
];
const TAILWIND: Credit = [
	"Tailwind CSS",
	"https://tailwindcss.com",
	"icon-[logos--tailwindcss-icon]",
];
const ICONIFY: Credit = [
	"Iconify",
	"https://iconify.design",
	"icon-[simple-icons--iconify]",
];
const TIPTAP: Credit = ["Tiptap", "https://tiptap.dev"];
const SHIKI: Credit = ["Shiki", "https://shiki.style"];
const KATEX: Credit = ["KaTeX", "https://katex.org"];
const GRAPHQL: Credit = [
	"GraphQL",
	"https://graphql.org",
	"icon-[logos--graphql]",
];
const REALTIME: Credit = [
	"Supabase Realtime",
	"https://supabase.com/realtime",
	"icon-[logos--supabase-icon]",
];
const BETTER_AUTH: Credit = [
	"Better Auth",
	"https://www.better-auth.com",
	"icon-[simple-icons--betterauth]",
];
const SENTRY: Credit = [
	"Sentry",
	"https://sentry.io",
	"icon-[simple-icons--sentry]",
];
const SERVER: CreditGroup = {
	title: "Server",
	items: [
		["Hono", "https://hono.dev", "icon-[logos--hono]"],
		GRAPHQL,
		["GraphQL Yoga", "https://the-guild.dev/graphql/yoga-server"],
		["Drizzle ORM", "https://orm.drizzle.team", "icon-[logos--drizzle-icon]"],
		["PostgreSQL", "https://www.postgresql.org", "icon-[logos--postgresql]"],
		BETTER_AUTH,
		["Vercel", "https://vercel.com", "icon-[simple-icons--vercel]"],
	],
};

/** What the website is built with, by what each part does. */
export const WEB_BUILT_WITH: CreditGroup[] = [
	{
		title: "Website",
		items: [
			["React", "https://react.dev", "icon-[logos--react]"],
			TS,
			[
				"TanStack Start",
				"https://tanstack.com/start",
				"icon-[simple-icons--tanstack]",
			],
			["Vite", "https://vite.dev", "icon-[logos--vitejs]"],
			[
				"Apollo Client",
				"https://www.apollographql.com",
				"icon-[simple-icons--apollographql]",
			],
		],
	},
	{
		title: "Interface",
		items: [
			TAILWIND,
			["Radix UI", "https://www.radix-ui.com", "icon-[simple-icons--radixui]"],
			["Motion", "https://motion.dev", "icon-[devicon--motion]"],
			["dnd kit", "https://dndkit.com"],
			ICONIFY,
		],
	},
	{ title: "Notes", items: [TIPTAP, SHIKI, KATEX] },
	SERVER,
	{
		title: "Services and tooling",
		items: [
			REALTIME,
			["Cloudinary", "https://cloudinary.com", "icon-[logos--cloudinary-icon]"],
			SENTRY,
			["Oxc", "https://oxc.rs", "icon-[logos--oxc]"],
			["Turborepo", "https://turborepo.com", "icon-[simple-icons--turborepo]"],
		],
	},
];

/** What the phone app is built with (its own stack, not the website's), by what each part does. */
export const APP_BUILT_WITH: CreditGroup[] = [
	{
		title: "App",
		items: [
			["React Native", "https://reactnative.dev", "icon-[logos--react]"],
			["Expo", "https://expo.dev", "icon-[logos--expo-icon]"],
			["Expo Router", "https://docs.expo.dev/router/introduction"],
			TS,
		],
	},
	{
		title: "Interface",
		items: [
			["HeroUI Native", "https://heroui.com", "icon-[simple-icons--heroui]"],
			["Uniwind", "https://uniwind.dev"],
			TAILWIND,
			["Reanimated", "https://docs.swmansion.com/react-native-reanimated"],
			ICONIFY,
		],
	},
	{
		title: "Data and sync",
		items: [
			[
				"TanStack DB",
				"https://tanstack.com/db",
				"icon-[simple-icons--tanstack]",
			],
			[
				"TanStack Query",
				"https://tanstack.com/query",
				"icon-[logos--react-query-icon]",
			],
			["SQLite", "https://www.sqlite.org", "icon-[devicon--sqlite]"],
			GRAPHQL,
			REALTIME,
		],
	},
	{ title: "Notes", items: [TIPTAP, SHIKI, KATEX] },
	{
		title: "Sign-in and services",
		items: [
			BETTER_AUTH,
			[
				"Google Sign-In",
				"https://developers.google.com/identity",
				"icon-[logos--google-icon]",
			],
			[
				"Firebase",
				"https://firebase.google.com",
				"icon-[logos--firebase-icon]",
			],
			SENTRY,
		],
	},
	SERVER,
];
