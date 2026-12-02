import { Button } from "heroui-native";
import { Text, View } from "react-native";
import { Icon } from "@/icons";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import { Page } from "@/workspace/shell";
import { useQ } from "@/workspace/task-bits";

/** shortcut: chat is on the website until the app has its own channels and messages. */
export default function Chat() {
	const slug = useWorkspace();
	const q = useQ();
	return (
		<Page title="Chat">
			<View className="items-center gap-2 pt-24">
				<View
					className="size-16 items-center justify-center rounded-full"
					style={{ backgroundColor: q.surface2 }}
				>
					<Icon name="solar:chat-round-dots-linear" size={26} color={q.text2} />
				</View>
				<Text className="mt-2 font-semibold text-lg text-foreground">
					Chat is coming to the app
				</Text>
				<Text
					className="text-center font-normal text-sm"
					style={{ color: q.text2 }}
				>
					Channels, direct messages and threads are on the website for now.
				</Text>
				<Button
					variant="outline"
					className="mt-3"
					onPress={() => openOnWebsite(`/w/${slug}/chat`)}
				>
					<Button.Label>Open chat on the website</Button.Label>
				</Button>
			</View>
		</Page>
	);
}
