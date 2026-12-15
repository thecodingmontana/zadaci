import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Skeleton } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
	ACTIVITY,
	MEMBER_PROFILE,
	MEMBER_STATS,
	SETTINGS,
} from "@zadaci/shared/graphql/operations";
import { can } from "@zadaci/shared/lib/permissions";
import { ROLE_LABEL } from "@zadaci/shared/lib/preferences";
import { isClosed } from "@zadaci/shared/lib/tasks";
import { ago, fmtDay } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { isOverdue } from "@zadaci/shared/lib/view-engine";
import { Icon, iconOf } from "@/icons";
import { useQuery } from "@/lib/query";
import { MemberBadges, MemberLevel } from "@/workspace/badges";
import { useWorkspace } from "@/lib/workspaces";
import { ActivityLine } from "@/project/activity";
import { MemberActions } from "@/settings/workspace-group";
import { openTask } from "@/tasks/context";
import { Seg } from "@/tasks/workspace-tasks";
import { isOnline } from "@/teams/parts";
import { Empty, projectColor, SkeletonRows } from "@/workspace/parts";
import { Page } from "@/workspace/shell";
import { Av, StatusIcon, useQ } from "@/workspace/task-bits";

// A person's page, as the website's (routes/_authed/w/$slug/members.$memberId.tsx): who they are,
// their numbers, their tasks, active projects and recent activity.

function Panel({ title, children }: { title: string; children: ReactNode }) {
	return (
		<View className="overflow-hidden rounded-2xl border border-border bg-surface">
			<Text className="px-4 pt-3 pb-2 font-semibold text-[14px] text-foreground">
				{title}
			</Text>
			{children}
		</View>
	);
}

export default function Member() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const slug = useWorkspace();
	const q = useQ();
	const vars = slug ? { slug } : null;
	const st = useQuery(SETTINGS, vars);
	const ms = useQuery(MEMBER_STATS, vars);
	const pr = useQuery(MEMBER_PROFILE, slug ? { slug, memberId: id } : null);
	const ws = st.data?.workspace;
	const m = ws?.members.find((x) => x.id === id);
	// recent activity is filtered by the person's user id
	const ac = useQuery(
		ACTIVITY,
		slug && m ? { slug, filter: "all", actorId: m.userId } : null,
	);
	const [tab, setTab] = useState<"assigned" | "completed">("assigned");

	const stat = ms.data?.workspace?.memberStats.find((s) => s.memberId === id);
	const team = ws?.teams.find((t) => t.id === stat?.teamIds[0]);
	const profile = pr.data?.workspace?.memberProfile;
	const tasks = profile?.tasks ?? [];
	const open = tasks.filter((t) => !isClosed(t.status));
	const done = tasks.filter((t) => isClosed(t.status));
	const overdue = open.filter((t) => isOverdue(t)).length;
	const projects = profile?.projects ?? [];
	const acts = ac.data?.workspace?.activity.slice(0, 8);
	const last = stat?.lastActiveAt;
	const online = isOnline(last);
	const list = tab === "assigned" ? open : done;
	const gone = !!ws && !m;

	const line = (icon: Parameters<typeof Icon>[0]["name"], text: string) => (
		<View className="flex-row items-center gap-1.5">
			<Icon name={icon} size={13} color={q.text3} />
			<Text
				numberOfLines={1}
				selectable
				className="shrink font-normal text-[12.5px]"
				style={{ color: q.text3 }}
			>
				{text}
			</Text>
		</View>
	);
	const number = (label: string, value: number, red?: boolean) => (
		<View className="flex-1 gap-1 p-4">
			<Text className="font-normal text-sm" style={{ color: q.text2 }}>
				{label}
			</Text>
			{profile ? (
				<Text
					className="font-semibold text-2xl text-foreground"
					style={red ? { color: q.red } : undefined}
				>
					{value}
				</Text>
			) : (
				<Skeleton className="my-1 h-6 w-10 rounded-md" />
			)}
		</View>
	);

	return (
		<Page
			title={m?.name}
			back
			refreshing={st.refreshing || ms.refreshing || pr.refreshing}
			onRefresh={() =>
				void Promise.all([
					st.refresh(),
					ms.refresh(),
					pr.refresh(),
					ac.refresh(),
				])
			}
		>
			{gone ? (
				<Empty
					icon="solar:user-linear"
					title="Not in this workspace"
					hint="This person isn't a member of this workspace any more."
				/>
			) : (
				<>
					<View className="flex-row items-start gap-4">
						{m ? (
							<View>
								<Av name={m.name} image={m.image} size={56} frame={m.frame} />
								{online && (
									<View
										className="absolute right-0 bottom-0 size-3.5 rounded-full border-2 border-background"
										style={{ backgroundColor: q.green }}
									/>
								)}
							</View>
						) : (
							<Skeleton className="size-14 rounded-full" />
						)}
						<View className="min-w-0 flex-1 gap-1">
							{m ? (
								<>
									<View className="flex-row flex-wrap items-center gap-2">
										<Text
											className="font-semibold text-[20px] text-foreground"
											style={{ letterSpacing: -0.3 }}
										>
											{m.name}
										</Text>
										<View className="flex-row items-center gap-1 rounded-md border border-border px-1.5 py-0.5">
											{m.role === "owner" && (
												<Icon
													name="solar:crown-linear"
													size={11}
													color={q.text2}
												/>
											)}
											<Text
												className="font-medium text-xs"
												style={{ color: q.text2 }}
											>
												{ROLE_LABEL[m.role]}
											</Text>
										</View>
									</View>
									{stat || !ms.data ? (
										<Text
											className="font-normal text-sm"
											style={{ color: q.text2 }}
										>
											{[m.title, team?.name ?? (ms.data ? "No team" : "")]
												.filter(Boolean)
												.join(" · ")}
										</Text>
									) : null}
									<View className="mt-1 gap-1">
										{line("solar:letter-linear", m.email)}
										{m.tz && line("solar:map-point-linear", m.tz)}
										{ms.data &&
											line(
												"solar:clock-circle-linear",
												!last
													? "Never signed in"
													: online
														? "Online now"
														: `Active ${ago(last)}`,
											)}
									</View>
								</>
							) : (
								<>
									<Skeleton className="h-6 w-40 rounded-md" />
									<Skeleton className="h-3.5 w-28 rounded-md" />
									<Skeleton className="h-3 w-48 rounded-md" />
								</>
							)}
						</View>
					</View>
					<View className="flex-row items-center gap-2">
						<Button
							size="sm"
							variant="outline"
							isDisabled={!m}
							onPress={() =>
								m &&
								void toast.promise(Clipboard.setStringAsync(m.email), {
									loading: "Copying email…",
									success: "Email copied",
									error: "Couldn't copy the email",
								})
							}
						>
							<Icon name="solar:copy-linear" size={14} color={q.text2} />
							<Button.Label>Copy email</Button.Label>
						</Button>
						{m && ws && slug && (
							<MemberActions
								slug={slug}
								m={m}
								canAdmin={can(ws.role, "manageRoles", ws.settings)}
								openTasks={open.length}
							/>
						)}
					</View>

					<MemberLevel slug={slug} memberId={id} />
					<MemberBadges slug={slug} memberId={id} />
					{m?.isMe &&
						(ws?.settings.streaks ||
							ws?.settings.xp ||
							ws?.settings.badges) && (
							<Button
								size="sm"
								variant="secondary"
								className="self-start"
								onPress={() => router.push("/progress")}
							>
								<Icon name="solar:cup-star-linear" size={15} color={q.text2} />
								<Button.Label>Your progress</Button.Label>
							</Button>
						)}

					<View className="overflow-hidden rounded-2xl border border-border bg-surface">
						<View className="flex-row border-b border-border">
							{number("Active projects", projects.length)}
							<View className="w-px bg-border" />
							{number("Assigned tasks", open.length)}
						</View>
						<View className="flex-row">
							{number("Completed tasks", done.length)}
							<View className="w-px bg-border" />
							{number("Overdue", overdue, overdue > 0)}
						</View>
					</View>

					<View className="overflow-hidden rounded-2xl border border-border bg-surface">
						<View className="px-3 pt-3 pb-2">
							<Seg
								value={tab}
								options={[
									["assigned", `Assigned · ${open.length}`],
									["completed", `Completed · ${done.length}`],
								]}
								onPick={setTab}
							/>
						</View>
						{!profile ? (
							<SkeletonRows rows={4} />
						) : list.length ? (
							list.map((t) => {
								const late = isOverdue(t);
								return (
									<Pressable
										key={t.id}
										accessibilityRole="link"
										accessibilityLabel={t.name}
										onPress={() => openTask(t.id)}
										className="min-h-12 flex-row items-center gap-2.5 border-t border-border px-4 py-2.5"
									>
										<StatusIcon status={t.status} />
										<View className="min-w-0 flex-1 gap-0.5">
											<Text
												numberOfLines={1}
												className="font-normal text-sm text-foreground"
												style={
													isClosed(t.status)
														? {
																textDecorationLine: "line-through",
																color: q.text3,
															}
														: undefined
												}
											>
												{t.name}
											</Text>
											<View className="flex-row items-center gap-1.5">
												<View
													className="size-1.5 rounded-full"
													style={{
														backgroundColor: projectColor(t.projectColor),
													}}
												/>
												<Text
													numberOfLines={1}
													className="shrink font-normal text-xs"
													style={{ color: q.text3 }}
												>
													{t.projectTitle}
												</Text>
											</View>
										</View>
										{t.dueDate && (
											<Text
												className="font-normal text-xs"
												style={{ color: late ? q.red : q.text3 }}
											>
												{fmtDay(t.dueDate)}
											</Text>
										)}
									</Pressable>
								);
							})
						) : (
							<Empty
								icon="solar:checklist-minimalistic-linear"
								title="No tasks here"
								hint="Nothing to show in this list."
							/>
						)}
					</View>

					<Panel title="Active projects">
						{!profile ? (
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
										Member
									</Text>
								</Pressable>
							))
						) : (
							<Text
								className="border-t border-border px-4 py-3 font-normal text-sm"
								style={{ color: q.text3 }}
							>
								No active projects
							</Text>
						)}
					</Panel>

					<Panel title="Recent activity">
						<View className="border-t border-border px-4 py-1">
							{!acts ? (
								<View className="-mx-4 -mb-1" style={{ marginTop: -5 }}>
									<SkeletonRows rows={4} avatar />
								</View>
							) : acts.length ? (
								acts.map((a) => <ActivityLine key={a.id} a={a} />)
							) : (
								<Text
									className="py-2 font-normal text-sm"
									style={{ color: q.text3 }}
								>
									No recent activity
								</Text>
							)}
						</View>
					</Panel>
				</>
			)}
		</Page>
	);
}
