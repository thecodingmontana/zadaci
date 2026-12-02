import { useLocalSearchParams } from "expo-router";
import { TaskPage } from "@/tasks/task-page";

/** A task, as the website's task drawer, as its own page. */
export default function TaskRoute() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return <TaskPage id={id} />;
}
