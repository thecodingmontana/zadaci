import { Text, View } from "react-native";
import type { SettingsMember } from "@zadaci/shared/graphql/operations";

/** PLACEHOLDER (fork D): the website's Files tab (components/tasks/files-view.tsx). */
export function FilesView(_: {
	slug: string;
	projectId: string;
	members: SettingsMember[];
}) {
	return (
		<View className="p-4">
			<Text className="text-foreground">Files</Text>
		</View>
	);
}
