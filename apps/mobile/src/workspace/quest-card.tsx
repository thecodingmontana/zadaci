import { useThemeColor } from "heroui-native";
import { Text, View } from "react-native";
import { TEAM_QUEST } from "@zadaci/shared/graphql/operations";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import { useQ } from "./task-bits";

/** The team's weekly goal on Overview, while the workspace has one (the website's QuestCard). */
export function QuestCard({ slug }: { slug: string | null }) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const fg = useThemeColor("foreground");
	const quest = useQuery(TEAM_QUEST, slug ? { slug } : null).data?.workspace
		?.quest;
	if (!quest) return null;
	const won = quest.done >= quest.goal;
	const pct = Math.min(100, Math.round((quest.done / quest.goal) * 100));
	return (
		<View
			className="flex-row items-center gap-3 rounded-2xl border px-4 py-3"
			style={{ borderColor: `${accent}38`, backgroundColor: `${accent}12` }}
			accessibilityLabel={`Team quest: ${quest.done} of ${quest.goal} tasks closed this week`}
		>
			<Icon
				name={won ? "solar:cup-star-bold" : "solar:flag-bold"}
				size={20}
				color={accent}
			/>
			<View className="flex-1">
				<Text className="font-semibold text-[15px]" style={{ color: fg }}>
					{won ? "Team quest done this week" : "Team quest"}
				</Text>
				<Text className="mt-0.5 text-[13px]" style={{ color: q.text2 }}>
					{Math.min(quest.done, quest.goal)} of {quest.goal} tasks closed this
					week
				</Text>
				<View
					className="mt-2 h-1.5 overflow-hidden rounded-full"
					style={{ backgroundColor: `${accent}2e` }}
				>
					<View
						className="h-full rounded-full"
						style={{ width: `${pct}%`, backgroundColor: accent }}
					/>
				</View>
			</View>
		</View>
	);
}
