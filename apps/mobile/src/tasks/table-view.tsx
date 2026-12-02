import { Text, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import type { Group, ViewState } from "@zadaci/shared/lib/view-engine";

/** PLACEHOLDER (fork B): the website's table (table-view.tsx). */
export function TableView(_: {
	groups: Group<TaskItem>[];
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	/** a project's table hides the Project column */
	projectId?: string;
	onNew?: () => void;
}) {
	return (
		<View className="p-4">
			<Text className="text-foreground">Table</Text>
		</View>
	);
}

/** PLACEHOLDER (fork B): the table's Columns menu, shown in the toolbar. */
export function ColumnsMenu(_: {
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	hideProject?: boolean;
}) {
	return null;
}
