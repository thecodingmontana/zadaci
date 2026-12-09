import { useThemeColor } from "heroui-native";
import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import {
	MEMBER_BADGES,
	MEMBER_XP,
	MY_BADGES,
} from "@zadaci/shared/graphql/operations";
import { badge, newBadgesToast } from "@zadaci/shared/lib/badges";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, iconOf } from "@/icons";
import { useQuery } from "@/lib/query";
import * as SecureStore from "@/lib/storage";
import { useQ } from "./task-bits";

/** Checks for newly earned badges when Home opens and says so once (the website's BadgeWatch). */
export function BadgeWatch({ slug }: { slug: string | null }) {
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const ids = useQuery(
		MY_BADGES,
		slug ? { slug, tz } : null,
	).data?.workspace?.myBadges?.map((b) => b.id);
	const key = ids?.join();
	useEffect(() => {
		if (!ids || !slug) return;
		const store = `badges-seen-${slug}`;
		SecureStore.getItemAsync(store)
			.then((raw) => {
				const t = newBadgesToast(ids, raw ? (JSON.parse(raw) as string[]) : []);
				if (t) toast.success(t.title, { desc: t.desc });
				return SecureStore.setItemAsync(store, JSON.stringify(ids));
			})
			.catch(() => {});
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- once per new set of badges
	}, [key, slug]);
	return null;
}

/** A member's badges on their page, while the workspace has badges on. Tap one for its story. */
export function MemberBadges({
	slug,
	memberId,
}: {
	slug: string | null;
	memberId: string;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const list = useQuery(MEMBER_BADGES, slug ? { slug, memberId } : null).data
		?.workspace?.memberBadges;
	if (!list) return null;
	return (
		<View className="flex-row flex-wrap gap-1.5">
			{list.length ? (
				list.map((b) => {
					const d = badge(b.id);
					if (!d) return null;
					const when = new Date(b.earnedAt).toLocaleDateString(undefined, {
						month: "short",
						day: "numeric",
						year: "numeric",
					});
					return (
						<Pressable
							key={b.id}
							accessibilityRole="button"
							accessibilityLabel={`${d.name}. ${d.note}`}
							onPress={() =>
								toast.info(d.name, { desc: `${d.note} Earned ${when}.` })
							}
							className="h-7 flex-row items-center gap-1.5 rounded-full border px-2.5"
							style={{
								borderColor: `${accent}40`,
								backgroundColor: `${accent}14`,
							}}
						>
							<Icon name={iconOf(d.icon)} size={14} color={accent} />
							<Text className="font-medium text-[13px] text-foreground">
								{d.name}
							</Text>
						</Pressable>
					);
				})
			) : (
				<Text className="text-[13px]" style={{ color: q.text3 }}>
					No badges yet
				</Text>
			)}
		</View>
	);
}

/** A member's level and XP on their page, while the workspace has XP on (the website's). */
export function MemberLevel({
	slug,
	memberId,
}: {
	slug: string | null;
	memberId: string;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const fg = useThemeColor("foreground");
	const l = useQuery(MEMBER_XP, slug ? { slug, memberId } : null).data
		?.workspace?.memberXp;
	if (!l) return null;
	const pct = Math.round(((l.xp - l.from) / (l.to - l.from)) * 100);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`Level ${l.level}, ${l.xp} XP`}
			onPress={() =>
				toast.info(`Level ${l.level} · ${l.xp} XP`, {
					desc: `${l.to - l.xp} XP to level ${l.level + 1}. XP comes from finished tasks (once they've stayed done a day), focus sessions and unblocking others, 100 a day at most.`,
				})
			}
			className="flex-row items-center gap-2.5"
		>
			<Text className="font-semibold text-[13px]" style={{ color: fg }}>
				Level {l.level}
			</Text>
			<View
				className="h-1.5 flex-1 overflow-hidden rounded-full"
				style={{ backgroundColor: q.surface2 }}
			>
				<View
					className="h-full rounded-full"
					style={{ width: `${pct}%`, backgroundColor: accent }}
				/>
			</View>
			<Text className="text-[12px]" style={{ color: q.text3 }}>
				{l.xp} XP
			</Text>
		</Pressable>
	);
}
