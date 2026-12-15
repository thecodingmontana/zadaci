import { router } from "expo-router";
import { Button, Skeleton, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { MEMBER_STATS, SETTINGS } from "@zadaci/shared/graphql/operations";
import { can, canInvite, ROLES } from "@zadaci/shared/lib/permissions";
import { ROLE_LABEL } from "@zadaci/shared/lib/preferences";
import { ago } from "@zadaci/shared/lib/time";
import { count } from "@zadaci/shared/lib/utils";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import {
	InviteActions,
	InviteSheet,
	MemberActions,
	MemberRole,
	PermissionsTable,
	TeamCards,
} from "@/settings/workspace-group";
import { Seg } from "@/tasks/workspace-tasks";
import { AvStack, isOnline, TeamSheet } from "@/teams/parts";
import { Empty, SkeletonRows } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { Av, oneLine, useQ } from "@/workspace/task-bits";

// The website's member directory (routes/_authed/w/$slug/members.index.tsx): Members, Teams and
// Roles & permissions. The members table is a list here, a person's numbers under their name.

const TABS = [
	["members", "Members"],
	["teams", "Teams"],
	["roles", "Roles & permissions"],
] as const;
type Tab = (typeof TABS)[number][0];
const ROLE_TABS = [
	["all", "All"],
	...ROLES.map((r) => [r, ROLE_LABEL[r] ?? r] as const),
] as const;

export default function Members() {
	const slug = useWorkspace();
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const vars = slug ? { slug } : null;
	const st = useQuery(SETTINGS, vars);
	const ms = useQuery(MEMBER_STATS, vars);
	const [tab, setTab] = useState<Tab>("members");
	const [query, setQuery] = useState("");
	const [role, setRole] = useState<string>("all");
	const [inviting, setInviting] = useState(false);
	const [newTeam, setNewTeam] = useState(false);
	const ws = st.data?.workspace;
	const stats = ms.data?.workspace?.memberStats;
	const canAdmin = !!ws && can(ws.role, "manageRoles", ws.settings);
	const mayInvite = !!ws && canInvite(ws.role, ws.settings);
	const canTeams = !!ws && can(ws.role, "manageTeams", ws.settings);
	const statOf = (id: string) => stats?.find((s) => s.memberId === id);

	const qq = query.trim().toLowerCase();
	const matches = (name: string, email: string) =>
		!qq || name.toLowerCase().includes(qq) || email.toLowerCase().includes(qq);
	const members = (ws?.members ?? []).filter(
		(m) => (role === "all" || m.role === role) && matches(m.name, m.email),
	);
	const invites = (ws?.invites ?? []).filter(
		(i) => (role === "all" || i.role === role) && matches(i.email, i.email),
	);
	const teamName = (ids: string[] = []) =>
		ws?.teams.find((t) => t.id === ids[0])?.name ?? "No team";

	return (
		<Page
			title="Members"
			back
			refreshing={st.refreshing || ms.refreshing}
			onRefresh={() => void Promise.all([st.refresh(), ms.refresh()])}
		>
			<PageHead
				title="Members"
				sub={
					ws
						? `${count(ws.members.length, "person", "people")} in ${ws.name} · ${ws.invites.length} pending`
						: undefined
				}
			>
				{mayInvite && (
					<View className="flex-row">
						<Button size="sm" onPress={() => setInviting(true)}>
							<Icon name="solar:user-plus-linear" size={14} color={onAccent} />
							<Button.Label>Invite member</Button.Label>
						</Button>
					</View>
				)}
			</PageHead>
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				<Seg value={tab} options={TABS} onPick={setTab} />
			</ScrollView>

			{st.error && !ws && (
				<Text className="font-normal text-sm text-danger">{st.error}</Text>
			)}

			{tab === "teams" ? (
				<>
					<View className="flex-row items-center">
						<Text
							className="flex-1 font-normal text-sm"
							style={{ color: q.text2 }}
						>
							{ws ? count(ws.teams.length, "team") : ""}
						</Text>
						{canTeams && (
							<Button
								size="sm"
								variant="outline"
								onPress={() => setNewTeam(true)}
							>
								<Icon name="hugeicons:plus-sign" size={13} color={q.text2} />
								<Button.Label>New team</Button.Label>
							</Button>
						)}
					</View>
					{ws ? (
						<TeamCards
							teams={ws.teams}
							canCreate={canTeams}
							onCreate={() => setNewTeam(true)}
							avatars={(teamId) => (
								<AvStack
									people={ws.members.filter((m) =>
										statOf(m.id)?.teamIds.includes(teamId),
									)}
								/>
							)}
						/>
					) : (
						<View className="overflow-hidden rounded-2xl border border-border bg-surface">
							<View style={{ marginTop: -1 }}>
								<SkeletonRows rows={3} />
							</View>
						</View>
					)}
				</>
			) : tab === "roles" ? (
				ws ? (
					<PermissionsTable settings={ws.settings} />
				) : (
					<View className="overflow-hidden rounded-2xl border border-border bg-surface">
						<View style={{ marginTop: -1 }}>
							<SkeletonRows rows={6} />
						</View>
					</View>
				)
			) : (
				<>
					<View className="h-9 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-2.5">
						<Icon name="solar:magnifer-linear" size={13} color={q.text3} />
						<TextInput
							accessibilityLabel="Search members"
							placeholder="Search by name or email"
							placeholderTextColor={q.text3}
							value={query}
							onChangeText={setQuery}
							autoCapitalize="none"
							autoCorrect={false}
							style={oneLine}
							className="h-full flex-1 font-normal text-sm text-foreground"
						/>
					</View>
					<ScrollView horizontal showsHorizontalScrollIndicator={false}>
						<Seg value={role} options={ROLE_TABS} onPick={setRole} />
					</ScrollView>
					<View className="overflow-hidden rounded-2xl border border-border bg-surface">
						<View style={{ marginTop: -1 }}>
							{!ws ? (
								<SkeletonRows rows={5} avatar />
							) : !members.length && !invites.length ? (
								<Empty
									icon="solar:magnifer-bug-linear"
									title="No results found"
									hint="No members match that search."
								/>
							) : (
								<>
									{members.map((m) => {
										const s = statOf(m.id);
										const last = s?.lastActiveAt;
										const online = isOnline(last);
										return (
											<Pressable
												key={m.id}
												accessibilityRole="link"
												accessibilityLabel={m.name}
												onPress={() =>
													router.push({
														pathname: "/members/[id]",
														params: { id: m.id },
													})
												}
												className="gap-1.5 border-t border-border px-3 py-2.5"
											>
												<View className="flex-row items-center gap-3">
													<Av
														name={m.name}
														image={m.image}
														size={32}
														frame={m.frame}
													/>
													<View className="min-w-0 flex-1">
														<Text
															numberOfLines={1}
															className="font-medium text-sm text-foreground"
														>
															{m.name}
															{m.isMe && (
																<Text style={{ color: q.text3 }}> (you)</Text>
															)}
														</Text>
														<Text
															numberOfLines={1}
															className="font-normal text-xs"
															style={{ color: q.text3 }}
														>
															{m.email}
														</Text>
													</View>
													<MemberRole
														slug={slug ?? ""}
														m={m}
														canAdmin={canAdmin}
													/>
													<MemberActions
														slug={slug ?? ""}
														m={m}
														canAdmin={canAdmin}
														openTasks={s?.openTasks}
													/>
												</View>
												<View className="pl-[44px]">
													{stats ? (
														<Text
															numberOfLines={1}
															className="font-normal text-xs"
															style={{ color: q.text2 }}
														>
															{teamName(s?.teamIds)} ·{" "}
															{count(s?.activeProjects ?? 0, "project")} ·{" "}
															{count(s?.openTasks ?? 0, "task")} ·{" "}
															<Text
																style={{ color: online ? q.green : q.text3 }}
															>
																{online ? "Online" : last ? ago(last) : "—"}
															</Text>
														</Text>
													) : (
														<Skeleton className="my-0.5 h-3 w-48 rounded-md" />
													)}
												</View>
											</Pressable>
										);
									})}
									{invites.map((inv) => (
										<View
											key={inv.id}
											className="gap-2 border-t border-border px-3 py-2.5"
										>
											<View className="flex-row items-center gap-3">
												<View
													className="size-8 items-center justify-center rounded-full"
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
														Invite pending · {ROLE_LABEL[inv.role]}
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
											{ws &&
												slug &&
												can(ws.role, "inviteMembers", ws.settings) && (
													<View className="pl-[44px]">
														<InviteActions slug={slug} id={inv.id} />
													</View>
												)}
										</View>
									))}
								</>
							)}
						</View>
					</View>
				</>
			)}
			{inviting && ws && slug && (
				<InviteSheet
					slug={slug}
					workspace={ws}
					reload={st.reload}
					onClose={() => setInviting(false)}
				/>
			)}
			{newTeam && ws && slug && (
				<TeamSheet
					slug={slug}
					workspace={ws}
					stats={stats ?? []}
					onClose={() => setNewTeam(false)}
				/>
			)}
		</Page>
	);
}
