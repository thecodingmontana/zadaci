import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	ARCHIVE_PROJECT,
	DELETE_PROJECT,
	DUPLICATE_PROJECT,
	INTAKE_FORM,
	SET_INTAKE_FORM,
	SHELL,
	TASK_EMAIL,
} from "@zadaci/shared/graphql/operations";
import {
	can,
	hasRight,
	type ProjectRight,
	type Role,
} from "@zadaci/shared/lib/permissions";
import { toast } from "@zadaci/shared/lib/toast";
import { openChatFor } from "@/chat/open-for";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { projectData } from "@/lib/db";
import { useQuery } from "@/lib/query";
import { useOwner } from "@/lib/use-data";
import { ConfirmModal } from "@/settings/confirm";
import { Sheet } from "@/workspace/sheet";
import { useQ } from "@/workspace/task-bits";

const copy = (text: string, what: string) =>
	void Clipboard.setStringAsync(text).then(
		() => toast.success(`Copied ${what}`),
		() => toast.error(`Couldn't copy the ${what}`),
	);

/**
 * The project "…" menu (website shell/project-menu.tsx), as a bottom sheet. Favorites is the star
 * beside it and the template switch is in Rename & edit; the sidebar's reordering has no place
 * here.
 */
export function ProjectMenu({
	slug,
	role,
	project,
	onEdit,
	onShare,
	onClose,
}: {
	slug: string;
	role: string;
	project: {
		id: string;
		title: string;
		myAccess: ProjectRight | null;
		status: string;
	};
	onEdit: () => void;
	onShare: () => void;
	onClose: () => void;
}) {
	const q = useQ();
	const owner = useOwner();
	const settings = useQuery(SHELL, { slug }).data?.workspace?.settings;
	const vars = { slug, projectId: project.id };
	const canEdit = hasRight(project.myAccess, "edit");
	const full = hasRight(project.myAccess, "full");
	const allowed = (p: "createProjects" | "deleteProjects") =>
		can(role as Role, p, settings);
	const intake = useQuery(INTAKE_FORM, canEdit ? vars : null);
	const form = intake.data?.workspace?.project?.intakeForm ?? null;
	const [deleting, setDeleting] = useState(false);
	const projectsChanged = () =>
		owner
			? projectData(owner, slug)
					.reload()
					.catch(() => {})
			: undefined;

	const run = (job: () => unknown) => () => {
		onClose();
		void job();
	};

	const taskEmail = () =>
		graphql(TASK_EMAIL, vars)
			.then((d) => {
				const address = d.workspace?.project?.taskEmail;
				if (address) copy(address, "address");
				else toast.error("Email to task isn't set up yet");
			})
			.catch((e: Error) =>
				toast.error("Couldn't get the address", { desc: e.message }),
			);

	const intakeLink = async () => {
		const link =
			form ??
			(await graphql(SET_INTAKE_FORM, { ...vars, on: true })
				.then((r) => r.setIntakeForm)
				.catch(() => null));
		if (link) copy(link, "form link");
		else toast.error("Couldn't turn the form on");
	};

	const intakeOff = () =>
		graphql(SET_INTAKE_FORM, { ...vars, on: false })
			.then(() =>
				toast.success("Intake form turned off; its link no longer works"),
			)
			.catch(() => toast.error("Couldn't turn the form off"));

	const duplicate = () =>
		toast
			.promise(
				graphql(DUPLICATE_PROJECT, vars).then((d) => {
					void projectsChanged();
					router.push({
						pathname: "/p/[id]",
						params: { id: d.duplicateProject.id },
					});
				}),
				{
					loading: `Duplicating ${project.title}…`,
					success: "Project duplicated",
					error: "Couldn't duplicate the project",
				},
			)
			.catch(() => {});

	const archive = () =>
		toast
			.promise(
				graphql(ARCHIVE_PROJECT, { ...vars, archived: true }).then(() => {
					void projectsChanged();
					if (router.canGoBack()) router.back();
				}),
				{
					loading: `Archiving ${project.title}…`,
					success: `${project.title} archived`,
					error: "Couldn't archive the project",
				},
			)
			.catch(() => {});

	const remove = () =>
		toast
			.promise(
				graphql(DELETE_PROJECT, vars).then(() => {
					void projectsChanged();
					if (router.canGoBack()) router.back();
				}),
				{
					loading: `Deleting ${project.title}…`,
					success: `${project.title} was deleted`,
					error: "Couldn't delete the project",
				},
			)
			.then(() => {})
			.catch(() => {});

	const items: {
		icon: IconName;
		label: string;
		onPress: () => void;
		danger?: boolean;
		gap?: boolean;
		show?: boolean;
	}[] = [
		{
			icon: "solar:pen-linear",
			label: "Rename & edit",
			onPress: run(onEdit),
			show: canEdit,
		},
		{
			icon: "solar:chat-round-dots-linear",
			label: "Open chat",
			onPress: run(() =>
				openChatFor({ kind: "project", id: project.id, title: project.title }),
			),
		},
		{ icon: "solar:share-linear", label: "Share", onPress: run(onShare) },
		{
			icon: "solar:link-linear",
			label: "Copy link",
			onPress: run(() => copy(`${SITE_URL}/w/${slug}/p/${project.id}`, "link")),
		},
		{
			icon: "solar:letter-linear",
			label: "Copy address for emailing tasks",
			onPress: run(taskEmail),
			show: canEdit,
		},
		{
			icon: "solar:clipboard-list-linear",
			label: "Copy intake form link",
			onPress: run(intakeLink),
			show: canEdit,
		},
		{
			icon: "solar:clipboard-remove-linear",
			label: "Turn off intake form",
			onPress: run(intakeOff),
			show: canEdit && !!form,
		},
		{
			icon: "solar:copy-linear",
			label: "Duplicate",
			onPress: run(duplicate),
			show: allowed("createProjects") && full,
		},
		{
			icon: "solar:archive-linear",
			label: project.status === "complete" ? "Archive" : "Archive project",
			onPress: run(archive),
			show: canEdit,
			gap: true,
		},
		{
			icon: "solar:trash-bin-minimalistic-linear",
			label: "Delete project",
			danger: true,
			onPress: () => setDeleting(true),
			show: allowed("deleteProjects"),
		},
	];

	return (
		<>
			<Modal
				transparent
				visible={!deleting}
				animationType="none"
				onRequestClose={onClose}
			>
				<GestureHandlerRootView style={{ flex: 1 }}>
					<Sheet title={project.title} onClose={onClose}>
						<View className="px-4 pb-2">
							{items
								.filter((it) => it.show !== false)
								.map((it) => (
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
				</GestureHandlerRootView>
			</Modal>
			<ConfirmModal
				open={deleting}
				onOpenChange={(open) => {
					setDeleting(open);
					if (!open) onClose();
				}}
				title={`Delete ${project.title}?`}
				body="The project and all of its tasks will be deleted for everyone in the workspace."
				ok="Delete project"
				danger
				onConfirm={remove}
			/>
		</>
	);
}
