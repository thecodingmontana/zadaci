import { Text, View } from "react-native";
import type { NotificationItem } from "@zadaci/shared/graphql/operations";
import { Icon } from "@/icons";
import { Av, useQ } from "./task-bits";

// The website's notification pieces (inbox.tsx and notifications.tsx), shared by both pages.

/** Who did what: the actor in bold, what happened, then the task. */
export function NotificationText({ n }: { n: NotificationItem }) {
	const q = useQ();
	return (
		<Text className="font-normal text-sm leading-5 text-foreground">
			{n.actor ? (
				<>
					<Text className="font-semibold">{n.actor.name}</Text>{" "}
					<Text style={{ color: q.text2 }}>{n.text}</Text>{" "}
					{n.taskTitle && <Text className="font-medium">{n.taskTitle}</Text>}
				</>
			) : n.taskTitle ? (
				<>
					<Text className="font-semibold">{n.taskTitle}</Text>{" "}
					<Text style={{ color: q.text2 }}>{n.text}</Text>
				</>
			) : (
				<Text className="font-semibold">{n.text}</Text>
			)}
		</Text>
	);
}

/** The actor's face, or a clock (or a warning, for a project at risk) in a tinted circle. */
export function NotificationIcon({ n }: { n: NotificationItem }) {
	const q = useQ();
	if (n.actor)
		return <Av name={n.actor.name} image={n.actor.image} size={26} />;
	const c = n.projectId ? q.red : q.amber;
	return (
		<View
			className="size-[26px] items-center justify-center rounded-full"
			style={{ backgroundColor: `${c}2b` }}
		>
			<Icon
				name={
					n.type === "update" && n.projectId
						? "solar:danger-triangle-linear"
						: "solar:clock-circle-linear"
				}
				size={13}
				color={c}
			/>
		</View>
	);
}
