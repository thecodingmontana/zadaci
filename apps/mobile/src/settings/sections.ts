import type { IconName } from "@/icons";

// The website's settings sections (components/shell/nav.ts SETTINGS_SECTIONS), grouped as there.
export const SECTIONS: {
	group: string;
	sec: string;
	label: string;
	icon: IconName;
}[] = [
	{
		group: "General",
		sec: "workspace",
		label: "Workspace",
		icon: "solar:buildings-2-linear",
	},
	{
		group: "General",
		sec: "appearance",
		label: "Appearance",
		icon: "solar:pallete-2-linear",
	},
	{
		group: "General",
		sec: "language",
		label: "Language",
		icon: "hugeicons:translate",
	},
	{
		group: "General",
		sec: "datetime",
		label: "Date & time",
		icon: "solar:clock-circle-linear",
	},
	{
		group: "Workspace",
		sec: "members",
		label: "Members",
		icon: "solar:users-group-rounded-linear",
	},
	{
		group: "Workspace",
		sec: "teams",
		label: "Teams",
		icon: "solar:users-group-two-rounded-linear",
	},
	{
		group: "Workspace",
		sec: "projects",
		label: "Projects",
		icon: "solar:folder-with-files-linear",
	},
	{
		group: "Workspace",
		sec: "notes",
		label: "Notes",
		icon: "solar:document-text-linear",
	},
	{
		group: "Workspace",
		sec: "bookmarks",
		label: "Bookmarks",
		icon: "solar:bookmark-linear",
	},
	{
		group: "Workspace",
		sec: "collections",
		label: "Collections",
		icon: "solar:folder-linear",
	},
	{
		group: "Workspace",
		sec: "permissions",
		label: "Permissions",
		icon: "solar:shield-linear",
	},
	{
		group: "Notifications",
		sec: "notif-email",
		label: "Email",
		icon: "solar:letter-linear",
	},
	{
		group: "Notifications",
		sec: "notif-push",
		label: "Push",
		icon: "solar:smartphone-linear",
	},
	{
		group: "Notifications",
		sec: "notif-mentions",
		label: "Mentions",
		icon: "hugeicons:at",
	},
	{
		group: "Notifications",
		sec: "notif-assign",
		label: "Task assignments",
		icon: "solar:user-check-linear",
	},
	{
		group: "Personal",
		sec: "profile",
		label: "Profile",
		icon: "solar:user-linear",
	},
	{
		group: "Personal",
		sec: "preferences",
		label: "Preferences",
		icon: "solar:tuning-2-linear",
	},
	{ group: "Personal", sec: "ai", label: "Zad", icon: "hugeicons:ai-magic" },
	{
		group: "Personal",
		sec: "shortcuts",
		label: "Keyboard shortcuts",
		icon: "solar:keyboard-linear",
	},
	{
		group: "Security",
		sec: "passkeys",
		label: "Passkeys",
		icon: "solar:key-minimalistic-linear",
	},
	{
		group: "Security",
		sec: "sessions",
		label: "Sessions",
		icon: "solar:devices-linear",
	},
	{
		group: "Security",
		sec: "2fa",
		label: "Two-factor authentication",
		icon: "solar:shield-check-linear",
	},
];

/** The sections the app has built; the rest open on the website until they move in. */
export const BUILT = new Set([
	"workspace",
	"appearance",
	"language",
	"datetime",
	"notif-email",
	"notif-push",
	"notif-mentions",
	"notif-assign",
	"profile",
	"preferences",
	"shortcuts",
	"members",
	"teams",
	"projects",
	"permissions",
	"passkeys",
	"sessions",
	"2fa",
]);
