import { Text, View } from "react-native";
import type { SavedView } from "@zadaci/shared/graphql/operations";
import { TaskViewProvider } from "./context";

export type TaskViewType = "list" | "board" | "table" | "calendar" | "timeline";

/** PLACEHOLDER (fork F): a project's task tabs, toolbar plus one view (project-tasks.tsx). */
export function ProjectTasks({
	slug,
	projectId,
	type,
}: {
	slug: string;
	projectId: string;
	type: TaskViewType;
	milestones: { id: string; name: string; date: string }[];
	color: string;
	savedView?: SavedView;
}) {
	return (
		<TaskViewProvider slug={slug} projectId={projectId}>
			<View className="p-4">
				<Text className="text-foreground">{type}</Text>
			</View>
		</TaskViewProvider>
	);
}
