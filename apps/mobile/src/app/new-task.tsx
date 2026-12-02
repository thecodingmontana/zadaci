import { router } from "expo-router";
import { Input, Label, TextField } from "heroui-native";
import { useState } from "react";
import { CREATE_TASK } from "@zadaci/shared/graphql/operations";
import { PRIORITIES } from "@zadaci/shared/lib/tasks";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useWorkspace } from "@/lib/workspaces";
import { Chips, FieldLabel, FormScreen } from "@/workspace/form-screen";
import { LoadingCards, projectColor } from "@/workspace/parts";
import { useTasks } from "@/workspace/tasks";

const day = (offset: number) => {
	const d = new Date();
	d.setDate(d.getDate() + offset);
	return d.toLocaleDateString("en-CA");
};
const DUE = {
	none: null,
	today: 0,
	tomorrow: 1,
	week: 7,
} as const;

/** A new task, as the website's quick add: name, project, when, how urgent; assigned to you. */
export default function NewTask() {
	const slug = useWorkspace();
	const { ws, meId } = useTasks(slug);
	const projects = (ws?.projects ?? []).filter(
		(p) => p.myAccess === "edit" || p.myAccess === "full",
	);
	const [title, setTitle] = useState("");
	const [projectId, setProjectId] = useState<string>("");
	const [due, setDue] = useState<keyof typeof DUE>("none");
	const [prio, setPrio] = useState<string>("none");
	const [mine, setMine] = useState<"me" | "nobody">("me");
	const [busy, setBusy] = useState(false);
	const project = projectId || projects[0]?.id || "";

	async function create() {
		if (!slug || !title.trim() || !project) return;
		setBusy(true);
		try {
			const offset = DUE[due];
			await graphql(CREATE_TASK, {
				slug,
				input: {
					projectId: project,
					title: title.trim(),
					priority: prio,
					dueDate: offset === null ? null : day(offset),
					assigneeId: mine === "me" && meId ? meId : null,
				},
			});
			toast.success("Task added", { desc: title.trim() });
			router.back();
		} catch (e) {
			setBusy(false);
			toast.error("Couldn't add the task", { desc: (e as Error).message });
		}
	}

	return (
		<FormScreen
			title="New task"
			action="Add task"
			busy={busy}
			disabled={!title.trim() || !project}
			onSubmit={create}
		>
			{!ws ? (
				<LoadingCards />
			) : (
				<>
					<TextField>
						<Label>Task name</Label>
						<Input
							value={title}
							onChangeText={setTitle}
							placeholder="e.g. Draft the launch email"
							autoFocus
							returnKeyType="done"
							onSubmitEditing={create}
						/>
					</TextField>
					<FieldLabel>Project</FieldLabel>
					<Chips
						value={project}
						onChange={setProjectId}
						items={projects.map((p) => ({
							key: p.id,
							label: p.title,
							color: projectColor(p.color),
						}))}
					/>
					<FieldLabel>Due</FieldLabel>
					<Chips
						value={due}
						onChange={setDue}
						items={[
							{ key: "none", label: "No date" },
							{ key: "today", label: "Today" },
							{ key: "tomorrow", label: "Tomorrow" },
							{ key: "week", label: "In a week" },
						]}
					/>
					<FieldLabel>Priority</FieldLabel>
					<Chips
						value={prio}
						onChange={setPrio}
						items={PRIORITIES.map((p) => ({ key: p.id, label: p.name }))}
					/>
					<FieldLabel>Assignee</FieldLabel>
					<Chips
						value={mine}
						onChange={setMine}
						items={[
							{ key: "me", label: "Me" },
							{ key: "nobody", label: "Nobody yet" },
						]}
					/>
				</>
			)}
		</FormScreen>
	);
}
