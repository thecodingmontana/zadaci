// apart from preferences.ts so the avatar (on the landing page too) doesn't pull in zod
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
