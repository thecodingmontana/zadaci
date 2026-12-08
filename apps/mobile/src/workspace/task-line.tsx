import { Pressable, Text } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { Icon } from "@/icons";
import { PrIcon, StatusIcon, useQ } from "@/workspace/task-bits";
import type { useTasks } from "@/workspace/tasks";

/** One task line (the website's MiniRow at phone width): complete, status, title, priority. */
export function TaskLine({
	x,
	t,
}: {
	x: TaskItem;
	t: Pick<ReturnType<typeof useTasks>, "open" | "toggle" | "canEdit">;
}) {
	const q = useQ();
	const done = x.status === "completed";
	return (
		<Pressable
			accessibilityRole="button"
			onPress={() => t.open(x)}
			className="min-h-[38px] flex-row items-center gap-3 border-t border-border px-4 py-2.5"
		>
			<Pressable
				accessibilityRole="checkbox"
				accessibilityState={{
					checked: done,
					disabled: !t.canEdit(x),
				}}
				accessibilityLabel={`Complete ${x.name}`}
				disabled={!t.canEdit(x)}
				onPress={() => t.toggle(x)}
				hitSlop={8}
				className="size-4 items-center justify-center rounded-full border"
				style={{
					borderColor: done ? q.done : q.borderStrong,
					backgroundColor: done ? q.done : undefined,
				}}
			>
				{done && <Icon name="tick" size={10} color="#fff" />}
			</Pressable>
			<StatusIcon status={x.status} />
			<Text
				numberOfLines={1}
				className={`min-w-0 flex-1 font-normal text-[14px] ${done ? "text-muted line-through" : "text-foreground"}`}
			>
				{x.name}
			</Text>
			<PrIcon p={x.priority} />
		</Pressable>
	);
}
