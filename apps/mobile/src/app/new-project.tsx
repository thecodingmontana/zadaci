import { router } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
	CREATE_PROJECT,
	DUPLICATE_PROJECT,
	SHELL,
	UPDATE_PROJECT,
} from "@zadaci/shared/graphql/operations";
import { PROJECT_ICONS, PROJECT_TEMPLATES } from "@zadaci/shared/lib/projects";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, iconOf } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { ProjectFields } from "@/project/fields";
import { Sheet } from "@/workspace/sheet";
import { useProjectsData } from "@/workspace/data";
import { PickPill, PillText, useQ } from "@/workspace/task-bits";

/** "New project", as the website's project modal (components/projects/project-modal.tsx). */
export default function NewProject() {
	const slug = useWorkspace();
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const ws = useProjectsData(slug).data?.workspace;
	const members = ws?.members ?? [];
	const teams = ws?.teams ?? [];
	const me = members.find((m) => m.isMe)?.id ?? "";
	// the workspace's own templates: projects marked "Use as template"
	const mine = (
		useQuery(SHELL, slug ? { slug } : null).data?.workspace?.projects ?? []
	).filter((p) => p.isTemplate);
	const [form, setForm] = useState({
		title: "",
		description: "",
		icon: PROJECT_ICONS[0][0] as string,
		color: "indigo",
		teamId: null as string | null,
		leadId: null as string | null,
		dueDate: "",
		template: "blank",
	});
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
		setForm((f) => ({ ...f, [k]: v }));
	// as on the website: the first team and you, until picked otherwise
	const teamId = form.teamId ?? teams[0]?.id ?? "";
	const leadId = form.leadId ?? me;
	// guests can't lead projects
	const leads = members.filter((m) => m.role !== "guest");
	const team = teams.find((t) => t.id === teamId);
	const lead = members.find((m) => m.id === leadId);

	async function submit() {
		const title = form.title.trim();
		if (!title) return setErr("Give the project a name");
		if (!slug) return;
		setBusy(true);
		const n =
			PROJECT_TEMPLATES.find((t) => t.id === form.template)?.tasks.length ?? 0;
		const input = {
			title,
			description: form.description.trim() || null,
			icon: form.icon,
			color: form.color,
			teamId: teamId || null,
			leadId: leadId || null,
			dueDate: form.dueDate || null,
		};
		const own = mine.find((p) => p.id === form.template);
		try {
			if (own) {
				// a copy of the template under the new name, then this form's choices on top
				await toast.promise(
					(async () => {
						const { duplicateProject } = await graphql(DUPLICATE_PROJECT, {
							slug,
							projectId: own.id,
							title,
						});
						await graphql(UPDATE_PROJECT, {
							slug,
							projectId: duplicateProject.id,
							input,
						});
					})(),
					{
						loading: `Creating ${title}…`,
						success: `Created ${title} from ${own.title}`,
						error: "Couldn't create the project",
					},
				);
				router.back();
				return;
			}
			await toast.promise(
				graphql(CREATE_PROJECT, {
					slug,
					input: { ...input, template: form.template },
				}),
				{
					loading: `Creating ${title}…`,
					success: `Created ${title}${n ? ` with ${n} starter tasks` : ""}`,
					error: "Couldn't create the project",
				},
			);
			router.back();
		} catch (e) {
			setBusy(false);
			setErr((e as Error).message);
		}
	}

	const label = (text: string) => (
		<Text className="font-medium text-sm text-foreground">{text}</Text>
	);
	const select = (text: string, empty?: boolean) => (
		<>
			<PillText empty={empty}>{text}</PillText>
			<View className="flex-1" />
			<Icon name="solar:alt-arrow-down-linear" size={14} color={q.text2} />
		</>
	);
	const selectClass =
		"h-11 flex-row items-center gap-2 rounded-lg border border-border bg-field px-3";

	return (
		<Sheet
			title="New project"
			busy={busy}
			footer={
				<>
					<Button size="lg" onPress={submit} isDisabled={busy}>
						{busy ? (
							<Spinner color={onAccent} />
						) : (
							<Button.Label>Create project</Button.Label>
						)}
					</Button>
					<Button
						size="lg"
						variant="outline"
						onPress={() => router.back()}
						isDisabled={busy}
					>
						<Button.Label>Cancel</Button.Label>
					</Button>
				</>
			}
		>
			<ScrollView
				contentContainerClassName="gap-4 px-4 pb-4"
				keyboardShouldPersistTaps="handled"
			>
				<Text className="-mt-1 font-normal text-sm" style={{ color: q.text2 }}>
					Projects hold tasks, files, and conversations for one body of work.
				</Text>

				<ProjectFields
					form={form}
					set={set}
					err={err}
					setErr={setErr}
					autoFocus
					team={
						<PickPill
							label="Team"
							className={selectClass}
							pill={select(team?.name ?? "No team", !team)}
							items={[
								{ id: "", name: "No team", on: !teamId },
								...teams.map((t) => ({
									id: t.id,
									name: t.name,
									on: t.id === teamId,
								})),
							]}
							onPick={(id) => set("teamId", id)}
						/>
					}
					lead={
						<PickPill
							label="Lead"
							className={selectClass}
							pill={select(lead?.name ?? "No lead", !lead)}
							items={leads.map((m) => ({
								id: m.id,
								name: m.name,
								on: m.id === leadId,
							}))}
							onPick={(id) => set("leadId", id)}
						/>
					}
				/>

				<View className="gap-1.5">
					{label("Template")}
					<View className="flex-row flex-wrap gap-2">
						{PROJECT_TEMPLATES.map((t) => {
							const on = form.template === t.id;
							return (
								<Pressable
									key={t.id}
									accessibilityRole="radio"
									accessibilityState={{ selected: on }}
									onPress={() => set("template", t.id)}
									className="gap-1 rounded-xl border p-2.5"
									style={{
										width: "48.5%",
										borderColor: on ? accent : q.borderStrong,
										backgroundColor: on ? `${accent}12` : undefined,
									}}
								>
									<Icon
										name={iconOf(t.icon)}
										size={16}
										color={on ? accent : q.text2}
									/>
									<Text className="font-semibold text-[12.5px] text-foreground">
										{t.name}
									</Text>
									<Text
										numberOfLines={2}
										className="font-normal text-xs"
										style={{ color: q.text3 }}
									>
										{t.tasks.length
											? `${t.tasks.length} starter tasks`
											: t.desc}
									</Text>
								</Pressable>
							);
						})}
						{mine.map((p) => {
							const on = form.template === p.id;
							return (
								<Pressable
									key={p.id}
									accessibilityRole="radio"
									accessibilityState={{ selected: on }}
									onPress={() => set("template", p.id)}
									className="gap-1 rounded-xl border p-2.5"
									style={{
										width: "48.5%",
										borderColor: on ? accent : q.borderStrong,
										backgroundColor: on ? `${accent}12` : undefined,
									}}
								>
									<Icon
										name={iconOf(p.icon ?? "icon-[solar--folder-linear]")}
										size={16}
										color={on ? accent : q.text2}
									/>
									<Text
										numberOfLines={1}
										className="font-semibold text-[12.5px] text-foreground"
									>
										{p.title}
									</Text>
									<Text
										className="font-normal text-xs"
										style={{ color: q.text3 }}
									>
										Your template
									</Text>
								</Pressable>
							);
						})}
					</View>
				</View>
			</ScrollView>
		</Sheet>
	);
}
