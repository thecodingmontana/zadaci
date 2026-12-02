import { useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import {
	Pressable,
	RefreshControl,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import { UpdateButton } from "@/update-prompt";
import { Me, ThemeToggle } from "./parts";
import { useQ } from "./task-bits";

// The app's page frame: a slim row with search and Zad on the left, the theme toggle and your
// avatar on the right
// (the website's top bar isn't needed: the tabs hold Alerts and +), then the page.

/** Search and Zad on the left, the account avatar (to More) on the right. */
export function TopBar() {
	const insets = useSafeAreaInsets();
	const q = useQ();
	const slug = useWorkspace();
	const icon = (
		name: Parameters<typeof Icon>[0]["name"],
		label: string,
		onPress: () => void,
	) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			className="size-9 items-center justify-center rounded-lg"
		>
			<Icon name={name} size={19} color={q.text2} />
		</Pressable>
	);
	return (
		<View
			className="flex-row items-center gap-1 px-3"
			style={{ paddingTop: insets.top + 6 }}
		>
			{/* shortcut: search and Zad open on the website until the app has them */}
			{icon("solar:magnifer-linear", "Search", () =>
				openOnWebsite(`/w/${slug}`),
			)}
			{icon("hugeicons:ai-magic", "Zad", () => openOnWebsite(`/w/${slug}`))}
			<View className="flex-1" />
			<UpdateButton />
			<ThemeToggle />
			<Me size={32} />
		</View>
	);
}

/** A page under that row: the website's gutter, pulled down to refresh. */
export function Page({
	children,
	refreshing = false,
	onRefresh,
	flush,
}: {
	children: ReactNode;
	refreshing?: boolean;
	onRefresh?: () => void;
	/** no side gutter (the website's .page.flush) */
	flush?: boolean;
}) {
	const accent = useThemeColor("accent");
	return (
		<View className="flex-1 bg-background">
			<TopBar />
			<ScrollView
				contentContainerClassName={flush ? "pb-8" : "gap-4 px-4 pt-5 pb-8"}
				refreshControl={
					onRefresh && (
						<RefreshControl
							refreshing={refreshing}
							onRefresh={onRefresh}
							tintColor={accent}
							colors={[accent]}
						/>
					)
				}
			>
				{children}
			</ScrollView>
		</View>
	);
}

/** The website's page heading: a title, a line under it, then its actions. */
export function PageHead({
	title,
	sub,
	badge,
	children,
}: {
	title: string;
	sub?: string;
	badge?: ReactNode;
	children?: ReactNode;
}) {
	return (
		<View className="gap-3">
			<View className="gap-1">
				<View className="flex-row items-center gap-2">
					<Text
						className="font-semibold text-[22px] text-foreground"
						style={{ letterSpacing: -0.3 }}
					>
						{title}
					</Text>
					{badge}
				</View>
				{sub && (
					<Text className="font-normal text-[15px] leading-5 text-muted">
						{sub}
					</Text>
				)}
			</View>
			{children}
		</View>
	);
}
