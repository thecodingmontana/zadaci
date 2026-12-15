import { projectColor } from "@zadaci/shared/lib/projects";
import { Skeleton, useThemeColor } from "heroui-native";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Image, Pressable, Text, View } from "react-native";
import Animated, {
	Extrapolation,
	interpolate,
	useAnimatedScrollHandler,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { authClient } from "@/lib/auth";
import { toggleTheme } from "@/lib/theme";
import { useQ } from "./task-bits";
import { UpdateButton } from "@/update-prompt";
import { SvgUri } from "react-native-svg";
import { useUniwind } from "uniwind";
import { pstat } from "@zadaci/shared/lib/projects";
import { Icon, type IconName } from "@/icons";
import { Refresh } from "@/workspace/refresh";
import { frameColors } from "@zadaci/shared/lib/xp";
import { FrameRing, ringWidth } from "./frame";
import { useMyLooks } from "@/lib/looks";

// The workspace screens' shared pieces, after the website's (Home stats, MiniRow, panels).

/** The website's status colours (ui.css --q-*), light and dark. */
const TONES = {
	light: {
		green: "#25754b",
		amber: "#8f5e0e",
		red: "#b23c30",
		blue: "#3570c4",
		violet: "#7652c2",
	},
	dark: {
		green: "#5cba86",
		amber: "#d8a443",
		red: "#e57d70",
		blue: "#72a5ea",
		violet: "#a98deb",
	},
};
export function useTones() {
	const { theme } = useUniwind();
	return TONES[theme === "dark" ? "dark" : "light"];
}

const PROJECT_TONE = {
	planning: "violet",
	active: "blue",
	risk: "red",
	hold: "amber",
	complete: "green",
} as const;

/** A project's status as its name and colour, as the website's PStatus. */
export function useProjectStatus() {
	const tones = useTones();
	return (status: string) => ({
		name: pstat(status).name,
		color: tones[PROJECT_TONE[status as keyof typeof PROJECT_TONE] ?? "violet"],
	});
}

export { projectColor };

/** Segmented tabs with counts, as the website's .seg. */
export function Segments<K extends string>({
	value,
	onChange,
	items,
}: {
	value: K;
	onChange: (key: K) => void;
	items: { key: K; label: string; count?: number }[];
}) {
	return (
		<View className="flex-row gap-1 rounded-xl bg-default p-1">
			{items.map((it) => {
				const on = it.key === value;
				return (
					<Pressable
						key={it.key}
						accessibilityRole="tab"
						accessibilityState={{ selected: on }}
						onPress={() => onChange(it.key)}
						className={`flex-1 flex-row items-center justify-center gap-1 rounded-lg py-1.5 ${on ? "bg-surface" : ""}`}
						style={on ? { elevation: 1 } : undefined}
					>
						<Text
							className={`font-medium text-sm ${on ? "text-foreground" : "text-muted"}`}
						>
							{it.label}
						</Text>
						{it.count !== undefined && (
							<Text className="font-normal text-xs text-muted">{it.count}</Text>
						)}
					</Pressable>
				);
			})}
		</View>
	);
}

/** Nothing in a list: a glyph, a line and a hint, as the website's .empty-state. */
export function Empty({
	icon,
	title,
	hint,
}: {
	icon: IconName;
	title: string;
	hint: string;
}) {
	const muted = useThemeColor("muted");
	return (
		<View className="items-center gap-1.5 border-t border-border px-6 py-7">
			<View className="mb-1 size-10 items-center justify-center rounded-xl bg-default">
				<Icon name={icon} size={20} color={muted} />
			</View>
			<Text className="font-semibold text-sm text-foreground">{title}</Text>
			<Text className="text-center font-normal text-xs text-muted">{hint}</Text>
		</View>
	);
}

/** The shape of a tab's page while its data loads. */
const WIDTHS = ["72%", "54%", "80%", "62%", "48%", "68%"] as const;

/** List rows still loading, shaped like the rows: a dot (or a face) and a line of text. */
export function SkeletonRows({
	rows = 3,
	avatar,
}: {
	rows?: number;
	avatar?: boolean;
}) {
	return (
		<View accessibilityLabel="Loading" accessibilityRole="progressbar">
			{WIDTHS.slice(0, rows).map((w) => (
				<View
					key={w}
					className="flex-row items-center gap-3 border-t border-border px-4 py-3"
				>
					<Skeleton
						className={avatar ? "size-6 rounded-full" : "size-4 rounded-full"}
					/>
					<Skeleton className="h-3.5 rounded-md" style={{ width: w }} />
				</View>
			))}
		</View>
	);
}

/** Cards still loading, shaped like the cards: a title line and two shorter lines. */
export function SkeletonCards({ count = 3 }: { count?: number }) {
	return (
		<View
			className="gap-3"
			accessibilityLabel="Loading"
			accessibilityRole="progressbar"
		>
			{WIDTHS.slice(0, count).map((w) => (
				<View
					key={w}
					className="gap-2.5 rounded-2xl border border-border bg-surface p-4"
				>
					<Skeleton className="h-4 rounded-md" style={{ width: w }} />
					<Skeleton className="h-3 w-1/2 rounded-md" />
					<Skeleton className="h-3 w-1/3 rounded-md" />
				</View>
			))}
		</View>
	);
}

/**
 * A tab's page: a big title with the account's picture beside it (tapping it opens More, as the
 * image on the website's top bar does), then the content, pulled down to refresh.
 */
export function TabScreen({
	title,
	subtitle,
	children,
	refreshing = false,
	onRefresh,
}: {
	title: string;
	subtitle?: string;
	children: ReactNode;
	refreshing?: boolean;
	onRefresh?: () => void;
}) {
	const insets = useSafeAreaInsets();
	const accent = useThemeColor("accent");
	const background = useThemeColor("background");
	const border = useThemeColor("border");
	// once the big title scrolls away, a slim bar with it takes its place, as Twitter does
	const scrollY = useSharedValue(0);
	const onScroll = useAnimatedScrollHandler((e) => {
		scrollY.value = e.contentOffset.y;
	});
	const bar = useAnimatedStyle(() => ({
		opacity: interpolate(scrollY.value, [30, 60], [0, 1], Extrapolation.CLAMP),
	}));
	const barTitle = useAnimatedStyle(() => ({
		transform: [
			{
				translateY: interpolate(
					scrollY.value,
					[30, 60],
					[8, 0],
					Extrapolation.CLAMP,
				),
			},
		],
	}));
	const tools = (
		<View className="flex-row items-center gap-1">
			<UpdateButton />
			<ThemeToggle />
			<Me />
		</View>
	);
	return (
		<View className="flex-1 bg-background">
			<Animated.ScrollView
				onScroll={onScroll}
				scrollEventThrottle={16}
				className="flex-1"
				contentContainerClassName="gap-5 px-5"
				contentContainerStyle={{
					paddingTop: insets.top + 12,
					paddingBottom: 32,
				}}
				refreshControl={
					onRefresh && (
						<Refresh
							refreshing={refreshing}
							onRefresh={onRefresh}
							tintColor={accent}
							colors={[accent]}
						/>
					)
				}
			>
				<View className="flex-row items-center justify-between gap-3">
					<View className="min-w-0 flex-1 gap-1">
						<Text
							className="font-display text-[24px] leading-[28px] text-foreground"
							style={{ letterSpacing: -0.9 }}
							numberOfLines={2}
						>
							{title}
						</Text>
						{subtitle && (
							<Text className="font-normal text-sm text-muted">{subtitle}</Text>
						)}
					</View>
					{tools}
				</View>
				{children}
			</Animated.ScrollView>
			<Animated.View
				// hidden until it fades in: taps reach the page under it
				pointerEvents="box-none"
				className="absolute inset-x-0 top-0 flex-row items-center gap-3 px-5 pb-2"
				style={[
					{
						paddingTop: insets.top + 8,
						backgroundColor: background,
						borderBottomWidth: 1,
						borderBottomColor: border,
					},
					bar,
				]}
			>
				<Animated.Text
					numberOfLines={1}
					className="min-w-0 flex-1 font-semibold text-base text-foreground"
					style={barTitle}
				>
					{title}
				</Animated.Text>
				{tools}
			</Animated.View>
		</View>
	);
}

/** The signed-in person's picture or initial. */
export function Me({ size = 36 }: { size?: number }) {
	const user = authClient.useSession().data?.user;
	const { frame } = useMyLooks().looks;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel="Account and workspace"
			onPress={() => router.navigate("/more")}
			hitSlop={6}
		>
			<Avatar
				name={user?.name ?? ""}
				image={user?.image}
				size={size}
				frame={frame}
			/>
		</Pressable>
	);
}

export function Avatar({
	name,
	image,
	size = 28,
	frame,
}: {
	name: string;
	image?: string | null;
	size?: number;
	/** a coin-shop frame (lib/xp SHOP_LOOKS) */
	frame?: string | null;
}) {
	const ring = frameColors(frame);
	if (ring)
		return (
			<FrameRing colors={ring} size={size}>
				<Avatar
					name={name}
					image={image}
					size={size - 2 * (ringWidth(size) + 1)}
				/>
			</FrameRing>
		);
	if (image)
		return /\/svg(\?|$)/.test(image) ? (
			<View
				style={{
					width: size,
					height: size,
					borderRadius: size / 2,
					overflow: "hidden",
				}}
			>
				<SvgUri uri={image} width={size} height={size} />
			</View>
		) : (
			<Image
				source={{ uri: image }}
				style={{ width: size, height: size, borderRadius: size / 2 }}
			/>
		);
	return (
		<View
			className="items-center justify-center rounded-full bg-accent"
			style={{ width: size, height: size }}
		>
			<Text
				className="font-semibold text-accent-foreground"
				style={{ fontSize: size * 0.42 }}
			>
				{name.trim()[0]?.toUpperCase() ?? "?"}
			</Text>
		</View>
	);
}

/** Light/dark, beside your avatar: the website's theme toggle (a sun in the dark, a moon in the light). */
export function ThemeToggle() {
	const { theme } = useUniwind();
	const q = useQ();
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel="Toggle theme"
			onPress={() => toggleTheme(theme)}
			className="size-9 items-center justify-center rounded-lg"
		>
			<Icon
				name={theme === "dark" ? "sun" : "moon"}
				size={19}
				color={q.text2}
			/>
		</Pressable>
	);
}
