import { router } from "expo-router";
import { Input, Label, TextField } from "heroui-native";
import { useState } from "react";
import { CREATE_PROJECT } from "@zadaci/shared/graphql/operations";
import { PCOLORS } from "@zadaci/shared/lib/onboarding";
import { PROJECT_ICONS } from "@zadaci/shared/lib/projects";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useWorkspace } from "@/lib/workspaces";
import { Chips, FieldLabel, FormScreen } from "@/workspace/form-screen";

const COLORS = Object.keys(PCOLORS);

/** A new project: a name and a colour (the website's form has the rest, editable there later). */
export default function NewProject() {
	const slug = useWorkspace();
	const [title, setTitle] = useState("");
	const [color, setColor] = useState(COLORS[0] ?? "indigo");
	const [busy, setBusy] = useState(false);

	async function create() {
		if (!slug || !title.trim()) return;
		setBusy(true);
		try {
			await graphql(CREATE_PROJECT, {
				slug,
				input: {
					title: title.trim(),
					color,
					icon: PROJECT_ICONS[0][0],
				},
			});
			toast.success("Project created", { desc: title.trim() });
			router.back();
		} catch (e) {
			setBusy(false);
			toast.error("Couldn't create the project", {
				desc: (e as Error).message,
			});
		}
	}

	return (
		<FormScreen
			title="New project"
			action="Create project"
			busy={busy}
			disabled={!title.trim()}
			onSubmit={create}
		>
			<TextField>
				<Label>Project name</Label>
				<Input
					value={title}
					onChangeText={setTitle}
					placeholder="e.g. Website launch"
					autoFocus
					returnKeyType="done"
					onSubmitEditing={create}
				/>
			</TextField>
			<FieldLabel>Colour</FieldLabel>
			<Chips
				value={color}
				onChange={setColor}
				items={COLORS.map((c) => ({
					key: c,
					label: c[0].toUpperCase() + c.slice(1),
					color: PCOLORS[c],
				}))}
			/>
		</FormScreen>
	);
}
