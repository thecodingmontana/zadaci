import { Text, View } from "react-native";
import type {
	ActivityItem,
	ProjectDetail,
	ProjectStats,
	SettingsMember,
	SettingsTeam,
} from "@zadaci/shared/graphql/operations";

/** PLACEHOLDER (fork D): the website's project Overview (components/projects/overview.tsx). */
export function ProjectOverview(_: {
	slug: string;
	project: ProjectDetail;
	stats?: ProjectStats;
	members: SettingsMember[];
	teams: SettingsTeam[];
	activity: ActivityItem[];
	onEdit: () => void;
	onShare: () => void;
	refreshing: boolean;
	onRefresh: () => void;
}) {
	return (
		<View className="p-4">
			<Text className="text-foreground">Overview</Text>
		</View>
	);
}
