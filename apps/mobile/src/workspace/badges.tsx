import { useThemeColor } from "heroui-native";
import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { MEMBER_BADGES, MY_BADGES } from "@zadaci/shared/graphql/operations";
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
