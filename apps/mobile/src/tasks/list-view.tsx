import type { ReactNode } from "react";
import { Text, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import type { Group, ViewState } from "@zadaci/shared/lib/view-engine";

/** PLACEHOLDER (fork B): the website's list (list-view.tsx). */
export function ListView(_: {
	groups: Group<TaskItem>[];
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	cols?: string[];
	projectId?: string;
	complete?: boolean;
	empty?: ReactNode;
	groupIcon?: (key: string) => ReactNode;
	drag?: boolean;
}) {
	return (
		<View className="p-4">
			<Text className="text-foreground">List</Text>
		</View>
	);
}
