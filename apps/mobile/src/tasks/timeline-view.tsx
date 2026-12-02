import { useState } from "react";
import { Text, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import type { GroupBy } from "@zadaci/shared/lib/view-engine";

export type Zoom = "day" | "week" | "month";
export type TimelineState = { zoom: Zoom; group: GroupBy };

/** PLACEHOLDER (fork C): the timeline's zoom and grouping, remembered per project. */
export function useTimelineState(_key: string, defaultGroup: GroupBy) {
	const [state, set] = useState<TimelineState>({
		zoom: "week",
		group: defaultGroup,
	});
	return [
		state,
		(patch: Partial<TimelineState>) => set((s) => ({ ...s, ...patch })),
	] as const;
}

/** PLACEHOLDER (fork C): Today, zoom and group, shown in the toolbar. */
export function TimelineControls(_: {
	state: TimelineState;
	setState: (patch: Partial<TimelineState>) => void;
	onToday: () => void;
}) {
	return null;
}

/** PLACEHOLDER (fork C): the website's timeline (timeline-view.tsx). */
export function TimelineView(_: {
	tasks: TaskItem[];
	milestones: { id: string; name: string; date: string; color: string }[];
	zoom: Zoom;
	group: GroupBy;
	project?: string;
	todayTick: number;
	onNew?: () => void;
}) {
	return (
		<View className="p-4">
			<Text className="text-foreground">Timeline</Text>
		</View>
	);
}
