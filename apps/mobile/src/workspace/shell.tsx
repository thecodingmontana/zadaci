import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, RefreshControl, Text, View } from "react-native";
import Animated, {
	Extrapolation,
	interpolate,
	type SharedValue,
	useAnimatedScrollHandler,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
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

/**
 * A page title that moves into the header once the page's own heading has scrolled away, as
 * Twitter and most apps do: give `onScroll` to the page's Animated.ScrollView, `title` to the
 * header's Animated.Text (it fades and slides in) and `line` to a hairline under the header.
 * `heading` fades the page's own heading out as it goes (where it doesn't scroll away itself).
 */
export function useCollapsingTitle(scrollY?: SharedValue<number>) {
	const own = useSharedValue(0);
	const y = scrollY ?? own;
	const onScroll = useAnimatedScrollHandler((e) => {
		y.value = e.contentOffset.y;
	});
	const title = useAnimatedStyle(() => ({
		opacity: interpolate(y.value, [36, 72], [0, 1], Extrapolation.CLAMP),
		transform: [
			{
				translateY: interpolate(y.value, [36, 72], [8, 0], Extrapolation.CLAMP),
			},
		],
	}));
	const line = useAnimatedStyle(() => ({
		opacity: interpolate(y.value, [36, 72], [0, 1], Extrapolation.CLAMP),
	}));
	const heading = useAnimatedStyle(() => ({
		opacity: interpolate(y.value, [36, 72], [1, 0], Extrapolation.CLAMP),
	}));
	return { scrollY: y, onScroll, title, line, heading };
}

/**
 * Search and Zad on the left, the account avatar (to More) on the right. Given the page's title and
 * its scroll, the title moves into the bar once the page's own heading has scrolled away, with a
 * line under the bar, as Twitter and most apps do.
 */
export function TopBar({
	title,
	scrollY,
	back,
}: {
	title?: string;
	scrollY?: SharedValue<number>;
	/** a page opened over the tabs: a back arrow first */
	back?: boolean;
} = {}) {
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
	const border = useThemeColor("border");
	const { title: shown, line } = useCollapsingTitle(scrollY);
	return (
		<View
			className="flex-row items-center gap-1 px-3 pb-1.5"
			style={{ paddingTop: insets.top + 6 }}
		>
			{back && icon("solar:arrow-left-linear", "Back", () => router.back())}
			{/* shortcut: search and Zad open on the website until the app has them */}
			{icon("solar:magnifer-linear", "Search", () =>
				openOnWebsite(`/w/${slug}`),
			)}
			{icon("hugeicons:ai-magic", "Zad", () => openOnWebsite(`/w/${slug}`))}
			<View className="min-w-0 flex-1 px-2">
				{title && (
					<Animated.Text
						numberOfLines={1}
						accessibilityElementsHidden
						importantForAccessibility="no-hide-descendants"
						className="font-semibold text-base text-foreground"
						style={shown}
					>
						{title}
					</Animated.Text>
				)}
			</View>
			<UpdateButton />
			<ThemeToggle />
			<Me size={32} />
			{scrollY && (
				<Animated.View
					pointerEvents="none"
					className="absolute inset-x-0 bottom-0 h-px"
					style={[{ backgroundColor: border }, line]}
				/>
			)}
		</View>
	);
}

/** A page under that row: the website's gutter, pulled down to refresh. */
export function Page({
	title,
	children,
	refreshing = false,
	onRefresh,
	flush,
	back,
}: {
	/** the page's heading, shown in the top bar once it has scrolled away */
	title?: string;
	children: ReactNode;
	refreshing?: boolean;
	onRefresh?: () => void;
	/** no side gutter (the website's .page.flush) */
	flush?: boolean;
	/** opened over the tabs: the top bar starts with a back arrow */
	back?: boolean;
}) {
	const accent = useThemeColor("accent");
	const { scrollY, onScroll } = useCollapsingTitle();
	return (
		<View className="flex-1 bg-background">
			<TopBar title={title} scrollY={scrollY} back={back} />
			<Animated.ScrollView
				onScroll={onScroll}
				scrollEventThrottle={16}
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
			</Animated.ScrollView>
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
						className="font-semibold text-[20px] text-foreground"
						style={{ letterSpacing: -0.3 }}
					>
						{title}
					</Text>
					{badge}
				</View>
				{sub && (
					<Text className="font-normal text-[14px] leading-5 text-muted">
						{sub}
					</Text>
				)}
			</View>
			{children}
		</View>
	);
}
