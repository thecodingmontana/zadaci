import { useApolloClient, useMutation, useQuery } from "@apollo/client/react";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AutomationsModal } from "#/components/projects/automations-modal";
import { GitHubModal } from "#/components/projects/github-modal";
import { InvlooModal } from "#/components/projects/invloo-modal";
import { ProjectModalLoader } from "#/components/projects/project-modal";
import { ShareModal } from "#/components/projects/share-modal";
import { ConfirmModal } from "#/components/q/confirm";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
} from "#/components/q/menu";
import { PROJECT_REFETCH } from "#/components/tasks/context";
import {
	ARCHIVE_PROJECT,
	DELETE_PROJECT,
	DUPLICATE_PROJECT,
	INTAKE_FORM,
	MOVE_PROJECT,
	SET_INTAKE_FORM,
	SET_PROJECT_TEMPLATE,
	type ShellProject,
	TASK_EMAIL,
	TASKS,
	TOGGLE_FAVORITE,
} from "@zadaci/shared/graphql/operations";
import { INVLOO_ACCOUNT } from "@zadaci/shared/graphql/invloo-operations";
import { openChatDock } from "#/lib/chat-dock";
import { download, fileName, tasksCsv } from "@zadaci/shared/lib/export";
import { hasRight, type Permission } from "@zadaci/shared/lib/permissions";
import { useLabels } from "#/lib/labels";
import { copy, toast } from "#/lib/toast";

// The project "…" menu, ported from the reference app's project context menu.

export function ProjectMenu({
	slug,
	project,
	index,
	count,
	allowed,
	className = "ibtn ibtn-xs",
	openGitHub = false,
}: {
	slug: string;
	project: ShellProject;
	index: number;
	count: number;
	allowed: (permission: Permission) => boolean;
	/** back from connecting GitHub: open its window again to pick the repo */
	openGitHub?: boolean;
	/** trigger look: the sidebar's small button by default */
	className?: string;
}) {
	// renaming and archiving follow the viewer's right on this project (Share)
	const canEdit = hasRight(project.myAccess, "edit");
	const canReorder = allowed("editProjects");
	const [sharing, setSharing] = useState(false);
	// linking a repo: only people with full access to the project
	const [github, setGithub] = useState(openGitHub);
	const [invoicing, setInvoicing] = useState(false);
	// Connect Invloo is on for this server (off until INVLOO_URL is set)
	const invloo = useQuery(INVLOO_ACCOUNT).data?.invlooReady;
	// automations change what happens to everyone's tasks: full access, as the API asks
	const [automating, setAutomating] = useState(false);
	const navigate = useNavigate();
	const [editing, setEditing] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const refetch = { refetchQueries: PROJECT_REFETCH };
	// starring only flips the cached flag (sidebar, cards and Favorites share it)
	const [toggleFavorite] = useMutation(TOGGLE_FAVORITE, {
		update: (cache, { data }) =>
			cache.modify({
				id: cache.identify({ __typename: "Project", id: project.id }),
				fields: { isFavorite: () => !!data?.toggleFavorite },
			}),
	});
	const [duplicate] = useMutation(DUPLICATE_PROJECT, refetch);
	const [setTemplate] = useMutation(SET_PROJECT_TEMPLATE, refetch);
	const [move] = useMutation(MOVE_PROJECT, refetch);
	const [archive] = useMutation(ARCHIVE_PROJECT, refetch);
	const [remove] = useMutation(DELETE_PROJECT, refetch);
	const vars = { slug, projectId: project.id };
	const client = useApolloClient();
	const labels = useLabels();
	const exportCsv = async () => {
		const { data } = await client.query({
			query: TASKS,
			variables: vars,
			fetchPolicy: "network-only",
		});
		const ws = data?.workspace;
		if (!ws) throw new Error("Project not found");
		const { csv, count } = tasksCsv(ws.tasks, ws.members, labels);
		download(fileName(project.title, "csv"), csv, "text/csv;charset=utf-8");
		return count;
	};

	// every action shows it's running, then what happened (or why it failed)
	const run =
		<T,>(
			fn: () => Promise<T>,
			msg: {
				loading: string;
				success: string | ((v: T) => string);
				error: string;
			},
		) =>
		() => {
			toast.promise(fn(), msg).catch(() => {});
		};

	return (
		<>
			<Menu>
				<MenuTrigger
					className={className}
					aria-label={`Options for ${project.title}`}
				>
					<span
						className="icon-[solar--menu-dots-bold] size-3.5"
						aria-hidden="true"
					/>
				</MenuTrigger>
				<MenuContent width={230} align="start">
					<MenuItem
						icon="icon-[solar--arrow-right-up-linear]"
						onSelect={() =>
							navigate({
								to: "/w/$slug/p/$projectId",
								params: { slug, projectId: project.id },
							})
						}
					>
						Open
					</MenuItem>
					<MenuItem
						icon="icon-[solar--star-linear]"
						onSelect={run(() => toggleFavorite({ variables: vars }), {
							loading: project.isFavorite
								? "Removing from favorites…"
								: "Adding to favorites…",
							success: ({ data }) =>
								data?.toggleFavorite
									? "Added to favorites"
									: "Removed from favorites",
							error: "Couldn't update favorites",
						})}
					>
						{project.isFavorite ? "Remove from favorites" : "Add to favorites"}
					</MenuItem>
					{canEdit && (
						<MenuItem
							icon="icon-[solar--pen-linear]"
							onSelect={() => {
								setEditing(true);
							}}
						>
							Rename & edit
						</MenuItem>
					)}
					<MenuItem
						icon="icon-[solar--chat-round-dots-linear]"
						onSelect={() =>
							openChatDock({
								kind: "project",
								id: project.id,
								title: project.title,
							})
						}
					>
						Open chat
					</MenuItem>
					<MenuItem
						icon="icon-[solar--share-linear]"
						onSelect={() => setSharing(true)}
					>
						Share
					</MenuItem>
					{hasRight(project.myAccess, "full") && (
						<MenuItem
							icon="icon-[simple-icons--github]"
							onSelect={() => setGithub(true)}
							r={
								project.githubRepo && (
									<span className="faint trunc" style={{ maxWidth: 110 }}>
										{project.githubRepo.split("/")[1]}
									</span>
								)
							}
						>
							{project.githubRepo ? "GitHub" : "Connect with GitHub"}
						</MenuItem>
					)}
					{canEdit && invloo && (
						<MenuItem
							icon="icon-[solar--bill-list-linear]"
							onSelect={() => setInvoicing(true)}
						>
							Create invoice in Invloo
						</MenuItem>
					)}
					{hasRight(project.myAccess, "full") && (
						<MenuItem
							icon="icon-[solar--bolt-linear]"
							onSelect={() => setAutomating(true)}
						>
							Automations
						</MenuItem>
					)}
					<MenuItem
						icon="icon-[solar--link-linear]"
						onSelect={() =>
							copy(`${location.origin}/w/${slug}/p/${project.id}`)
						}
					>
						Copy link
					</MenuItem>
					{canEdit && (
						<MenuItem
							icon="icon-[solar--letter-linear]"
							onSelect={async () => {
								const { data } = await client
									.query({ query: TASK_EMAIL, variables: vars })
									.catch(() => ({ data: undefined }));
								const address = data?.workspace?.project?.taskEmail;
								if (address) copy(address, "address");
								else toast.error("Email to task isn't set up yet");
							}}
						>
							Copy address for emailing tasks
						</MenuItem>
					)}
					{canEdit && <IntakeItems slug={slug} projectId={project.id} />}
					<MenuItem
						icon="icon-[solar--file-download-linear]"
						onSelect={run(exportCsv, {
							loading: "Preparing the CSV…",
							success: (n) => `Exported ${n} ${n === 1 ? "task" : "tasks"}`,
							error: "Couldn't export the tasks",
						})}
					>
						Export tasks (CSV)
					</MenuItem>
					{/* a copy is led by whoever makes it: full access here, as sharing needs */}
					{allowed("createProjects") && hasRight(project.myAccess, "full") && (
						<MenuItem
							icon="icon-[solar--copy-linear]"
							onSelect={run(() => duplicate({ variables: vars }), {
								loading: `Duplicating ${project.title}…`,
								success: ({ data }) =>
									`Duplicated as “${data?.duplicateProject.title}”`,
								error: "Couldn't duplicate the project",
							})}
						>
							Duplicate
						</MenuItem>
					)}
					{hasRight(project.myAccess, "full") && (
						<MenuItem
							icon="icon-[solar--documents-linear]"
							onSelect={run(
								() =>
									setTemplate({
										variables: { ...vars, template: !project.isTemplate },
									}),
								{
									loading: "Saving…",
									success: project.isTemplate
										? "No longer offered as a template"
										: "Offered in New project as a template",
									error: "Couldn't change that",
								},
							)}
						>
							{project.isTemplate
								? "Stop using as template"
								: "Use as template"}
						</MenuItem>
					)}
					{canReorder && count > 1 && <MenuSeparator />}
					{canReorder && index > 0 && (
						<MenuItem
							icon="icon-[solar--arrow-up-linear]"
							onSelect={run(
								() => move({ variables: { ...vars, direction: "up" } }),
								{
									loading: "Moving up…",
									success: `Moved ${project.title} up`,
									error: "Couldn't move the project",
								},
							)}
						>
							Move up in sidebar
						</MenuItem>
					)}
					{canReorder && index < count - 1 && (
						<MenuItem
							icon="icon-[solar--arrow-down-linear]"
							onSelect={run(
								() => move({ variables: { ...vars, direction: "down" } }),
								{
									loading: "Moving down…",
									success: `Moved ${project.title} down`,
									error: "Couldn't move the project",
								},
							)}
						>
							Move down in sidebar
						</MenuItem>
					)}
					{canEdit && <MenuSeparator />}
					{canEdit && (
						<MenuItem
							icon="icon-[solar--archive-linear]"
							onSelect={run(
								() => archive({ variables: { ...vars, archived: true } }),
								{
									loading: `Archiving ${project.title}…`,
									success: `${project.title} archived`,
									error: "Couldn't archive the project",
								},
							)}
						>
							{project.status === "complete" ? "Archive" : "Archive project"}
						</MenuItem>
					)}
					{allowed("deleteProjects") && (
						<MenuItem
							icon="icon-[solar--trash-bin-minimalistic-linear]"
							danger
							onSelect={() => setDeleting(true)}
						>
							Delete project
						</MenuItem>
					)}
				</MenuContent>
			</Menu>
			<ProjectModalLoader
				open={editing}
				onOpenChange={setEditing}
				slug={slug}
				projectId={project.id}
			/>
			{automating && (
				<AutomationsModal
					open={automating}
					onOpenChange={setAutomating}
					slug={slug}
					projectId={project.id}
				/>
			)}
			{invoicing && (
				<InvlooModal
					open={invoicing}
					onOpenChange={setInvoicing}
					slug={slug}
					projectId={project.id}
				/>
			)}
			{github && (
				<GitHubModal
					open={github}
					onOpenChange={setGithub}
					slug={slug}
					projectId={project.id}
				/>
			)}
			<ShareModal
				open={sharing}
				onOpenChange={setSharing}
				slug={slug}
				projectId={project.id}
			/>
			<ConfirmModal
				open={deleting}
				onOpenChange={setDeleting}
				title={`Delete ${project.title}?`}
				body="The project and all of its tasks will be deleted for everyone in the workspace."
				ok="Delete project"
				danger
				onConfirm={async () => {
					await toast.promise(remove({ variables: vars }), {
						loading: `Deleting ${project.title}…`,
						success: `${project.title} was deleted`,
						error: "Couldn't delete the project",
					});
					navigate({ to: "/w/$slug", params: { slug } });
				}}
			/>
		</>
	);
}

/** The intake form's menu items (mounted only while the menu is open): copy its link, turning it on
 * first if it's off (answers become tasks made as you), and turn it off, which retires the link. */
function IntakeItems({ slug, projectId }: { slug: string; projectId: string }) {
	const vars = { slug, projectId };
	const { data } = useQuery(INTAKE_FORM, {
		variables: vars,
		fetchPolicy: "cache-and-network",
	});
	const url = data?.workspace?.project?.intakeForm ?? null;
	const [setForm] = useMutation(SET_INTAKE_FORM, {
		refetchQueries: [{ query: INTAKE_FORM, variables: vars }],
	});
	return (
		<>
			<MenuItem
				icon="icon-[solar--clipboard-list-linear]"
				onSelect={async () => {
					const link =
						url ??
						(await setForm({ variables: { ...vars, on: true } })
							.then((r) => r.data?.setIntakeForm)
							.catch(() => null));
					if (link) copy(link, "form link");
					else toast.error("Couldn't turn the form on");
				}}
			>
				Copy intake form link
			</MenuItem>
			{url && (
				<MenuItem
					icon="icon-[solar--clipboard-remove-linear]"
					onSelect={() =>
						void setForm({ variables: { ...vars, on: false } })
							.then(() =>
								toast.success(
									"Intake form turned off; its link no longer works",
								),
							)
							.catch(() => toast.error("Couldn't turn the form off"))
					}
				>
					Turn off intake form
				</MenuItem>
			)}
		</>
	);
}
