import { Skeleton, useThemeColor } from "heroui-native";
import { Pressable, Text, View } from "react-native";
import { useUniwind } from "uniwind";
import { PCOLORS } from "@zadaci/shared/lib/onboarding";
import { pstat } from "@zadaci/shared/lib/projects";
import { Icon, type IconName } from "@/icons";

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
