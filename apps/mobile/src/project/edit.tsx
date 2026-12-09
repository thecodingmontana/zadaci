import * as Clipboard from "expo-clipboard";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { type ReactNode, useEffect, useState } from "react";
import {
	BackHandler,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import {
	INVITE_TO_PROJECT,
	PROJECT_SHARE,
	type ProjectDetail,
	SET_PROJECT_ACCESS,
	SET_PROJECT_TEMPLATE,
	type SettingsMember,
	type SettingsTeam,
	SHARE_PROJECT,
	TASK_EMAIL,
	UNSHARE_PROJECT,
	UPDATE_PROJECT,
} from "@zadaci/shared/graphql/operations";
import {
	CREATE_SHARE_LINK,
	REVOKE_SHARE_LINK,
	SHARE_LINK,
} from "@zadaci/shared/graphql/share-operations";
import { EMAIL_RE, PCOLORS } from "@zadaci/shared/lib/onboarding";
import {
	PROJECT_RIGHT_LABEL,
	PROJECT_RIGHTS,
} from "@zadaci/shared/lib/permissions";
import { hasRight } from "@zadaci/shared/lib/permissions";
import { PROJECT_ICONS } from "@zadaci/shared/lib/projects";
import { toast } from "@zadaci/shared/lib/toast";
import { fmtDay } from "@zadaci/shared/lib/time";
import { Icon, iconOf } from "@/icons";
import { graphql } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useQuery } from "@/lib/query";
import { SToggle, Swatches } from "@/settings/ui";
import { projectColor, SkeletonRows } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import {
	Av,
	DateContent,
	noOutline,
	PickPill,
	PillIcon,
	PillText,
	useQ,
} from "@/workspace/task-bits";

// "Project settings" and "Share" (components/projects/project-modal.tsx in edit mode, and
// share-modal.tsx with public-link.tsx), as bottom sheets over the project page.

/** Android's back closes the sheet (it isn't a screen of its own), unless it's saving. */
function useBackCloses(onClose: () => void, busy: boolean) {
	useEffect(() => {
		const sub = BackHandler.addEventListener("hardwareBackPress", () => {
			if (!busy) onClose();
			return true;
		});
		return () => sub.remove();
	}, [onClose, busy]);
}

const copy = (text: string, what = "Link copied") =>
	void Clipboard.setStringAsync(text).then(() => toast.success(what));

/** The website's Select look: the chosen option and a chevron, the list in a popover. */
function SelectPill({
	label,
	value,
	options,
	onPick,
	disabled,
	className = "h-11 flex-row items-center gap-2 rounded-lg border border-border bg-field px-3",
}: {
	label: string;
	value: string;
	options: readonly (readonly [string, string])[];
	onPick: (v: string) => void;
	disabled?: boolean;
	className?: string;
}) {
	const q = useQ();
	const name = options.find(([k]) => k === value)?.[1] ?? value;
	const pill = (
		<>
			<PillText>{name}</PillText>
			<View className="flex-1" />
			<Icon name="solar:alt-arrow-down-linear" size={14} color={q.text2} />
		</>
	);
	if (disabled)
		return (
			<View className={className} style={{ opacity: 0.6 }}>
				{pill}
			</View>
		);
	return (
		<PickPill
			label={label}
			className={className}
			pill={pill}
			items={options.map(([id, n]) => ({ id, name: n, on: id === value }))}
			onPick={onPick}
		/>
	);
}

export function ProjectEditSheet({
	slug,
	project,
	members,
	teams,
	onClose,
}: {
	slug: string;
	project: ProjectDetail;
	members: SettingsMember[];
	teams: SettingsTeam[];
	onClose: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
	const [form, setForm] = useState({
		title: project.title,
		description: project.description ?? "",
		icon: project.icon ?? PROJECT_ICONS[0][0],
		color: project.color && PCOLORS[project.color] ? project.color : "indigo",
		teamId: project.teamId ?? "",
		leadId: project.leadId ?? "",
		dueDate: project.dueDate ?? "",
	});
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const [focus, setFocus] = useState(false);
	const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
		setForm((f) => ({ ...f, [k]: v }));
	// the current icon stays pickable even when it came from a template
	const icons = PROJECT_ICONS.some(([i]) => i === form.icon)
		? PROJECT_ICONS
		: ([[form.icon, "Current icon"], ...PROJECT_ICONS] as const);
	// guests can't lead projects; the lead is whoever already leads it otherwise
	const leads = members.filter(
		(m) => m.role !== "guest" || m.id === form.leadId,
	);
	const canChangeLead = project.myAccess === "full";
	const [template, setTemplate] = useState(!!project.isTemplate);
	useBackCloses(onClose, busy);

	async function submit() {
		const title = form.title.trim();
		if (!title) return setErr("Give the project a name");
		setBusy(true);
		try {
			await toast.promise(
				graphql(UPDATE_PROJECT, {
					slug,
					projectId: project.id,
					input: {
						title,
						description: form.description.trim() || null,
						icon: form.icon,
						color: form.color,
						teamId: form.teamId || null,
						dueDate: form.dueDate || null,
						...(canChangeLead && { leadId: form.leadId || null }),
					},
				}),
				{
					loading: "Saving changes…",
					success: "Project updated",
					error: "Couldn't update the project",
				},
			);
			onClose();
		} catch (e) {
			setBusy(false);
			setErr((e as Error).message);
		}
	}

	const field = "rounded-lg border border-border bg-field px-3 text-foreground";
	const label = (text: string) => (
		<Text className="font-medium text-sm text-foreground">{text}</Text>
	);

	return (
		<View className="absolute inset-0">
			<Sheet
				title="Project settings"
				busy={busy}
				onClose={onClose}
				footer={
					<>
						<Button size="lg" onPress={submit} isDisabled={busy}>
							{busy ? (
								<Spinner color={onAccent} />
							) : (
								<Button.Label>Save changes</Button.Label>
							)}
						</Button>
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
					<View className="flex-row items-start gap-2.5">
						<View
							className="mt-[26px] size-10 items-center justify-center rounded-xl"
							style={{ backgroundColor: `${projectColor(form.color)}22` }}
						>
							<Icon
								name={iconOf(form.icon)}
								size={18}
								color={projectColor(form.color)}
							/>
						</View>
						<View className="min-w-0 flex-1 gap-1.5">
							{label("Project name")}
							<TextInput
								accessibilityLabel="Project name"
								placeholder="e.g. Website Redesign"
								placeholderTextColor={q.text3}
								value={form.title}
								onChangeText={(v) => {
									set("title", v);
									if (err && v.trim()) setErr("");
								}}
								maxLength={255}
								onFocus={() => setFocus(true)}
								onBlur={() => setFocus(false)}
								className={`${field} h-11 font-normal text-[14px]`}
								style={{
									...noOutline,
									...((err || focus) && {
										borderColor: err ? danger : accent,
									}),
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
					</View>

					<View className="gap-1.5">
						{label("Description")}
						<TextInput
							accessibilityLabel="Description"
							placeholder="What is this project about?"
							placeholderTextColor={q.text3}
							value={form.description}
							onChangeText={(v) => set("description", v)}
							maxLength={5000}
							multiline
							textAlignVertical="top"
							style={noOutline}
							className={`${field} min-h-[64px] py-2.5 font-normal text-sm`}
						/>
					</View>

					<View className="gap-1.5">
						{label("Icon")}
						<View className="flex-row flex-wrap gap-1.5">
							{icons.map(([icon, name]) => {
								const on = form.icon === icon;
								return (
									<Pressable
										key={icon}
										accessibilityRole="radio"
										accessibilityState={{ selected: on }}
										accessibilityLabel={name}
										onPress={() => set("icon", icon)}
										className="size-9 items-center justify-center rounded-lg border"
										style={{
											borderColor: on ? accent : q.borderStrong,
											backgroundColor: on ? `${accent}1a` : undefined,
										}}
									>
										<Icon
											name={iconOf(icon)}
											size={15}
											color={on ? accent : q.text2}
										/>
									</Pressable>
								);
							})}
						</View>
					</View>

					<View className="gap-1.5">
						{label("Color")}
						<Swatches
							label="Project color"
							colors={Object.entries(PCOLORS)}
							value={form.color}
							onPick={(c) => set("color", c)}
							size={22}
							checkmark
						/>
					</View>

					<View className="gap-1.5">
						{label("Team")}
						<SelectPill
							label="Team"
							value={form.teamId}
							options={[
								["", "No team"],
								...teams.map((t) => [t.id, t.name] as const),
							]}
							onPick={(v) => set("teamId", v)}
						/>
					</View>

					<View className="gap-1.5">
						{label("Lead")}
						<SelectPill
							label="Lead"
							value={form.leadId}
							options={leads.map((m) => [m.id, m.name] as const)}
							onPick={(v) => set("leadId", v)}
							disabled={!canChangeLead}
						/>
					</View>

					<View className="gap-1.5">
						{label("Target date")}
						<PickPill
							label="Target date"
							width={276}
							className="h-11 flex-row items-center gap-2 rounded-lg border border-border bg-field px-3"
							pill={
								<>
									<PillIcon name="solar:calendar-linear" />
									<PillText empty={!form.dueDate}>
										{form.dueDate ? fmtDay(form.dueDate, true) : "No date"}
									</PillText>
								</>
							}
							content={(close) => (
								<DateContent
									value={form.dueDate}
									onPick={(d) => set("dueDate", d ?? "")}
									close={close}
								/>
							)}
						/>
					</View>

					{canChangeLead && (
						<SToggle
							t="Use as template"
							d="Offered in New project: a new project starts as a copy of this one."
							value={template}
							onChange={(on) => {
								setTemplate(on);
								toast
									.promise(
										graphql(SET_PROJECT_TEMPLATE, {
											slug,
											projectId: project.id,
											template: on,
										}),
										{
											loading: "Saving…",
											success: on
												? "Offered in New project as a template"
												: "No longer offered as a template",
											error: "Couldn't change that",
										},
									)
									.catch(() => setTemplate(!on));
							}}
						/>
					)}
				</ScrollView>
			</Sheet>
		</View>
	);
}

const RIGHT_OPTIONS = PROJECT_RIGHTS.map(
	(r) => [r, PROJECT_RIGHT_LABEL[r]] as const,
);

function Eyebrow({ children }: { children: ReactNode }) {
	const q = useQ();
	return (
		<Text
			className="font-semibold text-[11px] uppercase tracking-[1px]"
			style={{ color: q.text3 }}
		>
			{children}
		</Text>
	);
}

/** Share: invite people, set what each can do, who else can open it, and a public link. */
export function ShareSheet({
	slug,
	project: { id: projectId, title },
	onClose,
}: {
	slug: string;
	project: ProjectDetail;
	members: SettingsMember[];
	onClose: () => void;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const share = useQuery(PROJECT_SHARE, { slug, projectId });
	const [text, setText] = useState("");
	const [perm, setPerm] = useState("edit");
	const [inviting, setInviting] = useState(false);
	const workspace = share.data?.workspace;
	const project = workspace?.project;
	const canManage = project?.myAccess === "full";
	const onProject = new Set(project?.members.map((m) => m.memberId));
	const query = text.trim().toLowerCase();
	const matches = query
		? (workspace?.members ?? []).filter(
				(m) =>
					!onProject.has(m.id) &&
					(m.name.toLowerCase().includes(query) ||
						m.email.toLowerCase().includes(query)),
			)
		: [];
	const everyone = `Everyone at ${workspace?.name ?? "the workspace"}`;
	useBackCloses(onClose, inviting);
	const run = (job: Promise<unknown>) =>
		job.then(() => share.reload()).catch(() => {});

	async function add(memberId: string, name: string) {
		await run(
			toast.promise(
				graphql(SHARE_PROJECT, { slug, projectId, memberId, permission: perm }),
				{
					loading: `Sharing with ${name}…`,
					success: `Shared with ${name}`,
					error: "Couldn't share the project",
				},
			),
		);
		setText("");
	}

	async function submit() {
		const v = text.trim();
		if (!v) return;
		const existing = workspace?.members.find(
			(m) =>
				m.email.toLowerCase() === v.toLowerCase() ||
				m.name.toLowerCase() === v.toLowerCase(),
		);
		if (existing) return add(existing.id, existing.name);
		if (!EMAIL_RE.test(v))
			return toast.error("Enter a valid email address, like name@company.com");
		setInviting(true);
		try {
			await toast.promise(
				graphql(INVITE_TO_PROJECT, {
					slug,
					projectId,
					email: v,
					permission: perm,
				}),
				{
					loading: `Inviting ${v}…`,
					success: `Invitation sent to ${v}`,
					error: "Couldn't send the invitation",
				},
			);
			setText("");
			void share.reload();
		} catch {
			// the toast already shows why
		}
		setInviting(false);
	}

	return (
		<View className="absolute inset-0">
			<Sheet
				title={project ? `Share “${project.title}”` : `Share “${title}”`}
				busy={inviting}
				onClose={onClose}
				footer={
					<>
						<Button size="lg" onPress={onClose}>
							<Button.Label>Done</Button.Label>
						</Button>
						<Button
							size="lg"
							variant="outline"
							onPress={() => copy(`${SITE_URL}/w/${slug}/p/${projectId}`)}
						>
							<Icon name="solar:link-linear" size={14} color={q.text2} />
							<Button.Label>Copy link</Button.Label>
						</Button>
					</>
				}
			>
				<ScrollView
					contentContainerClassName="gap-4 px-4 pb-4"
					keyboardShouldPersistTaps="handled"
				>
					{canManage ? (
						<View className="gap-2">
							<TextInput
								accessibilityLabel="Invite by email"
								placeholder="Add people by name or email"
								placeholderTextColor={q.text3}
								value={text}
								onChangeText={setText}
								autoCapitalize="none"
								autoCorrect={false}
								keyboardType="email-address"
								onSubmitEditing={submit}
								style={noOutline}
								className="h-11 rounded-lg border border-border bg-field px-3 font-normal text-sm text-foreground"
							/>
							<View className="flex-row gap-2">
								<View className="flex-1">
									<SelectPill
										label="Permission"
										value={perm}
										options={RIGHT_OPTIONS}
										onPick={setPerm}
									/>
								</View>
								<Button onPress={submit} isDisabled={inviting}>
									{inviting ? (
										<Spinner color={onAccent} size="sm" />
									) : (
										<Button.Label>Invite</Button.Label>
									)}
								</Button>
							</View>
							{!!query && (
								<View className="rounded-xl border border-border bg-surface p-1">
									{matches.length ? (
										matches.map((m) => (
											<Pressable
												key={m.id}
												accessibilityRole="button"
												onPress={() => add(m.id, m.name)}
												className="flex-row items-center gap-2 rounded-lg px-2 py-2"
											>
												<Av name={m.name} image={m.image} />
												<Text
													numberOfLines={1}
													className="font-normal text-sm text-foreground"
												>
													{m.name}
												</Text>
												<Text
													numberOfLines={1}
													className="flex-1 text-right font-normal text-xs"
													style={{ color: q.text3 }}
												>
													{m.email}
												</Text>
											</Pressable>
										))
									) : (
										<Text
											className="px-2 py-2 font-normal text-sm"
											style={{ color: q.text3 }}
										>
											{text.includes("@")
												? `Press Invite to send an invitation to ${text.trim()}`
												: "No matching members — enter an email to invite someone new"}
										</Text>
									)}
								</View>
							)}
						</View>
					) : (
						project && (
							<View
								className="flex-row items-start gap-2 rounded-xl p-3"
								style={{ backgroundColor: q.surface2 }}
							>
								<Icon
									name="solar:info-circle-linear"
									size={14}
									color={q.text2}
								/>
								<Text
									className="flex-1 font-normal text-sm"
									style={{ color: q.text2 }}
								>
									Only people with full access can change who's on this project.
								</Text>
							</View>
						)
					)}

					<View className="gap-1">
						<Eyebrow>People with access</Eyebrow>
						{!project ? (
							<View className="-mx-4">
								<SkeletonRows rows={3} avatar />
							</View>
						) : (
							project.members.map((m) => (
								<View
									key={m.memberId}
									className="min-h-11 flex-row items-center gap-2.5 py-1"
								>
									<Av name={m.name} image={m.image} size={28} />
									<View className="min-w-0 flex-1">
										<Text
											numberOfLines={1}
											className="font-medium text-sm text-foreground"
										>
											{m.name}
											{m.isMe && (
												<Text
													className="font-normal"
													style={{ color: q.text3 }}
												>
													{" "}
													(you)
												</Text>
											)}
										</Text>
										<Text
											numberOfLines={1}
											className="font-normal text-[11px]"
											style={{ color: q.text3 }}
										>
											{m.email}
											{m.isLead && " · Project lead"}
										</Text>
									</View>
									{m.isLead || !canManage ? (
										<Text
											className="font-normal text-xs"
											style={{ color: q.text2 }}
										>
											{
												PROJECT_RIGHT_LABEL[
													m.permission as keyof typeof PROJECT_RIGHT_LABEL
												]
											}
										</Text>
									) : (
										<SelectPill
											label={`Permission for ${m.name}`}
											value={m.permission}
											options={[...RIGHT_OPTIONS, ["remove", "Remove access"]]}
											className="h-8 flex-row items-center gap-1.5 rounded-lg px-2"
											onPick={(v) => {
												const vars = { slug, projectId, memberId: m.memberId };
												void run(
													v === "remove"
														? toast.promise(graphql(UNSHARE_PROJECT, vars), {
																loading: `Removing ${m.name}…`,
																success: `Removed ${m.name}`,
																error: "Couldn't update access",
															})
														: toast.promise(
																graphql(SHARE_PROJECT, {
																	...vars,
																	permission: v,
																}),
																{
																	loading: `Updating ${m.name}'s access…`,
																	success: `${m.name}: ${PROJECT_RIGHT_LABEL[v as keyof typeof PROJECT_RIGHT_LABEL]}`,
																	error: "Couldn't update access",
																},
															),
												);
											}}
										/>
									)}
								</View>
							))
						)}
					</View>

					{project && (
						<View className="gap-2 border-t border-border pt-3">
							<Eyebrow>General access</Eyebrow>
							<View className="flex-row items-start gap-2.5">
								<View
									className="mt-1 size-8 items-center justify-center rounded-lg"
									style={{ backgroundColor: q.surface2 }}
								>
									<Icon
										name={
											project.access === "private"
												? "solar:lock-keyhole-linear"
												: "solar:buildings-2-linear"
										}
										size={14}
										color={q.text2}
									/>
								</View>
								<View className="min-w-0 flex-1 gap-1">
									<SelectPill
										label="General access"
										value={project.access}
										disabled={!canManage}
										options={[
											["private", "Only people invited"],
											["workspace", everyone],
										]}
										onPick={(access) =>
											void run(
												toast.promise(
													graphql(SET_PROJECT_ACCESS, {
														slug,
														projectId,
														access,
													}),
													{
														loading: "Changing access…",
														success:
															access === "private"
																? "Only invited people can open it"
																: `${everyone} can open it`,
														error: "Couldn't change access",
													},
												),
											)
										}
									/>
									<Text
										className="font-normal text-[11px]"
										style={{ color: q.text3 }}
									>
										{project.access === "private"
											? "Only people listed above can open this project."
											: "Anyone in the workspace can view and comment."}
									</Text>
								</View>
							</View>
						</View>
					)}

					{canManage && <PublicLink slug={slug} id={projectId} />}
					{project && hasRight(project.myAccess, "edit") && (
						<TaskEmail slug={slug} id={projectId} />
					)}
				</ScrollView>
			</Sheet>
		</View>
	);
}

/** "Public link": a read-only link to the board for people outside the workspace. */
/** The viewer's own address: mail sent there becomes a task here, made as them. */
function TaskEmail({ slug, id }: { slug: string; id: string }) {
	const q = useQ();
	const address = useQuery(TASK_EMAIL, { slug, projectId: id }).data?.workspace
		?.project?.taskEmail;
	if (!address) return null;
	return (
		<View className="gap-2.5 rounded-xl border border-border p-3">
			<View className="flex-row items-start gap-2.5">
				<Icon name="solar:letter-linear" size={16} color={q.text2} />
				<View className="min-w-0 flex-1">
					<Text className="font-medium text-sm text-foreground">
						Email tasks here
					</Text>
					<Text className="font-normal text-xs" style={{ color: q.text3 }}>
						Forward or send an email to this address and it becomes a task: the
						subject is the title, the message the description. It's yours, so
						keep it private.
					</Text>
				</View>
			</View>
			<Text
				numberOfLines={1}
				selectable
				className="rounded-lg border border-border bg-field px-3 py-2 font-normal text-xs text-foreground"
			>
				{address}
			</Text>
			<View className="flex-row">
				<Button
					size="sm"
					variant="outline"
					onPress={() => copy(address, "Address copied")}
				>
					<Button.Label>Copy</Button.Label>
				</Button>
			</View>
		</View>
	);
}

function PublicLink({ slug, id }: { slug: string; id: string }) {
	const q = useQ();
	const vars = { slug, kind: "project" as const, id };
	const link = useQuery(SHARE_LINK, vars);
	const [busy, setBusy] = useState(false);
	const token = link.data?.shareLink?.token;
	const url = token ? `${SITE_URL}/s/${token}` : "";
	const act = async (job: () => Promise<unknown>) => {
		setBusy(true);
		await job().catch(() => {});
		await link.reload();
		setBusy(false);
	};
	return (
		<View className="gap-2.5 rounded-xl border border-border p-3">
			<View className="flex-row items-start gap-2.5">
				<Icon name="solar:global-linear" size={16} color={q.text2} />
				<View className="min-w-0 flex-1">
					<Text className="font-medium text-sm text-foreground">
						Public link
					</Text>
					<Text className="font-normal text-xs" style={{ color: q.text3 }}>
						{token
							? "Anyone with the link can view this board. They can't edit, comment or see who's on it."
							: "Make a read-only link to this board for people outside the workspace."}
					</Text>
				</View>
			</View>
			{token ? (
				<>
					<Text
						numberOfLines={1}
						selectable
						className="rounded-lg border border-border bg-field px-3 py-2 font-normal text-xs text-foreground"
					>
						{url}
					</Text>
					<View className="flex-row gap-2">
						<Button size="sm" variant="outline" onPress={() => copy(url)}>
							<Button.Label>Copy</Button.Label>
						</Button>
						<Button
							size="sm"
							variant="ghost"
							isDisabled={busy}
							onPress={() =>
								act(() =>
									toast.promise(graphql(REVOKE_SHARE_LINK, vars), {
										loading: "Turning the link off…",
										success: "The public link no longer works",
										error: "Couldn't turn the link off",
									}),
								)
							}
						>
							<Button.Label>Turn off</Button.Label>
						</Button>
					</View>
				</>
			) : (
				<View className="flex-row">
					<Button
						size="sm"
						variant="outline"
						isDisabled={busy || !link.data}
						onPress={() =>
							act(() =>
								graphql(CREATE_SHARE_LINK, vars)
									.then((d) => copy(`${SITE_URL}/s/${d.createShareLink.token}`))
									.catch((error: Error) =>
										toast.error("Couldn't make a public link", {
											desc: error.message,
										}),
									),
							)
						}
					>
						<Button.Label>Create link</Button.Label>
					</Button>
				</View>
			)}
		</View>
	);
}
