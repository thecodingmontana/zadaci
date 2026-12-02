import { router } from "expo-router";
import { Skeleton, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import {
	Image,
	Pressable,
	RefreshControl,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { PCOLORS } from "@zadaci/shared/lib/onboarding";
import { pstat } from "@zadaci/shared/lib/projects";
import { isOverdue } from "@zadaci/shared/lib/view-engine";
import { Icon, type IconName } from "@/icons";
import { authClient } from "@/lib/auth";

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

export const projectColor = (color: string | null | undefined) =>
	PCOLORS[color ?? ""] ?? color ?? PCOLORS.indigo;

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
	return (
		<ScrollView
			className="flex-1 bg-background"
			contentContainerClassName="gap-5 px-5"
			contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 32 }}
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
			<View className="flex-row items-center justify-between gap-3">
				<View className="min-w-0 flex-1 gap-1">
					<Text
						className="font-display text-[26px] leading-[30px] text-foreground"
						style={{ letterSpacing: -0.9 }}
						numberOfLines={2}
					>
						{title}
					</Text>
					{subtitle && (
						<Text className="font-normal text-sm text-muted">{subtitle}</Text>
					)}
				</View>
				<Me />
			</View>
			{children}
		</ScrollView>
	);
}

/** The signed-in person's picture or initial. */
export function Me({ size = 36 }: { size?: number }) {
	const user = authClient.useSession().data?.user;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel="Account and workspace"
			onPress={() => router.navigate("/more")}
			hitSlop={6}
		>
			<Avatar name={user?.name ?? ""} image={user?.image} size={size} />
		</Pressable>
	);
}

export function Avatar({
	name,
	image,
	size = 28,
}: {
	name: string;
	image?: string | null;
	size?: number;
}) {
	if (image)
		return (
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

/** A bordered panel with a heading and an optional action, as the website's .panel. */
export function Panel({
	title,
	action,
	children,
}: {
	title: string;
	action?: { label: string; onPress: () => void };
	children: ReactNode;
}) {
	const muted = useThemeColor("muted");
	return (
		<View className="overflow-hidden rounded-2xl border border-border bg-surface">
			<View className="flex-row items-center justify-between px-4 pt-3.5 pb-2">
				<Text className="font-semibold text-base text-foreground">{title}</Text>
				{action && (
					<Pressable
						accessibilityRole="button"
						onPress={action.onPress}
						hitSlop={8}
						className="flex-row items-center gap-0.5"
					>
						<Text className="font-medium text-sm text-muted">
							{action.label}
						</Text>
						<Icon name="solar:alt-arrow-right-linear" size={14} color={muted} />
					</Pressable>
				)}
			</View>
			{children}
		</View>
	);
}

/** One number on Home: label, figure, and a line under it; tapping goes to its page. */
export function Stat({
	icon,
	label,
	value,
	note,
	tone,
	onPress,
}: {
	icon: IconName;
	label: string;
	value: number;
	note: string;
	tone?: string;
	onPress?: () => void;
}) {
	const muted = useThemeColor("muted");
	return (
		<Pressable
			accessibilityRole="button"
			onPress={onPress}
			className="min-w-0 flex-1 gap-1.5 rounded-2xl border border-border bg-surface p-3.5"
		>
			<View className="flex-row items-center gap-1.5">
				<Icon name={icon} size={14} color={muted} />
				<Text numberOfLines={1} className="font-medium text-xs text-muted">
					{label}
				</Text>
			</View>
			<Text
				className="font-semibold text-2xl text-foreground"
				style={tone ? { color: tone } : undefined}
			>
				{value}
			</Text>
			<Text
				numberOfLines={1}
				className="font-normal text-xs text-muted"
				style={tone ? { color: tone } : undefined}
			>
				{note}
			</Text>
		</Pressable>
	);
}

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

const shortDate = (day: string) =>
	new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
	});

/**
 * One task, as the website's MiniRow: a round check to complete it, the name, its project and
 * when it's due (red once overdue).
 */
export function TaskRow({
	task,
	project,
	onToggle,
	onPress,
}: {
	task: TaskItem;
	project?: { title: string; color: string | null };
	onToggle?: () => void;
	onPress?: () => void;
}) {
	const tones = useTones();
	const muted = useThemeColor("muted");
	const done = task.status === "completed";
	const late = isOverdue(task);
	return (
		<Pressable
			accessibilityRole="button"
			onPress={onPress}
			className="flex-row items-center gap-3 border-t border-border px-4 py-3"
		>
			<Pressable
				accessibilityRole="checkbox"
				accessibilityState={{ checked: done, disabled: !onToggle }}
				accessibilityLabel={`Complete ${task.name}`}
				onPress={onToggle}
				disabled={!onToggle}
				hitSlop={10}
			>
				{done ? (
					<Icon name="checkCircle" size={22} color={tones.green} />
				) : (
					// an empty ring until it's done, as the website's round checkbox
					<View
						className="m-px size-5 rounded-full"
						style={{ borderWidth: 1.5, borderColor: muted }}
					/>
				)}
			</Pressable>
			<View className="min-w-0 flex-1 gap-0.5">
				<Text
					numberOfLines={1}
					className={`font-medium text-sm ${done ? "text-muted line-through" : "text-foreground"}`}
				>
					{task.name}
				</Text>
				{project && (
					<View className="flex-row items-center gap-1.5">
						<View
							className="size-2 rounded-full"
							style={{ backgroundColor: projectColor(project.color) }}
						/>
						<Text numberOfLines={1} className="font-normal text-xs text-muted">
							{project.title}
						</Text>
					</View>
				)}
			</View>
			{task.dueDate && (
				<Text
					className="font-medium text-xs"
					style={{ color: late ? tones.red : muted }}
				>
					{shortDate(task.dueDate)}
				</Text>
			)}
		</Pressable>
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
export function LoadingCards() {
	return (
		<View className="gap-3">
			<View className="flex-row gap-3">
				<Skeleton className="h-24 flex-1 rounded-2xl" />
				<Skeleton className="h-24 flex-1 rounded-2xl" />
			</View>
			<View className="flex-row gap-3">
				<Skeleton className="h-24 flex-1 rounded-2xl" />
				<Skeleton className="h-24 flex-1 rounded-2xl" />
			</View>
			<Skeleton className="h-64 rounded-2xl" />
		</View>
	);
}
