import { router } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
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
	CREATE_TEAM,
	DELETE_TEAM,
	MEMBER_STATS,
	type MemberStats,
	SETTINGS,
	type SettingsData,
	type SettingsTeam,
	UPDATE_TEAM,
} from "@zadaci/shared/graphql/operations";
import { PCOLORS, TEAM_ICONS } from "@zadaci/shared/lib/onboarding";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, iconOf } from "@/icons";
import { graphql } from "@/lib/api";
import { projectData } from "@/lib/db";
import { useEdit } from "@/lib/query";
import { useOwner } from "@/lib/use-data";
import { ConfirmModal } from "@/settings/confirm";
import { Swatches } from "@/settings/ui";
import { projectColor } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import { Av, noOutline, useQ } from "@/workspace/task-bits";

// The website's team modal (components/teams/team-modal.tsx) as a sheet: name, description, icon,
// colour and members. Everyone has one primary team, so ticking someone moves them from theirs.

type Workspace = NonNullable<SettingsData["workspace"]>;

/** Who's in which team once `memberIds` make up `teamId` (or it's gone, with none). */
function regroup(stats: MemberStats[], teamId: string, memberIds: string[]) {
	return new Map(
		stats.map((s) => [
			s.memberId,
			memberIds.includes(s.memberId)
				? [teamId]
				: s.teamIds.filter((id) => id !== teamId),
		]),
	);
}

export function TeamSheet({
	slug,
	workspace,
	stats,
	team,
	onClose,
}: {
	slug: string;
	workspace: Workspace;
	stats: MemberStats[];
	/** the team being edited; omit to create one */
	team?: SettingsTeam;
	onClose: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
	const owner = useOwner();
	const editSettings = useEdit(SETTINGS, { slug });
	const editStats = useEdit(MEMBER_STATS, { slug });
	const { members, teams } = workspace;
	const teamOf = (memberId: string) =>
		stats.find((s) => s.memberId === memberId)?.teamIds[0];
	const [form, setForm] = useState(() => ({
		name: team?.name ?? "",
		description: team?.description ?? "",
		icon: team?.icon ?? (TEAM_ICONS[0][0] as string),
		color: team?.color && PCOLORS[team.color] ? team.color : "teal",
		memberIds: team
			? members.filter((m) => teamOf(m.id) === team.id).map((m) => m.id)
			: [],
	}));
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
		setForm((f) => ({ ...f, [k]: v }));
	// the projects page's teams catch up once the server has the change
	const settled = () => {
		if (owner)
			void projectData(owner, slug)
				.reload()
				.catch(() => {});
	};

	/** The change shows in both answers at once; both are put back if the server refuses. */
	function edit(
		send: () => Promise<unknown>,
		teamIds: Map<string, string[]>,
		team: (d: Workspace) => void,
	) {
		let sent: Promise<unknown> | undefined;
		const once = () => (sent ??= send());
		return Promise.all([
			editSettings(once, (d) => {
				if (!d.workspace) return;
				team(d.workspace);
				for (const t of d.workspace.teams)
					t.memberCount = [...teamIds.values()].filter(
						(ids) => ids[0] === t.id,
					).length;
			}),
			editStats(once, (d) => {
				for (const s of d.workspace?.memberStats ?? [])
					s.teamIds = teamIds.get(s.memberId) ?? s.teamIds;
			}),
		]).finally(settled);
	}

	async function submit() {
		const name = form.name.trim();
		if (!name) return setErr("Give the team a name");
		const clash = teams.find(
			(t) => t.name.toLowerCase() === name.toLowerCase() && t.id !== team?.id,
		);
		if (clash) return setErr(`A team called “${name}” already exists`);
		const input = { ...form, name, description: form.description.trim() };
		if (team) {
			onClose();
			await toast
				.promise(
					edit(
						() => graphql(UPDATE_TEAM, { slug, id: team.id, input }),
						regroup(stats, team.id, form.memberIds),
						(w) => {
							const t = w.teams.find((x) => x.id === team.id);
							if (t)
								Object.assign(t, {
									name,
									description: input.description,
									icon: form.icon,
									color: form.color,
								});
						},
					),
					{
						loading: `Saving ${name}…`,
						success: `Saved ${name}`,
						error: "Couldn't save the team",
					},
				)
				.catch(() => {});
			return;
		}
		// a new team's page needs its id, so this one waits for the server, as on the website
		setBusy(true);
		try {
			const d = await toast.promise(graphql(CREATE_TEAM, { slug, input }), {
				loading: `Creating ${name}…`,
				success: `Created ${name}`,
				error: "Couldn't create the team",
			});
			await Promise.all([
				editSettings(async () => {}),
				editStats(async () => {}),
			]).finally(settled);
			onClose();
			router.push({ pathname: "/teams/[id]", params: { id: d.createTeam.id } });
		} catch (error) {
			setBusy(false);
			setErr((error as Error).message);
		}
	}

	const field = "rounded-lg border border-border bg-field px-3 text-foreground";
	const label = (text: string) => (
		<Text className="font-medium text-sm text-foreground">{text}</Text>
	);
	const c = projectColor(form.color);

	return (
		<>
			<Modal
				transparent
				visible={!deleting}
				animationType="none"
				onRequestClose={() => {
					if (!busy) onClose();
				}}
			>
				<GestureHandlerRootView style={{ flex: 1 }}>
					<Sheet
						title={team ? "Edit team" : "New team"}
						busy={busy}
						onClose={onClose}
						footer={
							<>
								<Button size="lg" onPress={submit} isDisabled={busy}>
									{busy ? (
										<Spinner color={onAccent} />
									) : (
										<Button.Label>
											{team ? "Save changes" : "Create team"}
										</Button.Label>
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
								{team && (
									<Button
										size="lg"
										variant="ghost"
										onPress={() => setDeleting(true)}
									>
										<Icon
											name="solar:trash-bin-minimalistic-linear"
											size={15}
											color={danger}
										/>
										<Button.Label className="text-danger">
											Delete team
										</Button.Label>
									</Button>
								)}
							</>
						}
					>
						<ScrollView
							contentContainerClassName="gap-4 px-4 pb-4"
							keyboardShouldPersistTaps="handled"
						>
							{!team && (
								<Text
									className="-mt-1 font-normal text-sm"
									style={{ color: q.text2 }}
								>
									Teams group the people who work on projects together.
								</Text>
							)}
							<View className="flex-row items-start gap-2.5">
								<View
									className="mt-[26px] size-10 items-center justify-center rounded-xl"
									style={{ backgroundColor: `${c}22` }}
								>
									<Icon name={iconOf(form.icon)} size={18} color={c} />
								</View>
								<View className="min-w-0 flex-1 gap-1.5">
									{label("Team name")}
									<TextInput
										accessibilityLabel="Team name"
										placeholder="e.g. Growth"
										placeholderTextColor={q.text3}
										value={form.name}
										onChangeText={(v) => {
											set("name", v);
											if (err && v.trim()) setErr("");
										}}
										maxLength={255}
										autoFocus={!team}
										className={`${field} h-11 font-normal text-[14px]`}
										style={{
											...noOutline,
											...(err && { borderColor: danger }),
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
											<Text className="flex-1 font-normal text-xs text-danger">
												{err}
											</Text>
										</View>
									)}
								</View>
							</View>
							<View className="gap-1.5">
								{label("What does this team own?")}
								<TextInput
									accessibilityLabel="What does this team own?"
									placeholder="e.g. Acquisition experiments and lifecycle email"
									placeholderTextColor={q.text3}
									value={form.description}
									onChangeText={(v) => set("description", v)}
									maxLength={500}
									style={noOutline}
									className={`${field} h-11 font-normal text-sm`}
								/>
							</View>
							<View className="gap-1.5">
								{label("Icon")}
								<View className="flex-row flex-wrap gap-1.5">
									{TEAM_ICONS.map(([icon, name]) => {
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
									label="Team color"
									colors={Object.entries(PCOLORS)}
									value={form.color}
									onPick={(v) => set("color", v)}
									size={22}
									checkmark
								/>
							</View>
							<View className="gap-1.5">
								<Text className="font-medium text-sm text-foreground">
									Members{" "}
									<Text className="font-normal" style={{ color: q.text3 }}>
										· {form.memberIds.length} selected
									</Text>
								</Text>
								<View className="overflow-hidden rounded-xl border border-border">
									{members.map((m, i) => {
										const on = form.memberIds.includes(m.id);
										const current = teamOf(m.id);
										const other =
											current && current !== team?.id
												? teams.find((t) => t.id === current)?.name
												: null;
										return (
											<Pressable
												key={m.id}
												accessibilityRole="checkbox"
												accessibilityState={{ checked: on }}
												accessibilityLabel={m.name}
												onPress={() =>
													set(
														"memberIds",
														on
															? form.memberIds.filter((id) => id !== m.id)
															: [...form.memberIds, m.id],
													)
												}
												className={`min-h-11 flex-row items-center gap-2.5 px-3 py-2 ${i ? "border-t border-border" : ""}`}
											>
												<View
													className="size-[18px] items-center justify-center rounded-[5px] border"
													style={{
														borderColor: on ? accent : q.borderStrong,
														backgroundColor: on ? accent : undefined,
													}}
												>
													{on && (
														<Icon name="tick" size={12} color={onAccent} />
													)}
												</View>
												<Av name={m.name} image={m.image} size={22} />
												<Text
													numberOfLines={1}
													className="min-w-0 flex-1 font-normal text-sm text-foreground"
												>
													{m.name}
												</Text>
												{other && (
													<Text
														numberOfLines={1}
														className="font-normal text-xs"
														style={{ color: q.text3 }}
													>
														{other}
													</Text>
												)}
											</Pressable>
										);
									})}
								</View>
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									Everyone belongs to one primary team. Adding someone here
									moves them from their current team.
								</Text>
							</View>
						</ScrollView>
					</Sheet>
				</GestureHandlerRootView>
			</Modal>
			{team && (
				<ConfirmModal
					open={deleting}
					onOpenChange={setDeleting}
					title={`Delete ${team.name}?`}
					body={`${team.memberCount ? `${team.memberCount} member${team.memberCount > 1 ? "s" : ""} will have no team` : "The team has no members"}${team.projectCount ? ` and ${team.projectCount} project${team.projectCount > 1 ? "s" : ""} will need a new team` : ""}. People and projects are not deleted.`}
					ok="Delete team"
					danger
					onConfirm={() => {
						onClose();
						router.back();
						void toast
							.promise(
								edit(
									() => graphql(DELETE_TEAM, { slug, id: team.id }),
									regroup(stats, team.id, []),
									(w) => {
										w.teams = w.teams.filter((t) => t.id !== team.id);
									},
								),
								{
									loading: `Deleting ${team.name}…`,
									success: `Deleted ${team.name}`,
									error: "Couldn't delete the team",
								},
							)
							.catch(() => {});
					}}
				/>
			)}
		</>
	);
}

/** Online in the last five minutes, as the website counts it. */
export const isOnline = (last: string | null | undefined) =>
	!!last && Date.now() - new Date(last).getTime() < 5 * 60_000;

/** A stack of faces, the website's AvStack. */
export function AvStack({
	people,
}: {
	people: { id: string; name: string; image: string | null }[];
}) {
	const q = useQ();
	return (
		<View className="flex-row items-center">
			{people.slice(0, 4).map((m, i) => (
				<View key={m.id} style={i ? { marginLeft: -5 } : undefined}>
					<Av name={m.name} image={m.image} />
				</View>
			))}
			{people.length > 4 && (
				<Text className="ml-1 font-normal text-xs" style={{ color: q.text3 }}>
					+{people.length - 4}
				</Text>
			)}
		</View>
	);
}
