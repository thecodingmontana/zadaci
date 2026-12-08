import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Pressable, Text, View } from "react-native";
import type {
	ProjectStats,
	ProjectSummary,
	SettingsMember,
} from "@zadaci/shared/graphql/operations";
import { fmtDay } from "@zadaci/shared/lib/time";
import { Icon, iconOf } from "@/icons";
import { projectColor, useProjectStatus } from "@/workspace/parts";
import { Av, useQ } from "@/workspace/task-bits";

/** A project as a card (the website's ProjectCard): status, progress, tasks done, due and people. */
export function ProjectCard({
	p,
	s,
	people,
}: {
	p: ProjectSummary;
	s?: ProjectStats;
	people: Pick<SettingsMember, "id" | "name" | "image">[];
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const st = useProjectStatus()(p.status);
	const pct = s?.total ? Math.round((s.done / s.total) * 100) : 0;
	return (
		<Pressable
			accessibilityRole="link"
			onPress={() => router.push({ pathname: "/p/[id]", params: { id: p.id } })}
			className="gap-4 rounded-2xl border border-border bg-surface p-4"
		>
			<View className="flex-row items-center gap-2.5">
				<View
					className="size-7 items-center justify-center rounded-lg"
					style={{ backgroundColor: `${projectColor(p.color)}22` }}
				>
					<Icon
						name={iconOf(p.icon ?? "icon-[solar--folder-linear]")}
						size={15}
						color={projectColor(p.color)}
					/>
				</View>
				<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
					<Text
						numberOfLines={1}
						className="font-semibold text-[14px] text-foreground"
					>
						{p.title}
					</Text>
					{p.isFavorite && (
						<Icon name="solar:star-bold" size={12} color={q.amber} />
					)}
					{p.access === "private" && (
						<Icon name="solar:lock-keyhole-linear" size={12} color={q.text3} />
					)}
				</View>
				<View className="flex-row items-center gap-1.5 rounded-md border border-border px-2 py-0.5">
					<View
						className="size-1.5 rounded-full"
						style={{ backgroundColor: st.color }}
					/>
					<Text className="font-medium text-sm text-foreground">{st.name}</Text>
				</View>
			</View>
			<Text
				numberOfLines={2}
				className="font-normal text-sm leading-5"
				style={{ color: q.text2 }}
			>
				{p.description || "No description yet."}
			</Text>
			<View className="flex-row items-center gap-2.5">
				<View
					className="h-1.5 flex-1 overflow-hidden rounded-full"
					style={{ backgroundColor: q.surface2 }}
				>
					<View
						className="h-full rounded-full"
						style={{
							width: `${pct}%`,
							backgroundColor:
								p.status === "complete"
									? q.green
									: p.status === "risk"
										? q.red
										: accent,
						}}
					/>
				</View>
				<Text className="font-medium text-xs text-foreground">{pct}%</Text>
			</View>
			<View className="flex-row items-center gap-3 border-t border-border pt-3">
				<View className="flex-row items-center gap-1">
					<Icon name="solar:check-circle-linear" size={12} color={q.text2} />
					<Text className="font-normal text-sm" style={{ color: q.text2 }}>
						{s?.done ?? 0}/{s?.total ?? 0}
					</Text>
				</View>
				<View className="flex-row items-center gap-1">
					<Icon name="solar:calendar-linear" size={12} color={q.text2} />
					<Text className="font-normal text-sm" style={{ color: q.text2 }}>
						{fmtDay(p.dueDate)}
					</Text>
				</View>
				<View className="flex-1" />
				<View className="flex-row">
					{people.slice(0, 3).map((m, i) => (
						<View key={m.id} style={i ? { marginLeft: -5 } : undefined}>
							<Av name={m.name} image={m.image} />
						</View>
					))}
				</View>
			</View>
		</Pressable>
	);
}
