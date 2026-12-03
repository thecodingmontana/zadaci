import { Picture } from "@/settings/general";
import { useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { WorkspaceSummary } from "@zadaci/shared/graphql/operations";
import { Icon, type IconName } from "@/icons";

// The More page's card lists (icon on a soft tile, label, a count, where it goes), shared by More
// and Settings.

export function WorkspaceLogo({
	ws,
	size = 40,
}: {
	ws: WorkspaceSummary;
	size?: number;
}) {
	// generated pictures are SVG, which Image can't draw: Picture handles both
	if (ws.imageUrl)
		return <Picture uri={ws.imageUrl} size={size} radius={size / 4} />;
	return (
		<View
			className="items-center justify-center"
			style={{
				width: size,
				height: size,
				borderRadius: size / 4,
				backgroundColor: ws.color ?? "#ea5a32",
			}}
		>
			<Text
				className="font-semibold text-white"
				style={{ fontSize: size * 0.42 }}
			>
				{ws.name[0]?.toUpperCase()}
			</Text>
		</View>
	);
}

/** A list row in the website's style: icon on a soft tile, label, a count, then where it goes. */
export function Row({
	icon,
	tint,
	label,
	count,
	external,
	onPress,
	right,
}: {
	icon?: IconName;
	tint?: string;
	label: string;
	count?: number;
	external?: boolean;
	onPress: () => void;
	right?: ReactNode;
}) {
	const muted = useThemeColor("muted");
	const accent = useThemeColor("accent");
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityHint={external ? "Opens on the website" : undefined}
			onPress={onPress}
			className="flex-row items-center gap-3 border-t border-border px-4 py-3"
		>
			{icon ? (
				<View
					className="size-8 items-center justify-center rounded-lg"
					style={{ backgroundColor: `${tint ?? accent}1f` }}
				>
					<Icon name={icon} size={17} color={tint ?? accent} />
				</View>
			) : (
				<View
					className="ml-3 mr-2.5 size-2.5 rounded-full"
					style={{ backgroundColor: tint }}
				/>
			)}
			<Text
				numberOfLines={1}
				className="min-w-0 flex-1 font-medium text-sm text-foreground"
			>
				{label}
			</Text>
			{!!count && (
				<View className="min-w-5 items-center rounded-full bg-accent px-1.5 py-0.5">
					<Text className="font-semibold text-xs text-accent-foreground">
						{count}
					</Text>
				</View>
			)}
			{right ?? (
				<Icon
					name={
						external
							? "solar:arrow-right-up-linear"
							: "solar:alt-arrow-right-linear"
					}
					size={16}
					color={muted}
				/>
			)}
		</Pressable>
	);
}

export function Group({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<View className="gap-2">
			<Text className="px-1 font-semibold text-xs uppercase tracking-[1px] text-muted">
				{title}
			</Text>
			{/* the card clips the first row's top line, so rows can all draw one */}
			<View className="overflow-hidden rounded-2xl border border-border bg-surface">
				<View style={{ marginTop: -1 }}>{children}</View>
			</View>
		</View>
	);
}
