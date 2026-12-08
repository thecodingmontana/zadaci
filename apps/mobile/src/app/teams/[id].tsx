import { router, useLocalSearchParams } from "expo-router";
import { Button, Skeleton } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { MEMBER_STATS, SETTINGS } from "@zadaci/shared/graphql/operations";
import { can, canInvite } from "@zadaci/shared/lib/permissions";
import { ROLE_LABEL } from "@zadaci/shared/lib/preferences";
import { Icon, iconOf } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { InviteSheet } from "@/settings/workspace-group";
import { TeamSheet } from "@/teams/parts";
import { useProjectsData } from "@/workspace/data";
import {
	Empty,
	projectColor,
	SkeletonRows,
	useProjectStatus,
} from "@/workspace/parts";
import { Page } from "@/workspace/shell";
import { Av, useQ } from "@/workspace/task-bits";

// A team's page, as the website's (routes/_authed/w/$slug/teams.$teamId.tsx): its projects and
// members, with Edit team (the team sheet, where people are added and removed).

function Panel({
	title,
	n,
	children,
}: {
	title: string;
	n?: number;
	children: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="overflow-hidden rounded-2xl border border-border bg-surface">
			<View className="flex-row items-center justify-between px-4 pt-3 pb-2">
				<Text className="font-semibold text-[14px] text-foreground">
					{title}
				</Text>
				{n !== undefined && (
					<Text className="font-normal text-xs" style={{ color: q.text3 }}>
						{n}
					</Text>
				)}
			</View>
			{children}
		</View>
	);
}

export default function Team() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const slug = useWorkspace();
	const q = useQ();
	const statusOf = useProjectStatus();
	const vars = slug ? { slug } : null;
	const st = useQuery(SETTINGS, vars);
	const ms = useQuery(MEMBER_STATS, vars);
	const pj = useProjectsData(slug);
	const [editing, setEditing] = useState(false);
	const [inviting, setInviting] = useState(false);
	const ws = st.data?.workspace;
	const team = ws?.teams.find((t) => t.id === id);
	const stats = ms.data?.workspace?.memberStats;
	const members = stats
		? (ws?.members ?? []).filter((m) =>
				stats.find((s) => s.memberId === m.id)?.teamIds.includes(id),
			)
		: undefined;
	const projects = pj.data?.workspace.projects.filter((p) => p.teamId === id);
	const canAdmin = !!ws && can(ws.role, "manageTeams", ws.settings);
	const mayInvite = !!ws && canInvite(ws.role, ws.settings);
	const c = projectColor(team?.color ?? "teal");

	return (
		<Page
			title={team?.name}
			back
			refreshing={st.refreshing || ms.refreshing || pj.refreshing}
			onRefresh={() =>
				void Promise.all([st.refresh(), ms.refresh(), pj.refresh()])
			}
		>
			{ws && !team ? (
				<Empty
					icon="solar:users-group-rounded-linear"
					title="Team not found"
					hint="It may have been deleted."
				/>
			) : (
				<>
					<View className="flex-row items-center gap-3">
						{team ? (
							<View
								className="size-10 items-center justify-center rounded-xl"
								style={{ backgroundColor: `${c}22` }}
							>
								<Icon
									name={iconOf(
										team.icon ?? "icon-[solar--users-group-rounded-linear]",
									)}
									size={18}
									color={c}
								/>
							</View>
						) : (
							<Skeleton className="size-10 rounded-xl" />
						)}
						<View className="min-w-0 flex-1 gap-0.5">
							{team ? (
								<>
									<Text
										className="font-semibold text-[20px] text-foreground"
										style={{ letterSpacing: -0.3 }}
									>
										{team.name}
									</Text>
									<Text
										className="font-normal text-[14px] leading-5"
										style={{ color: q.text2 }}
									>
										{team.description || "No description yet."}
									</Text>
								</>
							) : (
								<>
									<Skeleton className="h-6 w-36 rounded-md" />
									<Skeleton className="h-3.5 w-52 rounded-md" />
								</>
							)}
						</View>
					</View>
					{(canAdmin || mayInvite) && (
						<View className="flex-row flex-wrap gap-2">
							{canAdmin && (
								<Button
									size="sm"
									variant="outline"
									isDisabled={!team || !stats}
									onPress={() => setEditing(true)}
								>
									<Icon name="solar:pen-linear" size={14} color={q.text2} />
									<Button.Label>Edit team</Button.Label>
								</Button>
							)}
							{mayInvite && (
								<Button
									size="sm"
									variant="outline"
									onPress={() => setInviting(true)}
								>
									<Icon
										name="solar:user-plus-linear"
										size={14}
										color={q.text2}
									/>
									<Button.Label>Invite to workspace</Button.Label>
								</Button>
							)}
						</View>
					)}

					<Panel title="Projects" n={projects?.length}>
						{!projects ? (
							<SkeletonRows rows={2} />
						) : projects.length ? (
							projects.map((p) => (
								<Pressable
									key={p.id}
									accessibilityRole="link"
									onPress={() =>
										router.push({ pathname: "/p/[id]", params: { id: p.id } })
									}
									className="min-h-11 flex-row items-center gap-2.5 border-t border-border px-4 py-2"
								>
									<View
										className="size-6 items-center justify-center rounded-md"
										style={{ backgroundColor: `${projectColor(p.color)}22` }}
									>
										<Icon
											name={iconOf(p.icon ?? "icon-[solar--folder-linear]")}
											size={12}
											color={projectColor(p.color)}
										/>
									</View>
									<Text
										numberOfLines={1}
										className="min-w-0 flex-1 font-normal text-sm text-foreground"
									>
										{p.title}
									</Text>
									<Text
										className="font-normal text-xs"
										style={{ color: q.text3 }}
									>
										{statusOf(p.status).name}
									</Text>
								</Pressable>
							))
						) : (
							<Text
								className="border-t border-border px-4 py-3 font-normal text-sm"
								style={{ color: q.text3 }}
							>
								No projects
							</Text>
						)}
					</Panel>

					<Panel title="Members" n={members?.length}>
						{!members ? (
							<SkeletonRows rows={3} avatar />
						) : members.length ? (
							members.map((m) => (
								<Pressable
									key={m.id}
									accessibilityRole="link"
									onPress={() =>
										router.push({
											pathname: "/members/[id]",
											params: { id: m.id },
										})
									}
									className="min-h-12 flex-row items-center gap-3 border-t border-border px-4 py-2"
								>
									<Av name={m.name} image={m.image} size={28} />
									<View className="min-w-0 flex-1">
										<Text
											numberOfLines={1}
											className="font-medium text-sm text-foreground"
										>
											{m.name}
										</Text>
										{m.title && (
											<Text
												numberOfLines={1}
												className="font-normal text-xs"
												style={{ color: q.text3 }}
											>
												{m.title}
											</Text>
										)}
									</View>
									<View className="rounded-md border border-border px-1.5 py-0.5">
										<Text
											className="font-medium text-xs"
											style={{ color: q.text2 }}
										>
											{ROLE_LABEL[m.role]}
										</Text>
									</View>
								</Pressable>
							))
						) : (
							<Text
								className="border-t border-border px-4 py-3 font-normal text-sm"
								style={{ color: q.text3 }}
							>
								No members yet
							</Text>
						)}
					</Panel>
				</>
			)}
			{editing && ws && team && slug && stats && (
				<TeamSheet
					slug={slug}
					workspace={ws}
					stats={stats}
					team={team}
					onClose={() => setEditing(false)}
				/>
			)}
			{inviting && ws && slug && (
				<InviteSheet
					slug={slug}
					workspace={ws}
					reload={st.reload}
					onClose={() => setInviting(false)}
				/>
			)}
		</Page>
	);
}
