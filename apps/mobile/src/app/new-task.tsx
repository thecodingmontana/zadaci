import { applyQuick, parseQuick } from "@zadaci/shared/lib/quick-add";
import { localDay } from "@zadaci/shared/lib/streak";
import * as DocumentPicker from "expo-document-picker";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Spinner, Switch, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
	CREATE_TASK,
	TASK_TEMPLATES,
	type TaskItem,
} from "@zadaci/shared/graphql/operations";
import { FILE_TYPES, fileKind, fmtSize } from "@zadaci/shared/lib/files";
import { hasRight } from "@zadaci/shared/lib/permissions";
import {
	descriptionHtml,
	PRIORITIES,
	priority,
	RECURS,
	TASK_STATUSES,
	taskStatus,
} from "@zadaci/shared/lib/tasks";
import { toast } from "@zadaci/shared/lib/toast";
import { useLabelPick, useLabels } from "@/lib/labels";
import { assigneeLabel } from "@/tasks/cells";
import { Icon, iconOf } from "@/icons";
import { noOutline } from "@/workspace/task-bits";
import { graphql } from "@/lib/api";
import { addTaskOffline } from "@/lib/db";
import { OFFLINE_NOTE, queueIfOffline } from "@/lib/outbox";
import { useQuery } from "@/lib/query";
import { useOwner } from "@/lib/use-data";
import { useWorkspace } from "@/lib/workspaces";
import { projectColor } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import {
	Av,
	DateContent,
	labelColor,
	PickPill,
	PillIcon,
	PillText,
	PrIcon,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import { useTasks } from "@/workspace/tasks";
import { attachToTask } from "@/lib/upload";

type Picked = DocumentPicker.DocumentPickerAsset;

/** The website's day format for a pill (time.ts fmtDay): "Dec 3", with the year when not this one. */
const fmtDay = (day: string) => {
	const d = new Date(`${day}T00:00:00`);
	return d.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
	});
};

/**
 * "New task", as the website's modal (components/tasks/new-task.tsx): the name, a description,
 * pills for project, status, assignees, priority, due and start dates, labels and repeat, then
 * subtasks and attachments; "Create more" keeps it open for the next one.
 */
export default function NewTask() {
	const owner = useOwner();
	const slug = useWorkspace();
	const { ws } = useTasks(slug);
	const q = useQ();
	const labels = useLabels();
	const muted = useThemeColor("muted");
	const onAccent = useThemeColor("accent-foreground");
	const danger = useThemeColor("danger");
	const members = ws?.members ?? [];
	const writable = (ws?.projects ?? []).filter(
		(p) => p.status !== "complete" && hasRight(p.myAccess, "edit"),
	);
	// opened from "New task" or a group's "Add task": who it's for, and the group's date or status
	const prefill = useLocalSearchParams<{
		/** text shared into Zadaci from another app (app/share.tsx) */
		title?: string;
		projectId?: string;
		status?: string;
		assigneeId?: string;
		dueDate?: string;
	}>();
	const initial = (
		projectId = prefill.projectId ?? "",
		status = prefill.status ?? "todo",
	) => ({
		title: prefill.title ?? "",
		description: "",
		projectId,
		status,
		// the same blank defaults as adding from a column: unassigned, no priority
		assigneeIds: prefill.assigneeId ? [prefill.assigneeId] : ([] as string[]),
		priority: "none",
		dueDate: (prefill.dueDate ?? null) as string | null,
		startDate: null as string | null,
		labels: [] as string[],
		recur: null as string | null,
		subtasks: [] as string[],
		files: [] as Picked[],
		templateId: null as string | null,
	});
	const [form, setForm] = useState(initial);
	const templates =
		useQuery(TASK_TEMPLATES, slug ? { slug } : null).data?.workspace
			?.taskTemplates ?? [];
	const template = templates.find((t) => t.id === form.templateId);
	// a template fills in what's still blank; its description and subtasks come from the server
	const pickTemplate = (id: string) => {
		const t = templates.find((x) => x.id === id);
		setForm((f) =>
			t
				? {
						...f,
						templateId: t.id,
						title: f.title.trim() ? f.title : t.title,
						priority: t.priority,
						labels: t.labels,
					}
				: { ...f, templateId: null },
		);
	};
	const [more, setMore] = useState(false);
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const [sub, setSub] = useState("");
	const [focus, setFocus] = useState(false);
	const accent = useThemeColor("accent");
	const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
		setForm((f) => ({ ...f, [k]: v }));
	const labelPick = useLabelPick(form.labels, (ids) => set("labels", ids));
	const projectId = form.projectId || writable[0]?.id || "";
	const p = writable.find((x) => x.id === projectId);
	const quick = {
		today: localDay(Intl.DateTimeFormat().resolvedOptions().timeZone),
		projects: writable,
		members,
	};
	const people = form.assigneeIds.flatMap(
		(id) => members.find((m) => m.id === id) ?? [],
	);

	async function submit() {
		// a token typed last (no space after it yet) counts too
		const typed = parseQuick(`${form.title} `, quick);
		const f = applyQuick({ ...form, projectId }, typed.set);
		const title = typed.title.trim();
		if (!title) return setErr("Give the task a name");
		if (!f.projectId || !slug)
			return setErr("You can't add tasks to any project yet");
		setBusy(true);
		const id = toast.pending(`Adding “${title}”…`);
		let task: TaskItem;
		try {
			const start =
				form.startDate && f.dueDate && form.startDate > f.dueDate
					? f.dueDate
					: form.startDate;
			task = (
				await graphql(CREATE_TASK, {
					slug,
					input: {
						projectId: f.projectId,
						title,
						description: form.description.trim()
							? descriptionHtml(form.description.trim())
							: null,
						status: form.status,
						assigneeIds: f.assigneeIds,
						priority: f.priority,
						dueDate: f.dueDate,
						startDate: start,
						labels: form.labels,
						recur: form.recur,
						templateId: form.templateId,
					},
				})
			).createTask;
			toast.update(id, { title: `Created ${task.key}`, type: "success" });
		} catch (e) {
			// offline: it shows now and is sent once there's a connection
			const kept = await addTaskOffline(owner, e);
			if (kept) {
				task = kept;
				toast.update(id, {
					title: `Added “${title}”`,
					desc: OFFLINE_NOTE,
					type: "success",
				});
			} else {
				setBusy(false);
				return toast.update(id, {
					title: "Couldn't add the task",
					desc: (e as Error).message,
					type: "error",
				});
			}
		}
		for (const name of form.subtasks)
			await graphql(CREATE_TASK, {
				slug,
				input: {
					projectId: f.projectId,
					parentId: task.id,
					title: name,
					status: "todo",
				},
			}).catch(async (e: Error) => {
				if (!(await queueIfOffline(owner, e)))
					toast.error("Couldn't add the task", { desc: e.message });
			});
		// offline (or a task made offline): kept on the phone, uploaded once there's a connection
		for (const file of form.files)
			await attachToTask(owner, slug, task.id, file).catch((e: Error) =>
				toast.error(`Couldn't upload ${file.name}`, { desc: e.message }),
			);
		setBusy(false);
		if (more) setForm(initial(projectId, form.status));
		else router.back();
	}

	async function attach() {
		const picked = await DocumentPicker.getDocumentAsync({
			multiple: true,
			copyToCacheDirectory: true,
		});
		if (!picked.canceled) set("files", [...form.files, ...picked.assets]);
	}

	const field = "rounded-lg border border-border bg-field px-3 text-foreground";
	return (
		<Sheet
			title="New task"
			busy={busy}
			footer={
				<>
					<View className="flex-row items-center gap-2">
						<Switch isSelected={more} onSelectedChange={setMore} />
						<Text
							className="font-normal text-sm"
							style={{ color: q.text2 }}
							onPress={() => setMore(!more)}
						>
							Create more
						</Text>
					</View>
					<Button size="lg" onPress={submit} isDisabled={busy}>
						{busy ? (
							<Spinner color={onAccent} />
						) : (
							<Button.Label>Create task</Button.Label>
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
				contentContainerClassName="gap-3 px-4 pb-4"
				keyboardShouldPersistTaps="handled"
			>
				<View className="gap-1">
					<TextInput
						accessibilityLabel="Task name"
						placeholder="Task name, e.g. Ship it tomorrow #project @name"
						placeholderTextColor={q.text3}
						value={form.title}
						onChangeText={(v) => {
							// finished tokens move into the chips below as you type
							const typed = parseQuick(v, quick);
							setForm((f) =>
								applyQuick({ ...f, title: typed.title }, typed.set),
							);
							if (err) setErr("");
						}}
						maxLength={500}
						autoFocus
						className={`${field} h-11 font-medium text-[14px]`}
						onFocus={() => setFocus(true)}
						onBlur={() => setFocus(false)}
						style={{
							...noOutline,
							borderColor: err ? danger : focus ? accent : undefined,
						}}
					/>
					{!!err && (
						<View
							className="flex-row items-center gap-1"
							accessibilityLiveRegion="polite"
						>
							<Icon
								name="solar:danger-circle-linear"
								size={12}
								color={danger}
							/>
							<Text className="font-normal text-xs text-danger">{err}</Text>
						</View>
					)}
				</View>
				<TextInput
					accessibilityLabel="Description"
					style={noOutline}
					placeholder="Add a description… (optional)"
					placeholderTextColor={q.text3}
					value={form.description}
					onChangeText={(v) => set("description", v)}
					multiline
					textAlignVertical="top"
					className={`${field} min-h-[76px] py-2.5 font-normal text-sm`}
				/>
				<View className="flex-row flex-wrap gap-1.5">
					{!!templates.length && (
						<PickPill
							label="Template"
							search="Find a template…"
							pill={
								<>
									<Icon
										name="solar:documents-linear"
										size={13}
										color={q.text2}
									/>
									<PillText empty={!template}>
										{template?.name ?? "Template"}
									</PillText>
								</>
							}
							items={[
								{ id: "", name: "No template", on: !template },
								...templates.map((t) => ({
									id: t.id,
									name: t.name,
									on: t.id === form.templateId,
								})),
							]}
							onPick={pickTemplate}
						/>
					)}
					<PickPill
						label="Project"
						search="Move to project…"
						pill={
							<>
								<View
									className="size-2 rounded-sm"
									style={{ backgroundColor: projectColor(p?.color) }}
								/>
								<PillText>{p?.title ?? "Project"}</PillText>
							</>
						}
						items={writable.map((x) => ({
							id: x.id,
							name: x.title,
							icon: (
								<View
									className="size-2 rounded-sm"
									style={{ backgroundColor: projectColor(x.color) }}
								/>
							),
							on: x.id === projectId,
						}))}
						onPick={(v) => set("projectId", v)}
					/>
					<PickPill
						label="Status"
						pill={
							<>
								<StatusIcon status={form.status} />
								<PillText>{taskStatus(form.status).name}</PillText>
							</>
						}
						items={TASK_STATUSES.map((s, i) => ({
							id: s.id,
							name: s.name,
							icon: <StatusIcon status={s.id} />,
							on: form.status === s.id,
							kbd: String(i + 1),
						}))}
						onPick={(v) => set("status", v)}
					/>
					<PickPill
						label="Assignees"
						search="Assign to…"
						multi
						pill={
							<>
								{people.length ? (
									<View className="flex-row">
										{people.slice(0, 3).map((m, i) => (
											<View
												key={m.id}
												style={i ? { marginLeft: -5 } : undefined}
											>
												<Av name={m.name} image={m.image} />
											</View>
										))}
									</View>
								) : (
									<Av name="" empty />
								)}
								<PillText empty={!people.length}>
									{people.length ? assigneeLabel(people) : "Assignee"}
								</PillText>
							</>
						}
						items={[
							{
								id: "",
								name: "Unassigned",
								icon: <Av name="" empty />,
								on: !form.assigneeIds.length,
							},
							...members.map((m) => ({
								id: m.id,
								name: m.isMe ? `${m.name} (you)` : m.name,
								icon: <Av name={m.name} image={m.image} />,
								on: form.assigneeIds.includes(m.id),
							})),
						]}
						onPick={(v) =>
							set(
								"assigneeIds",
								!v
									? []
									: form.assigneeIds.includes(v)
										? form.assigneeIds.filter((x) => x !== v)
										: [...form.assigneeIds, v],
							)
						}
					/>
					<PickPill
						label="Priority"
						pill={
							<>
								<PrIcon p={form.priority} />
								<PillText>{priority(form.priority).name}</PillText>
							</>
						}
						items={PRIORITIES.map((x) => ({
							id: x.id,
							name: x.name,
							icon: <PrIcon p={x.id} />,
							on: form.priority === x.id,
						}))}
						onPick={(v) => set("priority", v)}
					/>
					<PickPill
						label="Due date"
						width={276}
						pill={
							<>
								<PillIcon name="solar:calendar-linear" />
								<PillText empty={!form.dueDate}>
									{form.dueDate ? `Due ${fmtDay(form.dueDate)}` : "Due date"}
								</PillText>
							</>
						}
						content={(close) => (
							<DateContent
								value={form.dueDate}
								onPick={(d) => set("dueDate", d)}
								close={close}
							/>
						)}
					/>
					<PickPill
						label="Start date"
						width={276}
						pill={
							<>
								<PillIcon name="solar:calendar-add-linear" />
								<PillText empty={!form.startDate}>
									{form.startDate
										? `Starts ${fmtDay(form.startDate)}`
										: "Start date"}
								</PillText>
							</>
						}
						content={(close) => (
							<DateContent
								value={form.startDate}
								onPick={(d) => set("startDate", d)}
								close={close}
							/>
						)}
					/>
					<PickPill
						label="Labels"
						search="Filter labels…"
						multi
						pill={
							form.labels.length ? (
								form.labels.map((id) => (
									<View key={id} className="flex-row items-center gap-1">
										<View
											className="size-1.5 rounded-full"
											style={{
												backgroundColor: labelColor(
													q,
													labels.find((l) => l.id === id)?.c,
												),
											}}
										/>
										<PillText>{labels.find((l) => l.id === id)?.name}</PillText>
									</View>
								))
							) : (
								<>
									<PillIcon name="solar:tag-linear" />
									<PillText empty>Labels</PillText>
								</>
							)
						}
						{...labelPick}
					/>
					<PickPill
						label="Repeat"
						width={200}
						pill={
							<>
								<PillIcon name="solar:repeat-linear" />
								<PillText empty={!form.recur}>
									{form.recur ?? "Repeat"}
								</PillText>
							</>
						}
						items={[
							{ id: "", name: "Does not repeat", on: !form.recur },
							...RECURS.map((r) => ({
								id: r,
								name: r,
								on: form.recur === r,
							})),
						]}
						onPick={(id) => set("recur", id || null)}
					/>
				</View>

				<View className="gap-1.5">
					<Text className="font-medium text-sm text-foreground">Subtasks</Text>
					{template?.subtasks.map((s, i) => (
						<View
							// oxlint-disable-next-line react/no-array-index-key -- the template's rows in order
							key={`t${i}-${s}`}
							className="flex-row items-center gap-2 px-1"
						>
							<Icon name="solar:record-circle-linear" size={13} color={muted} />
							<Text className="flex-1 font-normal text-sm text-foreground">
								{s}
							</Text>
							<Text className="font-normal text-xs" style={{ color: q.text3 }}>
								from the template
							</Text>
						</View>
					))}
					{form.subtasks.map((s, i) => (
						<View
							// oxlint-disable-next-line react/no-array-index-key -- draft rows in order
							key={`${i}-${s}`}
							className="flex-row items-center gap-2 px-1"
						>
							<Icon name="solar:record-circle-linear" size={13} color={muted} />
							<Text className="flex-1 font-normal text-sm text-foreground">
								{s}
							</Text>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Remove"
								onPress={() =>
									set(
										"subtasks",
										form.subtasks.filter((_, j) => j !== i),
									)
								}
								hitSlop={8}
							>
								<Icon
									name="solar:close-circle-linear"
									size={14}
									color={muted}
								/>
							</Pressable>
						</View>
					))}
					<View className={`${field} h-10 flex-row items-center gap-2`}>
						<Icon name="hugeicons:plus-sign" size={14} color={muted} />
						<TextInput
							accessibilityLabel="Add a subtask"
							style={noOutline}
							placeholder="Add a subtask and press Enter"
							placeholderTextColor={q.text3}
							value={sub}
							onChangeText={setSub}
							blurOnSubmit={false}
							returnKeyType="done"
							onSubmitEditing={() => {
								if (sub.trim()) {
									set("subtasks", [...form.subtasks, sub.trim()]);
									setSub("");
								}
							}}
							className="flex-1 font-normal text-sm text-foreground"
						/>
					</View>
				</View>

				<View className="gap-1.5">
					<Text className="font-medium text-sm text-foreground">
						Attachments
					</Text>
					{form.files.map((f, i) => {
						const k = FILE_TYPES[fileKind(f.name)];
						return (
							<View
								// oxlint-disable-next-line react/no-array-index-key -- draft files in order
								key={`${i}-${f.uri}`}
								className="flex-row items-center gap-2 rounded-lg border border-border px-2.5 py-1.5"
							>
								<View
									className="size-[22px] items-center justify-center rounded-md"
									style={{ backgroundColor: `${k.c}22` }}
								>
									<Icon name={iconOf(k.icon)} size={12} color={k.c} />
								</View>
								<Text
									numberOfLines={1}
									className="flex-1 font-normal text-sm text-foreground"
								>
									{f.name}
								</Text>
								<Text className="font-normal text-xs text-muted">
									{fmtSize(f.size ?? 0)}
								</Text>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Remove"
									onPress={() =>
										set(
											"files",
											form.files.filter((_, j) => j !== i),
										)
									}
									hitSlop={8}
								>
									<Icon
										name="solar:close-circle-linear"
										size={14}
										color={muted}
									/>
								</Pressable>
							</View>
						);
					})}
					<Pressable
						accessibilityRole="button"
						onPress={attach}
						className="flex-row items-center justify-center gap-2 rounded-lg p-2.5"
						style={{
							borderWidth: 1,
							borderStyle: "dashed",
							borderColor: q.borderStrong,
						}}
					>
						<Icon name="solar:paperclip-linear" size={14} color={muted} />
						<Text className="font-normal text-sm text-muted">Attach files</Text>
					</Pressable>
				</View>
			</ScrollView>
		</Sheet>
	);
}
