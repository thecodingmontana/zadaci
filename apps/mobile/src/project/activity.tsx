import { useThemeColor } from "heroui-native";
import { ScrollView, Text, View } from "react-native";
import type { ActivityItem } from "@zadaci/shared/graphql/operations";
import { ago, byDay } from "@zadaci/shared/lib/time";
import { authClient } from "@/lib/auth";
import { openTask } from "@/tasks/context";
import { Empty, SkeletonRows } from "@/workspace/parts";
import { Av, useQ } from "@/workspace/task-bits";
import { Refresh } from "@/workspace/refresh";

/** One feed line: "You archived project Atlas · 2h ago" (components/activity/activity-item.tsx). */
export function ActivityLine({ a }: { a: ActivityItem }) {
	const q = useQ();
	const meId = authClient.useSession().data?.user.id;
	const name = a.actor
		? a.actor.id === meId
			? "You"
			: a.actor.name
		: "Someone";
	// a task line opens the task itself
	const task = a.kind === "task" && a.taskId ? a.taskId : null;
	return (
		<View className="flex-row items-start gap-2.5 py-2">
			<Av name={a.actor?.name ?? "?"} image={a.actor?.image} />
			<Text className="flex-1 font-normal text-sm leading-5 text-foreground">
				<Text className="font-semibold">{name}</Text>
				{a.via === "assistant" && (
					<Text style={{ color: q.text3 }}> via Zad</Text>
				)}{" "}
				<Text style={{ color: q.text2 }}>{a.verb}</Text>{" "}
				{a.target && (
					<Text
						className="font-medium"
						onPress={task ? () => openTask(task) : undefined}
						suppressHighlighting
					>
						{a.target}
					</Text>
				)}{" "}
				{a.extra && <Text style={{ color: q.text2 }}>{a.extra}</Text>}
			</Text>
			<Text className="pt-0.5 font-normal text-xs" style={{ color: q.text3 }}>
				{ago(a.createdAt)}
			</Text>
		</View>
	);
}

/** The project's Activity tab: changes by day, newest first. */
export function ProjectActivity({
	activity,
	refreshing,
	onRefresh,
}: {
	slug: string;
	/** undefined while it loads */
	activity?: ActivityItem[];
	refreshing: boolean;
	onRefresh: () => void;
}) {
	const accent = useThemeColor("accent");
	return (
		<ScrollView
			contentContainerClassName="px-4 pt-4 pb-10"
			refreshControl={
				<Refresh
					refreshing={refreshing}
					onRefresh={onRefresh}
					tintColor={accent}
					colors={[accent]}
				/>
			}
		>
			<ActivityFeed
				activity={activity}
				hint="Changes to this project will appear here."
			/>
		</ScrollView>
	);
}

/** Changes by day, newest first; skeleton rows while they load. */
export function ActivityFeed({
	activity,
	hint,
}: {
	activity?: ActivityItem[];
	hint: string;
}) {
	const q = useQ();
	return (
		<>
			{!activity ? (
				<View className="-mx-4">
					<SkeletonRows rows={6} avatar />
				</View>
			) : activity.length ? (
				byDay(activity).map(([day, list]) => (
					<View key={day} className="mb-3">
						<Text
							className="mb-1 font-semibold text-xs uppercase tracking-[1px]"
							style={{ color: q.text3 }}
						>
							{day}
						</Text>
						{list.map((a) => (
							<ActivityLine key={a.id} a={a} />
						))}
					</View>
				))
			) : (
				<Empty
					icon="hugeicons:activity-01"
					title="No activity yet"
					hint={hint}
				/>
			)}
		</>
	);
}
