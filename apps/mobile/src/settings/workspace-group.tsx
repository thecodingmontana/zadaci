import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { type ReactNode, useState } from "react";
import {
	Modal,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	ARCHIVE_PROJECT,
	DELETE_PROJECT,
	INVITE_MEMBERS,
	REMOVE_MEMBER,
	RESEND_INVITE,
	REVOKE_INVITE,
	SETTINGS,
	type SettingsData,
	type SettingsMember,
	UPDATE_MEMBER_ROLE,
	UPDATE_WORKSPACE,
} from "@zadaci/shared/graphql/operations";
import { EMAIL_RE } from "@zadaci/shared/lib/onboarding";
import {
	can,
	canInvite,
	hasRight,
	LOCKED,
	PERMISSIONS,
	type Permission,
	PROJECT_ABILITIES,
	PROJECT_RIGHT_LABEL,
	PROJECT_RIGHTS,
	ROLES,
	type Role,
} from "@zadaci/shared/lib/permissions";
import { ROLE_LABEL } from "@zadaci/shared/lib/preferences";
import { toast } from "@zadaci/shared/lib/toast";
import { count } from "@zadaci/shared/lib/utils";
import { Icon, iconOf } from "@/icons";
import { graphql } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useEdit } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { projectColor } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import { Av, noOutline, PickPill, PillText, useQ } from "@/workspace/task-bits";
import { ConfirmModal } from "./confirm";
import type { SectionProps } from "./general";
import { SBlock, Select, SettingsHeader, SRow, SToggle } from "./ui";

// The website's Workspace settings group (components/settings/workspace-group.tsx): Members,
// Teams, Projects and Permissions.

type Workspace = SectionProps["workspace"];

const ROLE_CHOICES = ["moderator", "member", "guest"] as const;

const canManage = (m: SettingsMember, canAdmin: boolean) =>
	canAdmin && !m.isMe && m.role !== "owner";

/** A small bordered button, the website's .btn-sm. */
function SmallButton({
	label,
	onPress,
	icon,
	tone,
	busy,
}: {
	label: string;
	onPress: () => void;
	icon?: Parameters<typeof Icon>[0]["name"];
	tone?: "danger" | "accent";
	busy?: boolean;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const color =
		tone === "danger" ? q.red : tone === "accent" ? onAccent : q.text2;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			disabled={busy}
			className="h-8 flex-row items-center gap-1.5 rounded-lg border px-2.5"
			style={{
				borderColor: tone === "accent" ? accent : q.borderStrong,
				backgroundColor: tone === "accent" ? accent : undefined,
			}}
		>
			{busy ? (
				<Spinner size="sm" />
			) : (
				icon && <Icon name={icon} size={13} color={color} />
			)}
			<Text className="font-medium text-[12.5px]" style={{ color }}>
				{label}
			</Text>
		</Pressable>
	);
}

/** Changes a member's role with the website's toast. */
type Edit = ReturnType<typeof useEdit<SettingsData, { slug: string }>>;

/** A member's new role shows at once; put back if the server refuses. */
function changeRole(slug: string, m: SettingsMember, role: string, edit: Edit) {
	if (m.role === role) return;
	void edit(
		() => graphql(UPDATE_MEMBER_ROLE, { slug, memberId: m.id, role }),
		(d) => {
			const x = d.workspace?.members.find((y) => y.id === m.id);
			if (x) x.role = role;
		},
	)
		.then(() =>
			toast.success(
				`${m.name} is now ${role === "moderator" ? "an admin" : `a ${ROLE_LABEL[role]?.toLowerCase()}`}`,
			),
		)
		.catch((error: Error) =>
			toast.error("Couldn't change the role", { desc: error.message }),
		);
}

/** Role pill: fixed for the owner and non-admins, a role picker for admins. */
export function MemberRole({
	slug,
	m,
	canAdmin,
}: {
	slug: string;
	m: SettingsMember;
	canAdmin: boolean;
}) {
	const edit = useEdit(SETTINGS, { slug });
	const q = useQ();
	if (m.role === "owner" || !canManage(m, canAdmin))
		return (
			<View className="h-8 flex-row items-center gap-1.5 px-1">
				{m.role === "owner" && (
					<Icon name="solar:crown-linear" size={13} color={q.text2} />
				)}
				<Text className="font-medium text-[12.5px]" style={{ color: q.text2 }}>
					{ROLE_LABEL[m.role]}
				</Text>
			</View>
		);
	return (
		<PickPill
			label={`Role for ${m.name}`}
			heading={`Role for ${m.name}`}
			width={220}
			pill={
				<>
					<PillText>{ROLE_LABEL[m.role] ?? m.role}</PillText>
					<Icon name="solar:alt-arrow-down-linear" size={12} color={q.text2} />
				</>
			}
			items={ROLE_CHOICES.map((r) => ({
				id: r,
				name: ROLE_LABEL[r] ?? r,
				on: m.role === r,
			}))}
			onPick={(r) => changeRole(slug, m, r, edit)}
		/>
	);
}

/** The member "…" menu. */
export function MemberActions({
	slug,
	m,
	canAdmin,
	openTasks = 0,
}: {
	slug: string;
	m: SettingsMember;
	canAdmin: boolean;
	/** said in the remove confirmation: they become unassigned */
	openTasks?: number;
}) {
	const edit = useEdit(SETTINGS, { slug });
	const q = useQ();
	const [removing, setRemoving] = useState(false);
	const manage = canManage(m, canAdmin);
	return (
		<>
			<PickPill
				label={`Options for ${m.name}`}
				className="size-8 items-center justify-center rounded-lg"
				width={230}
				pill={<Icon name="solar:menu-dots-linear" size={15} color={q.text2} />}
				items={[
					{
						id: "profile",
						name: "View profile",
						icon: <Icon name="solar:user-linear" size={14} color={q.text2} />,
					},
					{
						id: "email",
						name: "Copy email",
						icon: <Icon name="solar:letter-linear" size={14} color={q.text2} />,
					},
					// the website's "Change role…" submenu, as choices in the same menu
					...(manage
						? ROLE_CHOICES.map((r, i) => ({
								id: `role:${r}`,
								name: `Role: ${ROLE_LABEL[r]}`,
								on: m.role === r,
								separator: i === 0,
								icon: (
									<Icon
										name="solar:shield-user-linear"
										size={14}
										color={q.text2}
									/>
								),
							}))
						: []),
					...(manage
						? [
								{
									id: "remove",
									name: "Remove from workspace",
									separator: true,
									icon: (
										<Icon
											name="solar:user-minus-linear"
											size={14}
											color={q.red}
										/>
									),
								},
							]
						: []),
				]}
				onPick={(id) => {
					if (id === "profile")
						router.push({ pathname: "/members/[id]", params: { id: m.id } });
					if (id.startsWith("role:"))
						changeRole(slug, m, id.slice("role:".length), edit);
					if (id === "email")
						void toast.promise(Clipboard.setStringAsync(m.email), {
							loading: "Copying email…",
							success: "Email copied",
							error: "Couldn't copy the email",
						});
					if (id === "remove") setRemoving(true);
				}}
			/>
			<ConfirmModal
				open={removing}
				onOpenChange={setRemoving}
				title={`Remove ${m.name}?`}
				body={`${m.name} will lose access to this workspace immediately.${openTasks ? ` Their ${openTasks} open task${openTasks > 1 ? "s" : ""} will become unassigned.` : ""}`}
				ok="Remove member"
				danger
				onConfirm={() =>
					toast.promise(
						edit(
							() => graphql(REMOVE_MEMBER, { slug, memberId: m.id }),
							(d) => {
								if (d.workspace)
									d.workspace.members = d.workspace.members.filter(
										(y) => y.id !== m.id,
									);
							},
						),
						{
							loading: `Removing ${m.name}…`,
							success: `Removed ${m.name}`,
							error: "Couldn't remove member",
						},
					)
				}
			/>
		</>
	);
}

/** Resend and Revoke for a pending invite. */
export function InviteActions({ slug, id }: { slug: string; id: string }) {
	const edit = useEdit(SETTINGS, { slug });
	const [resending, setResending] = useState(false);
	return (
		<View className="flex-row gap-1.5">
			<SmallButton
				label="Resend"
				busy={resending}
				onPress={() => {
					setResending(true);
					toast
						.promise(graphql(RESEND_INVITE, { slug, id }), {
							loading: "Resending invite…",
							success: "Invite sent again",
							error: "Couldn't resend the invite",
						})
						.catch(() => {})
						.finally(() => setResending(false));
				}}
			/>
			<SmallButton
				label="Revoke"
				onPress={() =>
					toast
						.promise(
							edit(
								() => graphql(REVOKE_INVITE, { slug, id }),
								(d) => {
									if (d.workspace)
										d.workspace.invites = d.workspace.invites.filter(
											(y) => y.id !== id,
										);
								},
							),
							{
								loading: "Revoking invite…",
								success: "Invite revoked",
								error: "Couldn't revoke the invite",
							},
						)
						.catch(() => {})
				}
			/>
		</View>
	);
}

export function MembersSection({
	slug,
	workspace,
	title,
	reload,
}: SectionProps) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const canAdmin = can(workspace.role, "manageRoles", workspace.settings);
	const mayInvite = canInvite(workspace.role, workspace.settings);
	const [inviting, setInviting] = useState(false);
	const people = workspace.members.length + workspace.invites.length;

	return (
		<>
			<SettingsHeader
				title={title}
				lead={`${people} ${people === 1 ? "person has" : "people have"} access to ${workspace.name}.`}
			/>
			<View className="mb-3 flex-row flex-wrap gap-2">
				{mayInvite && (
					<Button size="sm" onPress={() => setInviting(true)}>
						<Icon name="solar:user-plus-linear" size={14} color={onAccent} />
						<Button.Label>Invite member</Button.Label>
					</Button>
				)}
				<Button
					size="sm"
					variant="outline"
					onPress={() => router.push("/members")}
				>
					<Button.Label>Open member directory</Button.Label>
				</Button>
			</View>
			<View className="mb-6 overflow-hidden rounded-2xl border border-border bg-surface">
				{workspace.members.map((m, i) => (
					<View
						key={m.id}
						className={`min-h-[56px] flex-row items-center gap-3 px-3 py-2.5 ${i ? "border-t border-border" : ""}`}
					>
						<Av name={m.name} image={m.image} size={30} />
						<View className="min-w-0 flex-1">
							<Text
								numberOfLines={1}
								className="font-medium text-sm text-foreground"
							>
								{m.name}
								{m.isMe && <Text style={{ color: q.text3 }}> (you)</Text>}
							</Text>
							<Text
								numberOfLines={1}
								className="font-normal text-xs"
								style={{ color: q.text3 }}
							>
								{m.email}
							</Text>
						</View>
						<MemberRole slug={slug} m={m} canAdmin={canAdmin} />
						<MemberActions slug={slug} m={m} canAdmin={canAdmin} />
					</View>
				))}
				{workspace.invites.map((inv) => (
					<View
						key={inv.id}
						className="min-h-[56px] gap-2 border-t border-border px-3 py-2.5"
					>
						<View className="flex-row items-center gap-3">
							<View
								className="size-[30px] items-center justify-center rounded-full"
								style={{ backgroundColor: "#6B7280" }}
							>
								<Text className="font-semibold text-xs text-white">
									{inv.email[0]?.toUpperCase()}
								</Text>
							</View>
							<View className="min-w-0 flex-1">
								<Text
									numberOfLines={1}
									className="font-medium text-sm text-foreground"
								>
									{inv.email}
								</Text>
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									{ROLE_LABEL[inv.role]}
								</Text>
							</View>
							<View
								className="rounded-md px-2 py-0.5"
								style={{ backgroundColor: `${q.amber}22` }}
							>
								<Text
									className="font-medium text-xs"
									style={{ color: q.amber }}
								>
									Invited
								</Text>
							</View>
						</View>
						{can(workspace.role, "inviteMembers", workspace.settings) && (
							<View className="pl-[42px]">
								<InviteActions slug={slug} id={inv.id} />
							</View>
						)}
					</View>
				))}
			</View>
			{inviting && (
				<InviteSheet
					slug={slug}
					workspace={workspace}
					reload={reload}
					onClose={() => setInviting(false)}
				/>
			)}
		</>
	);
}

/** "Invite to …": emails, a role and a team, as the website's invite modal. */
export function InviteSheet({
	slug,
	workspace,
	reload,
	onClose,
}: {
	slug: string;
	workspace: Workspace;
	reload: () => Promise<unknown>;
	onClose: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
	// admins invite anyone; members may only invite guests (when the workspace allows it)
	const roles = (
		can(workspace.role, "inviteMembers", workspace.settings)
			? [
					["member", "Member"],
					["moderator", "Admin"],
					["guest", "Guest"],
				]
			: [["guest", "Guest"]]
	) as [string, string][];
	const [raw, setRaw] = useState("");
	const [role, setRole] = useState(roles[0]?.[0] ?? "guest");
	const [teamId, setTeamId] = useState("");
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit() {
		const list = raw
			.split(/[\s,;]+/)
			.map((s) => s.trim())
			.filter(Boolean);
		const bad = list.filter((e) => !EMAIL_RE.test(e));
		if (!list.length) return setErr("Enter at least one email address");
		if (bad.length) return setErr(`${bad[0]} isn't a valid email address`);
		setErr("");
		setBusy(true);
		try {
			const plural = list.length > 1 ? "s" : "";
			await toast.promise(
				graphql(INVITE_MEMBERS, {
					slug,
					emails: list,
					role,
					teamId: teamId || null,
				}).then(() => reload()),
				{
					loading: `Inviting ${list.length} ${list.length > 1 ? "people" : "person"}…`,
					success: `${list.length} invitation${plural} sent`,
					error: "Couldn't send the invitations",
				},
			);
			onClose();
		} catch (error) {
			setBusy(false);
			setErr((error as Error).message);
		}
	}

	const guestsSee = can("guest", "viewAllProjects", workspace.settings)
		? "can see projects shared with the workspace"
		: "only see projects they're added to";
	const guestsCreate = can("guest", "createProjects", workspace.settings)
		? " and can create projects."
		: " and can't create projects.";

	return (
		<Modal transparent visible animationType="none" onRequestClose={onClose}>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<Sheet
					title={`Invite to ${workspace.name}`}
					busy={busy}
					onClose={onClose}
					footer={
						<>
							<Button size="lg" onPress={submit} isDisabled={busy}>
								{busy ? (
									<Spinner color={onAccent} />
								) : (
									<Button.Label>Send invites</Button.Label>
								)}
							</Button>
							{/* the server only sends the link to people who may invite members */}
							{!!workspace.inviteCode && (
								<Button
									size="lg"
									variant="ghost"
									onPress={() =>
										void toast.promise(
											Clipboard.setStringAsync(
												`${SITE_URL}/join/${workspace.inviteCode}`,
											),
											{
												loading: "Copying invite link…",
												success: "Invite link copied",
												error: "Couldn't copy the invite link",
											},
										)
									}
								>
									<Icon name="solar:link-linear" size={15} color={accent} />
									<Button.Label>Copy invite link</Button.Label>
								</Button>
							)}
							<Button
								size="lg"
								variant="outline"
								onPress={onClose}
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
						<Text
							className="-mt-1 font-normal text-sm"
							style={{ color: q.text2 }}
						>
							We'll email each person a link to join.
						</Text>
						<View className="gap-1.5">
							<Text className="font-medium text-sm text-foreground">
								Email addresses
							</Text>
							<TextInput
								accessibilityLabel="Email addresses"
								placeholder="name@company.com, another@company.com"
								placeholderTextColor={q.text3}
								value={raw}
								onChangeText={(v) => {
									setRaw(v);
									if (err) setErr("");
								}}
								multiline
								autoFocus
								autoCapitalize="none"
								autoCorrect={false}
								keyboardType="email-address"
								textAlignVertical="top"
								className="min-h-[76px] rounded-lg border border-border bg-field px-3 py-2.5 font-normal text-sm text-foreground"
								style={{ ...noOutline, ...(err && { borderColor: danger }) }}
							/>
							{err ? (
								<View
									className="flex-row items-center gap-1"
									accessibilityLiveRegion="polite"
								>
									<Icon
										name="solar:danger-circle-linear"
										size={12}
										color={danger}
									/>
									<Text className="flex-1 font-normal text-xs text-danger">
										{err}
									</Text>
								</View>
							) : (
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									Separate multiple addresses with commas.
								</Text>
							)}
						</View>
						<View className="gap-1.5">
							<Text className="font-medium text-sm text-foreground">Role</Text>
							<Select
								value={role}
								options={roles}
								onChange={setRole}
								label="Role"
							/>
						</View>
						<View className="gap-1.5">
							<Text className="font-medium text-sm text-foreground">Team</Text>
							<Select
								value={teamId}
								options={[
									["", "No team"],
									...workspace.teams.map((t) => [t.id, t.name] as const),
								]}
								onChange={setTeamId}
								label="Team"
							/>
						</View>
						<View
							className="flex-row gap-2 rounded-xl p-3"
							style={{ backgroundColor: `${accent}14` }}
						>
							<Icon name="solar:info-circle-linear" size={14} color={accent} />
							<Text
								className="flex-1 font-normal text-[12.5px] leading-5"
								style={{ color: q.text2 }}
							>
								<Text className="font-semibold text-foreground">Guests</Text>{" "}
								{guestsSee}
								{guestsCreate} See Settings → Permissions.
							</Text>
						</View>
					</ScrollView>
				</Sheet>
			</GestureHandlerRootView>
		</Modal>
	);
}

export function TeamsSection({ workspace, title }: SectionProps) {
	const canCreate = can(workspace.role, "manageTeams", workspace.settings);
	return (
		<>
			<SettingsHeader title={title} lead="Teams group people and projects." />
			<TeamCards
				teams={workspace.teams}
				canCreate={canCreate}
				onCreate={() => router.push("/teams")}
			/>
		</>
	);
}

/** The teams as cards (the website's TeamsGrid), each opening its page; an empty state if none. */
export function TeamCards({
	teams,
	canCreate,
	onCreate,
	avatars,
}: {
	teams: Workspace["teams"];
	/** may this person make teams (the empty state offers it) */
	canCreate: boolean;
	onCreate: () => void;
	avatars?: (teamId: string) => ReactNode;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	return teams.length ? (
		<View className="gap-3">
			{teams.map((t) => {
				const c = projectColor(t.color ?? "teal");
				return (
					<Pressable
						key={t.id}
						accessibilityRole="link"
						onPress={() =>
							router.push({ pathname: "/teams/[id]", params: { id: t.id } })
						}
						className="gap-2.5 rounded-2xl border border-border bg-surface p-4"
					>
						<View className="flex-row items-center gap-2.5">
							<View
								className="size-7 items-center justify-center rounded-lg"
								style={{ backgroundColor: `${c}22` }}
							>
								<Icon
									name={iconOf(
										t.icon ?? "icon-[solar--users-group-rounded-linear]",
									)}
									size={15}
									color={c}
								/>
							</View>
							<Text className="flex-1 font-semibold text-sm text-foreground">
								{t.name}
							</Text>
						</View>
						{!!t.description && (
							<Text
								className="font-normal text-[12.5px] leading-5"
								style={{ color: q.text2 }}
							>
								{t.description}
							</Text>
						)}
						<View className="flex-row items-center gap-4">
							<View className="flex-row items-center gap-1">
								<Icon
									name="solar:users-group-rounded-linear"
									size={12}
									color={q.text3}
								/>
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									{count(t.memberCount, "member")}
								</Text>
							</View>
							<View className="flex-row items-center gap-1">
								<Icon name="solar:folder-linear" size={12} color={q.text3} />
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									{count(t.projectCount, "project")}
								</Text>
							</View>
							{avatars && (
								<>
									<View className="flex-1" />
									{avatars(t.id)}
								</>
							)}
						</View>
					</Pressable>
				);
			})}
		</View>
	) : (
		<View className="items-center gap-2 rounded-2xl border border-border bg-surface px-6 py-8">
			<View
				className="size-11 items-center justify-center rounded-xl"
				style={{ backgroundColor: q.surface2 }}
			>
				<Icon
					name="solar:users-group-rounded-linear"
					size={22}
					color={q.text2}
				/>
			</View>
			<Text className="font-semibold text-[14px] text-foreground">
				No teams yet
			</Text>
			<Text
				className="text-center font-normal text-sm"
				style={{ color: q.text2 }}
			>
				{canCreate
					? "Create a team to group people and give projects an owner."
					: "An admin can create teams to group people and projects."}
			</Text>
			{canCreate && (
				<Button size="sm" onPress={onCreate} className="mt-1">
					<Icon name="hugeicons:plus-sign" size={13} color={onAccent} />
					<Button.Label>New team</Button.Label>
				</Button>
			)}
		</View>
	);
}

export function ProjectsSection({
	slug,
	workspace,
	title,
	reload,
}: SectionProps) {
	const edit = useEdit(SETTINGS, { slug });
	const q = useQ();
	const canAdmin = can(workspace.role, "workspaceSettings", workspace.settings);
	const canEdit = can(workspace.role, "editProjects", workspace.settings);
	const canDelete = can(workspace.role, "deleteProjects", workspace.settings);
	const [deleting, setDeleting] = useState<{
		id: string;
		title: string;
	} | null>(null);
	const save = (input: Record<string, unknown>) =>
		toast
			.promise(
				graphql(UPDATE_WORKSPACE, { slug, input }).then(() => reload()),
				{
					loading: "Saving preference…",
					success: "Preference saved",
					error: "Couldn't save that",
				},
			)
			.catch(() => {});
	const VIEWS = [
		["board", "Board"],
		["list", "List"],
		["table", "Table"],
		["overview", "Overview"],
		["timeline", "Timeline"],
	] as const;
	return (
		<>
			<SettingsHeader
				title={title}
				lead="Defaults for new projects and archived work."
			/>
			<SRow
				t="Default project view"
				d="The tab that opens when you open a project."
			>
				{canAdmin ? (
					<Select
						value={workspace.defaultView}
						options={VIEWS}
						onChange={(defaultView) => save({ defaultView })}
						label="Default project view"
					/>
				) : (
					<Text className="font-normal text-[14px]" style={{ color: q.text2 }}>
						{VIEWS.find(([k]) => k === workspace.defaultView)?.[1] ??
							workspace.defaultView}
					</Text>
				)}
			</SRow>
			<SToggle
				t="Show completed tasks on boards"
				value={workspace.settings.showDoneBoard}
				onChange={(showDoneBoard) => save({ settings: { showDoneBoard } })}
				disabled={!canAdmin}
			/>
			<View className="mt-6">
				<SBlock title="Archived projects">
					{workspace.archivedProjects.length ? (
						workspace.archivedProjects.map((p) => {
							const c = projectColor(p.color);
							return (
								<View
									key={p.id}
									className="flex-row items-center gap-2.5 border-b border-border py-3"
								>
									<View
										className="size-7 items-center justify-center rounded-lg"
										style={{ backgroundColor: `${c}22` }}
									>
										<Icon
											name={iconOf(p.icon ?? "icon-[solar--folder-linear]")}
											size={14}
											color={c}
										/>
									</View>
									<Text
										numberOfLines={1}
										className="flex-1 font-medium text-sm text-foreground"
									>
										{p.title}
									</Text>
									{canEdit && (
										<SmallButton
											label="Restore"
											onPress={() =>
												toast
													.promise(
														edit(
															() =>
																graphql(ARCHIVE_PROJECT, {
																	slug,
																	projectId: p.id,
																	archived: false,
																}),
															(d) => {
																const w = d.workspace;
																if (!w) return;
																w.archivedProjects = w.archivedProjects.filter(
																	(y) => y.id !== p.id,
																);
																w.projectCount += 1;
															},
														),
														{
															loading: `Restoring ${p.title}…`,
															success: `${p.title} restored`,
															error: "Couldn't restore the project",
														},
													)
													.catch(() => {})
											}
										/>
									)}
									{canDelete && (
										<SmallButton
											label="Delete"
											tone="danger"
											onPress={() => setDeleting(p)}
										/>
									)}
								</View>
							);
						})
					) : (
						<Text
							className="py-3 font-normal text-sm leading-5"
							style={{ color: q.text3 }}
						>
							No archived projects. Archived projects are hidden from the
							sidebar but keep all their tasks.
						</Text>
					)}
					<View className="mt-3 flex-row">
						<SmallButton
							label="Open archive"
							icon="solar:archive-linear"
							onPress={() => openOnWebsite(`/w/${slug}/archive`)}
						/>
					</View>
				</SBlock>
			</View>
			<ConfirmModal
				open={!!deleting}
				onOpenChange={(o) => !o && setDeleting(null)}
				title={`Delete ${deleting?.title ?? ""}?`}
				body="The project and all of its tasks will be deleted for everyone in the workspace."
				ok="Delete project"
				danger
				onConfirm={() => {
					if (!deleting) return;
					return toast.promise(
						edit(
							() => graphql(DELETE_PROJECT, { slug, projectId: deleting.id }),
							(d) => {
								if (d.workspace)
									d.workspace.archivedProjects =
										d.workspace.archivedProjects.filter(
											(y) => y.id !== deleting.id,
										);
							},
						),
						{
							loading: `Deleting ${deleting.title}…`,
							success: `${deleting.title} was deleted`,
							error: "Couldn't delete the project",
						},
					);
				}}
			/>
		</>
	);
}

export function PermissionsSection({
	slug,
	workspace,
	title,
	reload,
}: SectionProps) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const canAdmin = can(workspace.role, "workspaceSettings", workspace.settings);
	const custom = Object.keys(workspace.settings.permOverrides ?? {}).length > 0;
	const save = (settings: Record<string, unknown>, success: string) =>
		toast
			.promise(
				graphql(UPDATE_WORKSPACE, { slug, input: { settings } }).then(() =>
					reload(),
				),
				{
					loading: "Saving permissions…",
					success,
					error: (e) => `Couldn't save that: ${(e as Error).message}`,
				},
			)
			.catch(() => {});
	return (
		<>
			<SettingsHeader
				title={title}
				lead={
					canAdmin
						? "Control what each role can do. Tick or untick a box to change it for this workspace."
						: "What each role can do in this workspace."
				}
			/>
			<SBlock title="Role permissions">
				{custom && (
					<View className="mt-2 flex-row items-center gap-2">
						<View
							className="rounded-md px-2 py-0.5"
							style={{ backgroundColor: `${accent}22` }}
						>
							<Text className="font-medium text-xs" style={{ color: accent }}>
								Custom permissions
							</Text>
						</View>
						{canAdmin && (
							<SmallButton
								label="Reset to defaults"
								onPress={() =>
									save(
										{ permOverrides: {}, permCreate: true, permGuests: true },
										"Permissions reset to the defaults",
									)
								}
							/>
						)}
					</View>
				)}
				<View className="mt-3">
					<PermissionsTable
						settings={workspace.settings}
						onChange={
							canAdmin
								? (permOverrides) =>
										save({ permOverrides }, "Permissions saved")
								: undefined
						}
					/>
				</View>
				<Text
					className="mt-2 font-normal text-[12.5px] leading-5"
					style={{ color: q.text3 }}
				>
					Private notes, bookmarks and collections are only visible to the
					person who made them, whatever their role. Everyone can delete what
					they made.
				</Text>
			</SBlock>
			<SBlock title="Project access">
				<Text
					className="mt-1 font-normal text-[12.5px] leading-5"
					style={{ color: q.text3 }}
				>
					Inside a project, people have one of these rights. Admins and the
					project lead have full access. People added to a project can edit
					(guests can comment) unless given another right in Share. Members who
					aren't added can comment on projects shared with the workspace. Notes
					and bookmark collections linked to a project follow it.
				</Text>
				<View className="mt-3">
					<Table
						head="In the project"
						columns={PROJECT_RIGHTS.map((r) => PROJECT_RIGHT_LABEL[r])}
						rows={PROJECT_ABILITIES.map((a) => ({
							key: a.label,
							label: a.label,
							cells: PROJECT_RIGHTS.map((r) => (
								<Mark key={r} ok={hasRight(r, a.needs)} />
							)),
						}))}
					/>
				</View>
			</SBlock>
		</>
	);
}

const LABEL_W = 210;
const CELL_W = 84;

/** The website's .perm-t: a label column, then one column per role or right; scrolls sideways. */
function Table({
	head,
	columns,
	rows,
}: {
	head: string;
	columns: string[];
	rows: { key: string; label: React.ReactNode; cells: React.ReactNode[] }[];
}) {
	const q = useQ();
	return (
		<View className="overflow-hidden rounded-2xl border border-border bg-surface">
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				<View>
					<View className="flex-row items-center border-b border-border py-2.5">
						<Text
							className="pl-3.5 font-medium text-xs"
							style={{ width: LABEL_W, color: q.text3 }}
						>
							{head}
						</Text>
						{columns.map((c) => (
							<Text
								key={c}
								className="text-center font-medium text-xs"
								style={{ width: CELL_W, color: q.text3 }}
							>
								{c}
							</Text>
						))}
					</View>
					{rows.map((r, i) => (
						<View
							key={r.key}
							className={`min-h-[44px] flex-row items-center ${i ? "border-t border-border" : ""}`}
						>
							<View className="pl-3.5 pr-2" style={{ width: LABEL_W }}>
								{r.label}
							</View>
							{r.cells.map((cell, j) => (
								<View
									key={columns[j]}
									className="items-center"
									style={{ width: CELL_W }}
								>
									{cell}
								</View>
							))}
						</View>
					))}
				</View>
			</ScrollView>
		</View>
	);
}

function Mark({ ok }: { ok: boolean }) {
	const q = useQ();
	return ok ? (
		<View accessible accessibilityLabel="Allowed">
			<Icon name="hugeicons:tick-02" size={15} color={q.green} />
		</View>
	) : (
		<View accessible accessibilityLabel="Not allowed">
			<Icon name="hugeicons:minus-sign" size={15} color={q.text3} />
		</View>
	);
}

/** A tickable box for an admin, as the website's .check. */
function Check({
	checked,
	label,
	onPress,
}: {
	checked: boolean;
	label: string;
	onPress: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	return (
		<Pressable
			accessibilityRole="checkbox"
			accessibilityState={{ checked }}
			accessibilityLabel={label}
			onPress={onPress}
			hitSlop={10}
			className="size-[18px] items-center justify-center rounded-[5px] border"
			style={{
				borderColor: checked ? accent : q.borderStrong,
				backgroundColor: checked ? accent : undefined,
			}}
		>
			{checked && <Icon name="tick" size={12} color={onAccent} />}
		</Pressable>
	);
}

/**
 * What each role can do, from the rules the server enforces. With `onChange`, an admin can tick or
 * untick a role (except the owner's column and locked rows).
 */
export function PermissionsTable({
	settings,
	onChange,
}: {
	settings: Workspace["settings"];
	onChange?: (overrides: Record<string, string[]>) => void;
}) {
	const q = useQ();
	const toggle = (key: Permission, role: Role) => {
		const allowed = ROLES.filter(
			(r) => r !== "owner" && can(r, key, settings),
		) as string[];
		const next = allowed.includes(role)
			? allowed.filter((r) => r !== role)
			: [...allowed, role];
		onChange?.({ ...settings.permOverrides, [key]: next });
	};
	return (
		<Table
			head="Permission"
			columns={ROLES.map((r) => ROLE_LABEL[r] ?? r)}
			rows={(Object.keys(PERMISSIONS) as Permission[]).map((key) => {
				const locked = LOCKED.includes(key);
				return {
					key,
					label: (
						<View className="flex-row items-center gap-1.5">
							<Text className="shrink font-normal text-[12.5px] text-foreground">
								{PERMISSIONS[key].label}
							</Text>
							{locked && onChange && (
								<View
									accessible
									accessibilityLabel="Can't be changed, so nobody gets locked out"
								>
									<Icon
										name="solar:lock-keyhole-linear"
										size={12}
										color={q.text3}
									/>
								</View>
							)}
						</View>
					),
					cells: ROLES.map((r) => {
						const ok = can(r, key, settings);
						return onChange && !locked && r !== "owner" ? (
							<Check
								key={r}
								checked={ok}
								label={`${ROLE_LABEL[r]}: ${PERMISSIONS[key].label}`}
								onPress={() => toggle(key, r)}
							/>
						) : (
							<Mark key={r} ok={ok} />
						);
					}),
				};
			})}
		/>
	);
}
