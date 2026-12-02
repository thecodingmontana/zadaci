import { Text, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";

/** PLACEHOLDER (fork A): the website's board (board-view.tsx). */
export function BoardView(_: {
	/** already filtered and searched by the toolbar */
	tasks: TaskItem[];
	/** where new cards go */
	projectId?: string;
	/** show each card's project dot (cross-project boards) */
	showProject?: boolean;
	storageKey: string;
}) {
	return (
		<View className="p-4">
			<Text className="text-foreground">Board</Text>
		</View>
	);
}
