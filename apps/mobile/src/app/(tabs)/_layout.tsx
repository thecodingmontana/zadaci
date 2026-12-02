import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { useThemeColor } from "heroui-native";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NOTIFICATION_COUNTS } from "@zadaci/shared/graphql/operations";
import { Icon, type IconName } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { useQ } from "@/workspace/task-bits";

// The website's bottom nav on a phone (shell/topbar.tsx BottomNav): Home, Chat, Projects, Inbox,
// and More for the sidebar. My Tasks and Notifications are pages too, reached from the sidebar and
// the bell, so the bar stays under them.
const BAR: { name: string; label: string; icon: IconName }[] = [
	{ name: "index", label: "Home", icon: "solar:home-2-linear" },
	{ name: "chat", label: "Chat", icon: "solar:chat-round-dots-linear" },
	{
		name: "projects",
		label: "Projects",
		icon: "solar:folder-with-files-linear",
	},
	{ name: "inbox", label: "Inbox", icon: "solar:inbox-linear" },
	{ name: "more", label: "More", icon: "solar:menu-dots-bold" },
];

function BottomNav({ state, navigateToTab }: BottomTabBarProps) {
	const insets = useSafeAreaInsets();
	const q = useQ();
	const foreground = useThemeColor("foreground");
	const accent = useThemeColor("accent");
	const slug = useWorkspace();
	const unread =
		useQuery(NOTIFICATION_COUNTS, slug ? { slug } : null).data?.workspace
			?.unreadInbox ?? 0;
	const current = state.routes[state.index]?.name;
	return (
		<View
			className="flex-row border-t border-border bg-surface"
			style={{ paddingBottom: insets.bottom }}
		>
			{BAR.map((item) => {
				const route = state.routes.find((r) => r.name === item.name);
				const on = current === item.name;
				return (
					<Pressable
						key={item.name}
						accessibilityRole="tab"
						accessibilityState={{ selected: on }}
						accessibilityLabel={
							item.name === "inbox" && unread
								? `Inbox, ${unread} unread`
								: item.label
						}
						onPress={() => route && navigateToTab(route.key)}
						className="h-14 flex-1 items-center justify-center gap-0.5"
					>
						<View>
							<Icon
								name={item.icon}
								size={19}
								color={on ? foreground : q.text3}
							/>
							{item.name === "inbox" && unread > 0 && (
								<View
									className="absolute -top-0.5 -right-1 size-[7px] rounded-full"
									style={{ backgroundColor: accent }}
								/>
							)}
						</View>
						<Text
							className="font-medium text-[11px]"
							style={{ color: on ? foreground : q.text3 }}
						>
							{item.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

export default function TabsLayout() {
	return (
		<Tabs
			tabBar={(props) => <BottomNav {...props} />}
			screenOptions={{ headerShown: false }}
		>
			<Tabs.Screen name="index" />
			<Tabs.Screen name="chat" />
			<Tabs.Screen name="projects" />
			<Tabs.Screen name="inbox" />
			<Tabs.Screen name="more" />
			<Tabs.Screen name="my-tasks" />
			<Tabs.Screen name="notifications" />
		</Tabs>
	);
}
