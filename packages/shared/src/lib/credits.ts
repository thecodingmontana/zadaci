// Who made Zadaci and what it's built with: the website's Credits and the app's Credits page.

/** Where people reach a person: support links and the reply-to on every email. */
export const SUPPORT_EMAIL = "thecodingmontana@gmail.com";
export const REPO_URL = "https://github.com/thecodingmontana/zadaci";
export const SPONSOR_URL = "https://github.com/sponsors/thecodingmontana";

export const MAKER = {
	handle: "@codewithmontana",
	url: "https://x.com/codewithmontana",
	avatar: "https://avatars.githubusercontent.com/u/63234437?v=4",
};

// [name, link, logo] — projects without a logo in the icon set get a lettered tile
export const BUILT_WITH: [string, string, string?][] = [
	["React", "https://react.dev", "icon-[logos--react]"],
	[
		"TypeScript",
		"https://www.typescriptlang.org",
		"icon-[logos--typescript-icon]",
	],
	["TanStack Start", "https://tanstack.com"],
	["Vite", "https://vite.dev", "icon-[logos--vitejs]"],
	["Hono", "https://hono.dev", "icon-[logos--hono]"],
	["GraphQL", "https://graphql.org", "icon-[logos--graphql]"],
	["GraphQL Yoga", "https://the-guild.dev/graphql/yoga-server"],
	["Apollo", "https://www.apollographql.com", "icon-[logos--apollostack]"],
	["Drizzle ORM", "https://orm.drizzle.team", "icon-[logos--drizzle-icon]"],
	["PostgreSQL", "https://www.postgresql.org", "icon-[logos--postgresql]"],
	["Better Auth", "https://www.better-auth.com"],
	["Tiptap", "https://tiptap.dev"],
	["Tailwind CSS", "https://tailwindcss.com", "icon-[logos--tailwindcss-icon]"],
	["Radix UI", "https://www.radix-ui.com"],
	["Motion", "https://motion.dev", "icon-[logos--framer]"],
	["Iconify", "https://iconify.design"],
	["Cloudinary", "https://cloudinary.com", "icon-[logos--cloudinary-icon]"],
	["Oxc", "https://oxc.rs", "icon-[logos--oxc]"],
];

type Credit = [name: string, link: string, logo?: string];

/** What the phone app is built with (its own stack, not the website's), by what each part does. */
export const APP_BUILT_WITH: { title: string; items: Credit[] }[] = [
	{
		title: "App",
		items: [
			["React Native", "https://reactnative.dev", "icon-[logos--react]"],
			["Expo", "https://expo.dev", "icon-[logos--expo-icon]"],
			["Expo Router", "https://docs.expo.dev/router/introduction"],
			[
				"TypeScript",
				"https://www.typescriptlang.org",
				"icon-[logos--typescript-icon]",
			],
		],
	},
	{
		title: "Interface",
		items: [
			["HeroUI Native", "https://heroui.com"],
			["Uniwind", "https://uniwind.dev"],
			[
				"Tailwind CSS",
				"https://tailwindcss.com",
				"icon-[logos--tailwindcss-icon]",
			],
			["Reanimated", "https://docs.swmansion.com/react-native-reanimated"],
			["Iconify", "https://iconify.design"],
		],
	},
	{
		title: "Data and sync",
		items: [
			["TanStack DB", "https://tanstack.com/db"],
			["TanStack Query", "https://tanstack.com/query"],
			["SQLite", "https://www.sqlite.org"],
			["GraphQL", "https://graphql.org", "icon-[logos--graphql]"],
			[
				"Supabase Realtime",
				"https://supabase.com/realtime",
				"icon-[logos--supabase-icon]",
			],
		],
	},
	{
		title: "Notes",
		items: [
			["Tiptap", "https://tiptap.dev"],
			["Shiki", "https://shiki.style"],
			["KaTeX", "https://katex.org"],
		],
	},
	{
		title: "Sign-in and services",
		items: [
			["Better Auth", "https://www.better-auth.com"],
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
			// its dark purple logo vanishes in dark mode: a lettered tile instead
			["Sentry", "https://sentry.io"],
		],
	},
	{
		title: "Server",
		items: [
			["Hono", "https://hono.dev", "icon-[logos--hono]"],
			["GraphQL Yoga", "https://the-guild.dev/graphql/yoga-server"],
			["Drizzle ORM", "https://orm.drizzle.team", "icon-[logos--drizzle-icon]"],
			["PostgreSQL", "https://www.postgresql.org", "icon-[logos--postgresql]"],
		],
	},
];
