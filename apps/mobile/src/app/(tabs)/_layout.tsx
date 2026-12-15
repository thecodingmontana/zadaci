import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { useThemeColor } from "heroui-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NOTIFICATION_COUNTS } from "@zadaci/shared/graphql/operations";
import { followAccount } from "@/lib/theme";
import { Icon, type IconName } from "@/icons";
import { useLiveUpdates } from "@/lib/live";
import { useQuery } from "@/lib/query";
import { useTimerNotification } from "@/lib/use-timer";
import { useWorkspace } from "@/lib/workspaces";
import { CreateSheet } from "@/workspace/create-sheet";
import { FocusMini } from "@/focus/mini";
import { useTodayWidget } from "@/widgets/use-today-widget";

const TABS: Record<string, { label: string; icon: IconName }> = {
	index: { label: "Home", icon: "solar:home-2-linear" },
	"my-tasks": { label: "My Tasks", icon: "solar:check-circle-linear" },
	notifications: { label: "Alerts", icon: "solar:bell-linear" },
	more: { label: "More", icon: "solar:menu-dots-bold" },
};

/** The bottom bar: two tabs, the + that opens Create, two tabs. */
function TabBar({
	state,
	navigateToTab,
	onCreate,
}: BottomTabBarProps & { onCreate: () => void }) {
	const insets = useSafeAreaInsets();
	const accent = useThemeColor("accent");
	const muted = useThemeColor("muted");
	const onAccent = useThemeColor("accent-foreground");
	const slug = useWorkspace();
	const counts = useQuery(NOTIFICATION_COUNTS, slug ? { slug } : null);
	// theme and accent follow the account, as on the website
	useEffect(() => {
		void followAccount();
	}, []);
	const unread = counts.data?.workspace?.unreadNotifications ?? 0;
	// the bar never leaves the screen, so the badge reloads on each tab change (reads made elsewhere)
	const reloadCounts = counts.reload;
	useEffect(() => {
		void reloadCounts();
	}, [state.index, reloadCounts]);
	useTimerNotification(slug);
	useTodayWidget(slug);
	useLiveUpdates(slug);

	const tab = (index: number) => {
		const route = state.routes[index];
		if (!route) return null;
		const { label, icon } = TABS[route.name] ?? {
			label: route.name,
			icon: "plus",
		};
		const on = state.index === index;
		return (
			<Pressable
				key={route.key}
				accessibilityRole="tab"
				accessibilityState={{ selected: on }}
				accessibilityLabel={
					route.name === "notifications" && unread
						? `${label}, ${unread} unread`
						: label
				}
				onPress={() => navigateToTab(route.key)}
				className="flex-1 items-center gap-1 pt-2"
			>
				<View>
					<Icon name={icon} size={22} color={on ? accent : muted} />
					{route.name === "notifications" && unread > 0 && (
						<View className="absolute -top-1 -right-2 min-w-4 items-center rounded-full bg-accent px-1">
							<Text className="font-semibold text-[10px] text-accent-foreground">
								{unread > 99 ? "99+" : unread}
							</Text>
						</View>
					)}
				</View>
				<Text
					className="font-medium text-[11px]"
					style={{ color: on ? accent : muted }}
				>
					{label}
				</Text>
			</Pressable>
		);
	};

	return (
		<View
			className="flex-row items-start border-t border-border bg-background"
			style={{ paddingBottom: insets.bottom + 6 }}
		>
			{tab(0)}
			{tab(1)}
			<View className="flex-1 items-center pt-1.5">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Create"
					onPress={onCreate}
					className="h-11 w-16 items-center justify-center rounded-2xl"
					style={{ backgroundColor: accent, elevation: 3 }}
				>
					<Icon name="hugeicons:plus-sign" size={22} color={onAccent} />
				</Pressable>
			</View>
			{tab(2)}
			{tab(3)}
		</View>
	);
}

export default function TabsLayout() {
	const [creating, setCreating] = useState(false);
	const close = useCallback(() => setCreating(false), []);
	const background = useThemeColor("background");
	const slug = useWorkspace();
	return (
		<View className="flex-1">
			<Tabs
				tabBar={(props) => (
					<TabBar {...props} onCreate={() => setCreating(true)} />
				)}
				screenOptions={{
					headerShown: false,
					// tabs slide softly into place, over the theme's background (not the navigator's
					// light grey, which flashed between tabs in dark mode)
					animation: "shift",
					sceneStyle: { backgroundColor: background },
				}}
			>
				<Tabs.Screen name="index" />
				<Tabs.Screen name="my-tasks" />
				<Tabs.Screen name="notifications" />
				<Tabs.Screen name="more" />
				{/* pages the bar doesn't show (reached from More and the top bar), kept under the bar */}
				<Tabs.Screen name="inbox" />
				<Tabs.Screen name="projects" />
				<Tabs.Screen name="chat" />
			</Tabs>
			<FocusMini slug={slug} />
			{creating && (
				<View style={StyleSheet.absoluteFill}>
					<CreateSheet onClose={close} />
				</View>
			)}
		</View>
	);
}
