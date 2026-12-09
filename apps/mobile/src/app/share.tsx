import { router } from "expo-router";
import { useIncomingShare } from "expo-sharing";
import { useEffect } from "react";
import { Text, View } from "react-native";
import { shareTarget } from "@zadaci/shared/lib/capture";

// Something shared into Zadaci from another app: a link becomes a bookmark, any other text a task.
// Both open the usual form (project, collection) in the current workspace, filled in.

export default function Share() {
	const { sharedPayloads, clearSharedPayloads } = useIncomingShare();
	const text = sharedPayloads.map((p) => p.value ?? "").join("\n");
	useEffect(() => {
		const to = shareTarget(text);
		if (!to) return;
		clearSharedPayloads();
		if (to.kind === "bookmark")
			router.replace({
				pathname: "/bookmarks",
				params: { add: "1", url: to.url },
			});
		else router.replace({ pathname: "/new-task", params: { title: to.title } });
	}, [text, clearSharedPayloads]);
	return (
		<View className="flex-1 items-center justify-center bg-background p-6">
			<Text className="text-center font-normal text-[15px] text-muted">
				{shareTarget(text)
					? "Opening…"
					: "Share a link or some text to add it to Zadaci."}
			</Text>
		</View>
	);
}
