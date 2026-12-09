import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
	ARCHIVE_TASK,
	DELETE_TASKS,
	DUPLICATE_TASK,
	RESTORE_TASKS,
	TOGGLE_TASK_FAVORITE,
} from "@zadaci/shared/graphql/operations";
import { slugify } from "@zadaci/shared/lib/onboarding";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { staleTasks } from "@/lib/db";
import { useOwner } from "@/lib/use-data";
import { ConfirmModal } from "@/settings/confirm";
import { Sheet } from "@/workspace/sheet";
import { useQ } from "@/workspace/task-bits";
import type { TaskCtx } from "./task-fields";

/** The task's link on the website, as the website's "Copy link". */
export const taskLink = (slug: string, t: { id: string; projectId: string }) =>
	`${SITE_URL}/w/${slug}/p/${t.projectId}?task=${t.id}`;

const copy = (text: string, what: string) =>
	void Clipboard.setStringAsync(text).then(
		() => toast.success(`Copied ${what}`),
		() => toast.error(`Couldn't copy the ${what}`),
	);

/**
 * The task "…" menu (website task-menu.tsx), as a bottom sheet. Status, assignees, priority and
 * project are the rows on the page itself, so the menu keeps the rest.
 */
export function TaskMenu({
	slug,
	t,
	editable,
	save,
	change,
	onClose,
	onChat,
}: TaskCtx & { onClose: () => void; onChat: () => void }) {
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
		).catch((error: Error) =>
			toast.error("Couldn't update favorites", { desc: error.message }),
		);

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
				if (router.canGoBack()) router.back();
			})
			.catch((error: Error) =>
				toast.update(id, {
					title: "Couldn't archive the task",
					desc: error.message,
					type: "error",
				}),
			);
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
			if (router.canGoBack()) router.back();
		} catch (error) {
			toast.update(id, {
				title: "Couldn't delete the task",
				desc: (error as Error).message,
				type: "error",
			});
		}
	};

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
		{
			icon: "solar:star-linear",
			label: t.isFavorite ? "Remove from favorites" : "Add to favorites",
			onPress: run(favorite),
			gap: editable,
		},
		{
			icon: "solar:chat-round-dots-linear",
			label: "Open chat",
			onPress: run(onChat),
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

	return (
		<>
			{!deleting && (
				<Sheet title={t.key || "Task"} onClose={onClose}>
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
				</Sheet>
			)}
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
