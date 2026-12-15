import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	ARCHIVE_TASK,
	DELETE_TASKS,
	DUPLICATE_TASK,
	SAVE_TASK_TEMPLATE,
	RESTORE_TASKS,
	type ProjectSummary,
	type SettingsMember,
	type TaskItem,
	type TaskPatch,
	TOGGLE_TASK_FAVORITE,
} from "@zadaci/shared/graphql/operations";
import { hasRight } from "@zadaci/shared/lib/permissions";
import { PRIORITIES, TASK_STATUSES } from "@zadaci/shared/lib/tasks";
import { slugify } from "@zadaci/shared/lib/onboarding";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { dropTaskOffline, staleTasks } from "@/lib/db";
import { OFFLINE_NOTE, queueIfOffline } from "@/lib/outbox";
import { useOwner } from "@/lib/use-data";
import { ConfirmModal } from "@/settings/confirm";
import { Sheet } from "@/workspace/sheet";
import { openChatFor } from "@/chat/open-for";
import { projectColor } from "@/workspace/parts";
import { Av, PrIcon, StatusIcon, useQ } from "@/workspace/task-bits";
import { useTaskView } from "./context";

/** The task's link on the website, as the website's "Copy link". */
export const taskLink = (slug: string, t: { id: string; projectId: string }) =>
	`${SITE_URL}/w/${slug}/p/${t.projectId}?task=${t.id}`;

const copy = (text: string, what: string) =>
	void Clipboard.setStringAsync(text).then(
		() => toast.success(`Copied ${what}`),
		() => toast.error(`Couldn't copy the ${what}`),
	);

/**
 * The task "…" menu (website task-menu.tsx), as a bottom sheet: on the task page, and on every
 * row and card of the task views. Status, assignees, priority and project open a list of their
 * own, as the website's submenus.
 */
export function TaskMenu({
	slug,
	t,
	editable,
	members,
	projects,
	save,
	change,
	onClose,
	onGone = () => router.canGoBack() && router.back(),
	onRename,
	inModal,
}: {
	slug: string;
	t: TaskItem;
	editable: boolean;
	members: SettingsMember[];
	projects: ProjectSummary[];
	save: (task: TaskItem, patch: TaskPatch) => Promise<void>;
	/** sends a change; `edit` shows it at once where the caller can */
	change: (
		send: () => Promise<unknown>,
		edit?: (t: TaskItem) => void,
	) => Promise<void>;
	onClose: () => void;
	/** archived or deleted: the task page goes back, a list just loses the row */
	onGone?: () => void;
	/** a row's title can be renamed where it is */
	onRename?: () => void;
	/** opened from a row: over the whole screen, not just the view it's in */
	inModal?: boolean;
}) {
	const [pick, setPick] = useState<
		"status" | "assign" | "priority" | "project" | null
	>(null);
	const q = useQ();
	const [deleting, setDeleting] = useState(false);
	const done = t.status === "completed";
	const owner = useOwner();
	// an Undo that fails says so, and one that works puts the task back in its lists at once
	const undo = (send: () => Promise<unknown>, what: string) =>
		void send()
			.then(() => (owner ? staleTasks(owner, slug, [t.projectId]) : undefined))
			.then(() => toast.success(`Restored “${t.name}”`))
			.catch((error: Error) =>
				toast.error(`Couldn't ${what} the task`, { desc: error.message }),
			);
	const run = (job: () => void) => () => {
		onClose();
		job();
	};

	const favorite = () =>
		void change(
			() => graphql(TOGGLE_TASK_FAVORITE, { slug, id: t.id }),
			(d) => {
				d.isFavorite = !d.isFavorite;
			},
		).catch(async (error: Error) => {
			if (!(await queueIfOffline(owner, error)))
				toast.error("Couldn't update favorites", { desc: error.message });
		});

	// New task can start from it in any project; it takes the task's name
	const saveTemplate = () =>
		void toast
			.promise(
				graphql(SAVE_TASK_TEMPLATE, { slug, taskId: t.id, name: t.name }),
				{
					loading: "Saving as a template…",
					success: `Saved “${t.name}” as a template for New task`,
					error: "Couldn't save the template",
				},
			)
			.catch(() => {});

	const duplicate = () => {
		const id = toast.pending(`Duplicating “${t.name}”…`);
		graphql(DUPLICATE_TASK, { slug, id: t.id })
			.then(({ duplicateTask }) =>
				toast.update(id, {
					title: "Task duplicated",
					type: "success",
					action: {
						label: "Open",
						onClick: () =>
							router.push({
								pathname: "/task/[id]",
								params: { id: duplicateTask.id },
							}),
					},
				}),
			)
			.catch((error: Error) =>
				toast.update(id, {
					title: "Couldn't duplicate the task",
					desc: error.message,
					type: "error",
				}),
			);
	};

	const archive = () => {
		const id = toast.pending(`Archiving “${t.name}”…`);
		graphql(ARCHIVE_TASK, { slug, id: t.id, archived: true })
			.then(() => {
				toast.update(id, {
					title: `Archived “${t.name}”`,
					type: "success",
					action: {
						label: "Undo",
						onClick: () =>
							undo(
								() =>
									graphql(ARCHIVE_TASK, { slug, id: t.id, archived: false }),
								"unarchive",
							),
					},
				});
				// an archived task leaves every list: back to where it was opened from
				onGone();
			})
			.catch(async (error: Error) => {
				if (await queueIfOffline(owner, error)) {
					if (owner) dropTaskOffline(owner, slug, t.id);
					toast.update(id, {
						title: `Archived “${t.name}”`,
						desc: OFFLINE_NOTE,
						type: "success",
					});
					return onGone();
				}
				toast.update(id, {
					title: "Couldn't archive the task",
					desc: error.message,
					type: "error",
				});
			});
	};

	const remove = async () => {
		const id = toast.pending(`Deleting “${t.name}”…`);
		try {
			await graphql(DELETE_TASKS, { slug, ids: [t.id] });
			toast.update(id, {
				title: "Task deleted",
				type: "success",
				action: {
					label: "Undo",
					onClick: () =>
						undo(
							() => graphql(RESTORE_TASKS, { slug, ids: [t.id] }),
							"restore",
						),
				},
			});
			onGone();
		} catch (error) {
			if (await queueIfOffline(owner, error)) {
				if (owner) dropTaskOffline(owner, slug, t.id);
				toast.update(id, {
					title: "Task deleted",
					desc: OFFLINE_NOTE,
					type: "success",
				});
				return onGone();
			}
			toast.update(id, {
				title: "Couldn't delete the task",
				desc: (error as Error).message,
				type: "error",
			});
		}
	};

	const set = (patch: TaskPatch) => run(() => void save(t, patch));
	const options = (which: NonNullable<typeof pick>): Option[] =>
		which === "status"
			? TASK_STATUSES.map((x) => ({
					key: x.id,
					label: x.name,
					lead: <StatusIcon status={x.id} />,
					on: t.status === x.id,
					onPress: set({ status: x.id }),
				}))
			: which === "priority"
				? PRIORITIES.map((x) => ({
						key: x.id,
						label: x.name,
						lead: <PrIcon p={x.id} />,
						on: t.priority === x.id,
						onPress: set({ priority: x.id }),
					}))
				: which === "assign"
					? [
							{
								key: "none",
								label: "Unassigned",
								lead: <Av name="" empty />,
								on: !t.assigneeIds.length,
								onPress: set({ assigneeIds: [] }),
							},
							...members.map((m) => ({
								key: m.id,
								label: m.isMe ? `${m.name} (you)` : m.name,
								lead: <Av name={m.name} image={m.image} />,
								on: t.assigneeIds.includes(m.id),
								// more than one person can have a task: each tap adds or takes off
								onPress: set({
									assigneeIds: t.assigneeIds.includes(m.id)
										? t.assigneeIds.filter((id) => id !== m.id)
										: [...t.assigneeIds, m.id],
								}),
							})),
						]
					: projects
							.filter(
								(p) => p.status !== "complete" && hasRight(p.myAccess, "edit"),
							)
							.map((p) => ({
								key: p.id,
								label: p.title,
								lead: (
									<View
										className="size-2.5 rounded-full"
										style={{ backgroundColor: projectColor(p.color) }}
									/>
								),
								on: t.projectId === p.id,
								onPress:
									p.id === t.projectId ? onClose : set({ projectId: p.id }),
							}));

	const items: {
		icon: IconName;
		label: string;
		onPress: () => void;
		danger?: boolean;
		gap?: boolean;
	}[] = [
		...(editable
			? [
					{
						icon: (done
							? "solar:restart-linear"
							: "solar:check-circle-linear") as IconName,
						label: done ? "Reopen" : "Mark complete",
						onPress: run(
							() => void save(t, { status: done ? "todo" : "completed" }),
						),
					},
				]
			: []),
		...(editable
			? [
					...(onRename
						? [
								{
									icon: "solar:pen-linear" as IconName,
									label: "Rename",
									onPress: run(onRename),
								},
							]
						: []),
					{
						icon: "solar:record-circle-linear" as IconName,
						label: "Status…",
						onPress: () => setPick("status"),
						gap: true,
					},
					{
						icon: "solar:user-linear" as IconName,
						label: "Assign to…",
						onPress: () => setPick("assign"),
					},
					{
						icon: "solar:chart-2-linear" as IconName,
						label: "Priority…",
						onPress: () => setPick("priority"),
					},
					...(t.parentId
						? []
						: [
								{
									icon: "solar:folder-path-connect-linear" as IconName,
									label: "Move to project…",
									onPress: () => setPick("project"),
								},
							]),
				]
			: []),
		{
			icon: "solar:star-linear",
			label: t.isFavorite ? "Remove from favorites" : "Add to favorites",
			onPress: run(favorite),
			gap: editable,
		},
		{
			icon: "solar:chat-round-dots-linear",
			label: "Open chat",
			onPress: run(() =>
				openChatFor({ kind: "task", id: t.id, title: t.name }),
			),
		},
		{
			icon: "solar:link-linear",
			label: "Copy link",
			onPress: run(() => copy(taskLink(slug, t), "link")),
		},
		{
			icon: "solar:code-file-linear",
			label: "Copy branch name",
			// a branch named like this links its pull request to the task
			onPress: run(() =>
				copy(
					`${t.key.toLowerCase()}-${slugify(t.name).slice(0, 40)}`.replace(
						/-+$/,
						"",
					),
					"branch name",
				),
			),
		},
		...(editable
			? [
					{
						icon: "solar:copy-linear" as IconName,
						label: "Duplicate",
						onPress: run(duplicate),
					},
					...(t.parentId
						? []
						: [
								{
									icon: "solar:documents-linear" as IconName,
									label: "Save as template",
									onPress: run(saveTemplate),
								},
							]),
					{
						icon: "solar:archive-linear" as IconName,
						label: "Archive",
						onPress: run(archive),
					},
					{
						icon: "solar:trash-bin-minimalistic-linear" as IconName,
						label: "Delete",
						danger: true,
						gap: true,
						onPress: () => setDeleting(true),
					},
				]
			: []),
	];

	const sheet = (
		<Sheet title={t.key || "Task"} onClose={onClose}>
			{pick ? (
				<Picker
					title={PICK_TITLE[pick]}
					options={options(pick)}
					onBack={() => setPick(null)}
				/>
			) : (
				<View className="px-4 pb-2">
					{items.map((it) => (
						<Pressable
							key={it.label}
							accessibilityRole="button"
							onPress={it.onPress}
							className={`min-h-12 flex-row items-center gap-3 ${it.gap ? "mt-1 border-t border-border" : ""}`}
						>
							<Icon
								name={it.icon}
								size={18}
								color={it.danger ? q.red : q.text2}
							/>
							<Text
								className="font-normal text-base text-foreground"
								style={it.danger ? { color: q.red } : undefined}
							>
								{it.label}
							</Text>
						</Pressable>
					))}
				</View>
			)}
		</Sheet>
	);

	return (
		<>
			{!deleting &&
				(inModal ? (
					<Modal transparent animationType="none" onRequestClose={onClose}>
						<GestureHandlerRootView style={{ flex: 1 }}>
							{sheet}
						</GestureHandlerRootView>
					</Modal>
				) : (
					sheet
				))}
			<ConfirmModal
				open={deleting}
				onOpenChange={(open) => {
					setDeleting(open);
					if (!open) onClose();
				}}
				title={`Delete “${t.name}”?`}
				body={`${t.subtaskCount ? `Its ${t.subtaskCount} subtask${t.subtaskCount > 1 ? "s" : ""} will be deleted too. ` : ""}You can undo this right after.`}
				ok="Delete task"
				danger
				onConfirm={remove}
			/>
		</>
	);
}

const PICK_TITLE = {
	status: "Status",
	assign: "Assign to",
	priority: "Priority",
	project: "Move to project",
};

type Option = {
	key: string;
	label: string;
	lead: React.ReactNode;
	on: boolean;
	onPress: () => void;
};

/** One of the menu's lists (the website's submenus): a tick on the current one. */
function Picker({
	title,
	options,
	onBack,
}: {
	title: string;
	options: Option[];
	onBack: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	return (
		<View className="px-4 pb-2">
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Back to the menu"
				onPress={onBack}
				className="min-h-11 flex-row items-center gap-2 border-b border-border"
			>
				<Icon name="chevronLeft" size={16} color={q.text2} />
				<Text className="font-medium text-sm text-foreground">{title}</Text>
			</Pressable>
			<ScrollView style={{ maxHeight: 360 }}>
				{options.map((o) => (
					<Pressable
						key={o.key}
						accessibilityRole="menuitem"
						accessibilityState={{ checked: o.on }}
						onPress={o.onPress}
						className="min-h-12 flex-row items-center gap-3"
					>
						<View className="w-5 items-center">{o.lead}</View>
						<Text
							numberOfLines={1}
							className="flex-1 font-normal text-base text-foreground"
						>
							{o.label}
						</Text>
						{o.on && <Icon name="tick" size={16} color={accent} />}
					</Pressable>
				))}
			</ScrollView>
		</View>
	);
}

/** A row's or card's menu in the task views (their … or a long press). */
export function RowTaskMenu({
	t,
	onClose,
	onRename,
}: {
	t: TaskItem;
	onClose: () => void;
	onRename?: () => void;
}) {
	const v = useTaskView();
	return (
		<TaskMenu
			slug={v.slug}
			t={t}
			editable={v.canEdit(t.projectId)}
			members={v.members}
			projects={v.projects}
			save={v.update}
			change={(send) => send().then(() => v.reload())}
			onGone={() => void v.reload()}
			onClose={onClose}
			onRename={onRename}
			inModal
		/>
	);
}
