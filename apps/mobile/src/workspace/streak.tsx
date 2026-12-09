import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Pressable, Text } from "react-native";
import { MY_STREAK } from "@zadaci/shared/graphql/operations";
import { streakNote } from "@zadaci/shared/lib/streak";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import { useQ } from "./task-bits";

/** Your streak beside Home's greeting, while the workspace has streaks on (the website's chip); it opens Your progress. */
export function StreakBadge({ slug }: { slug: string | null }) {
	const q = useQ();
	const fg = useThemeColor("foreground");
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const s = useQuery(MY_STREAK, slug ? { slug, tz } : null).data?.workspace
		?.myStreak;
	if (!s) return null;
	const note = streakNote(s);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`${s.days}-day streak. ${note}`}
			accessibilityHint="Opens your progress"
			onPress={() => router.push("/progress")}
			hitSlop={6}
			className="h-7 flex-row items-center gap-1 rounded-full border px-2.5"
			style={{
				borderColor: s.activeToday ? `${q.orange}55` : q.borderStrong,
				backgroundColor: s.activeToday ? `${q.orange}1a` : q.surface2,
			}}
		>
			<Icon
				name="solar:flame-bold"
				size={15}
				color={s.activeToday ? q.orange : q.text3}
			/>
			<Text className="font-semibold text-[13px]" style={{ color: fg }}>
				{s.days}
			</Text>
			{s.frozen.length > 0 && (
				<Icon name="solar:snowflake-linear" size={13} color={q.blue} />
			)}
		</Pressable>
	);
}
