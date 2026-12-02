import { differenceInCalendarDays, parseISO } from "date-fns";
import { useState } from "react";
import { Text, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { isClosed } from "@zadaci/shared/lib/tasks";
import { isOverdue, sortTasks } from "@zadaci/shared/lib/view-engine";
import { useWorkspace } from "@/lib/workspaces";
import {
	Empty,
	LoadingCards,
	Panel,
	Segments,
	TabScreen,
	TaskRow,
} from "@/workspace/parts";
import { useTasks } from "@/workspace/tasks";

/** Open work grouped by when it's due, as the website's My Tasks; or what's done. */
function groups(tasks: TaskItem[]) {
	const now = new Date();
	const days = (t: TaskItem) =>
		t.dueDate ? differenceInCalendarDays(parseISO(t.dueDate), now) : null;
	const sorted = sortTasks(tasks, { f: "due", dir: 1 });
	return [
		{ name: "Overdue", tasks: sorted.filter((t) => isOverdue(t)) },
		{ name: "Today", tasks: sorted.filter((t) => days(t) === 0) },
		{
			name: "This week",
			tasks: sorted.filter((t) => {
				const n = days(t);
				return n !== null && n >= 1 && n <= 7;
			}),
		},
		{
			name: "Later",
			tasks: sorted.filter((t) => {
				const n = days(t);
				return n !== null && n > 7;
			}),
		},
		{ name: "No date", tasks: sorted.filter((t) => !t.dueDate) },
	].filter((g) => g.tasks.length);
}

export default function MyTasks() {
	const slug = useWorkspace();
	const t = useTasks(slug);
	const [show, setShow] = useState<"open" | "done">("open");
	const mine = t.tasks.filter((x) => x.assigneeId === t.meId);
	const open = mine.filter((x) => !isClosed(x.status));
	const done = sortTasks(
		mine.filter((x) => x.status === "completed"),
		{ f: "updated", dir: 1 },
	);
	const row = (x: TaskItem) => (
		<TaskRow
			key={x.id}
			task={x}
			project={t.project(x.projectId)}
			onToggle={t.canEdit(x) ? () => t.toggle(x) : undefined}
			onPress={() => t.open(x)}
		/>
	);
	return (
		<TabScreen
			title="My Tasks"
			subtitle={t.ws ? `${open.length} open, assigned to you` : undefined}
			refreshing={t.refreshing}
			onRefresh={t.refresh}
		>
			{!t.ws ? (
				t.error ? (
					<Text className="font-normal text-sm text-danger">{t.error}</Text>
				) : (
					<LoadingCards />
				)
			) : (
				<>
					<Segments
						value={show}
						onChange={setShow}
						items={[
							{ key: "open", label: "Open", count: open.length },
							{ key: "done", label: "Done", count: done.length },
						]}
					/>
					{show === "done" ? (
						<Panel title="Completed">
							{done.length ? (
								done.map(row)
							) : (
								<Empty
									icon="solar:check-circle-linear"
									title="Nothing done yet"
									hint="Tasks you finish show here."
								/>
							)}
						</Panel>
					) : open.length ? (
						groups(open).map((g) => (
							<Panel key={g.name} title={`${g.name} · ${g.tasks.length}`}>
								{g.tasks.map(row)}
							</Panel>
						))
					) : (
						<View className="overflow-hidden rounded-2xl border border-border bg-surface">
							<View style={{ marginTop: -1 }}>
								<Empty
									icon="solar:checklist-minimalistic-linear"
									title="You're all clear"
									hint="Nothing is assigned to you. Add a task with the + button."
								/>
							</View>
						</View>
					)}
				</>
			)}
		</TabScreen>
	);
}
