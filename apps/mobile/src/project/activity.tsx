import { Text, View } from "react-native";
import type { ActivityItem } from "@zadaci/shared/graphql/operations";

/** PLACEHOLDER (fork D): the project's Activity tab; undefined activity is still loading. */
export function ProjectActivity(_: {
	slug: string;
	activity?: ActivityItem[];
	refreshing: boolean;
	onRefresh: () => void;
}) {
	return (
		<View className="p-4">
			<Text className="text-foreground">Activity</Text>
		</View>
	);
}
