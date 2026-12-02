import { Text, View } from "react-native";

/** PLACEHOLDER (fork E): a task, as the website's drawer (drawer.tsx), as a page. */
export function TaskPage({ id }: { id: string }) {
	return (
		<View className="p-4">
			<Text className="text-foreground">{id}</Text>
		</View>
	);
}
