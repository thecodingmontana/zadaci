import { router } from "expo-router";
import { Button, Skeleton, useThemeColor } from "heroui-native";
import { useState } from "react";
import {
	Alert,
	KeyboardAvoidingView,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";
import Animated from "react-native-reanimated";
import { useCollapsingTitle } from "@/workspace/shell";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	TASK_DETAIL,
	type TaskDetail,
	type TaskPatch,
	TOGGLE_TASK_FAVORITE,
	UPDATE_TASK,
} from "@zadaci/shared/graphql/operations";
import { hasRight } from "@zadaci/shared/lib/permissions";
import { ago, daysUntil } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { isOverdue } from "@zadaci/shared/lib/view-engine";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { staleTasks } from "@/lib/db";
import { useQuery } from "@/lib/query";
import { useOwner } from "@/lib/use-data";
import { useWorkspace } from "@/lib/workspaces";
import { DateContent, PickPill, useQ } from "@/workspace/task-bits";
import { Composer, Conversation } from "./task-conversation";
import { Breadcrumb, type TaskCtx, TaskFields } from "./task-fields";
import { TaskMenu } from "./task-menu";
import { openChatFor } from "@/chat/open-for";
import {
	Attachments,
	Description,
	Invoices,
	PullRequests,
	SectionHead,
	Subtasks,
	TitleEdit,
} from "./task-sections";
import { Refresh } from "@/workspace/refresh";
import { celebrate } from "@/lib/looks";

// A task, as the website's task drawer (components/tasks/drawer.tsx) laid out as a page: the
// header, a completed or overdue note, the title, every property, the description, subtasks,
// attachments, pull requests and the conversation, with the comment box above the keyboard.

const SKELETON_PROPS: [IconName, string, number][] = [
	["solar:record-circle-linear", "Status", 70],
	["solar:chart-2-linear", "Priority", 64],
	["solar:user-linear", "Assignee", 110],
	["solar:calendar-linear", "Due date", 56],
	["solar:calendar-add-linear", "Start date", 56],
	["solar:folder-linear", "Project", 100],
	["solar:tag-linear", "Labels", 80],
	["solar:repeat-linear", "Repeat", 96],
	["solar:stopwatch-linear", "Estimate", 40],
	["solar:routing-2-linear", "Blocked by", 48],
];

export function TaskPage({ id }: { id: string }) {
	const slug = useWorkspace();
	const insets = useSafeAreaInsets();
	const q = useQ();
	const head = useCollapsingTitle();
	const accent = useThemeColor("accent");
	const detail = useQuery(TASK_DETAIL, slug ? { slug, id } : null);
	const owner = useOwner();
	const [menu, setMenu] = useState(false);
	const workspace = detail.data?.workspace;
	const t: TaskDetail | null | undefined = workspace?.task;
	const p = workspace?.projects.find((x) => x.id === t?.projectId);
	const editable = hasRight(p?.myAccess ?? null, "edit");

	/** An edit to this task: on screen at once, then every list of tasks catches up. */
	const change: TaskCtx["change"] = (send, edit) =>
		detail.change(
			() =>
				send().then(() => {
					if (owner && slug) void staleTasks(owner, slug);
				}),
			edit &&
				((d) => {
					if (d.workspace?.task) edit(d.workspace.task);
				}),
		);

	async function save(task: { id: string }, patch: TaskPatch) {
		if (!slug || !t) return;
		const open = t.subtaskCount - t.subtaskDone;
		// completing a task with open subtasks asks first, as on the website
		if (
			task.id === t.id &&
			patch.status === "completed" &&
			t.status !== "completed" &&
			open > 0 &&
			!(await new Promise<boolean>((answer) =>
				Alert.alert(
					"Complete this task?",
					`It still has ${open} open subtask${open === 1 ? "" : "s"}.`,
					[
						{ text: "Cancel", style: "cancel", onPress: () => answer(false) },
						{ text: "Complete", onPress: () => answer(true) },
					],
				),
			))
		)
			return;
		// a finished task gets the confetti picked in the coin shop
		if (
			task.id === t.id &&
			patch.status === "completed" &&
			t.status !== "completed" &&
			!t.parentId
		)
			celebrate();
		const { title, ...rest } = patch;
		// one list of people; the single assignee is its first entry
		if (rest.assigneeIds) rest.assigneeId = rest.assigneeIds[0] ?? null;
		await change(
			() =>
				graphql(UPDATE_TASK, {
					slug,
					id: task.id,
					patch: { ...patch, ...rest },
				}),
			(d) => {
				const x =
					d.id === task.id ? d : d.subtasks.find((s) => s.id === task.id);
				if (!x) return;
				Object.assign(x, rest, title !== undefined && { name: title });
				if (x !== d && rest.status !== undefined)
					d.subtaskDone = d.subtasks.filter(
						(s) => s.status === "completed",
					).length;
			},
		).catch((error: Error) =>
			toast.error("Couldn't update the task", { desc: error.message }),
		);
	}

	const ctx: TaskCtx | null =
		slug && t && workspace
			? {
					slug,
					t,
					editable,
					members: workspace.members,
					projects: workspace.projects,
					save,
					change,
					reload: detail.reload,
				}
			: null;
	const done = t?.status === "completed";
	const overBy = t?.dueDate ? -daysUntil(t.dueDate) : 0;
	const iconBtn = (
		icon: IconName,
		label: string,
		onPress: () => void,
		color = q.text2,
	) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			className="size-9 items-center justify-center"
		>
			<Icon name={icon} size={18} color={color} />
		</Pressable>
	);

	return (
		<KeyboardAvoidingView
			className="flex-1 bg-background"
			behavior="padding"
			style={{ paddingTop: insets.top }}
		>
			<View className="flex-row items-center gap-1 border-b border-border px-1.5 pb-1.5">
				{iconBtn("chevronLeft", "Back", () => router.back())}
				{/* the project and key take the room left by the buttons; the project name shortens first */}
				<View className="min-w-0 flex-1 flex-row items-center">
					{/* scrolled past the title: the task's name takes the breadcrumb's place */}
					{ctx && (
						<Animated.Text
							numberOfLines={1}
							pointerEvents="none"
							accessibilityElementsHidden
							importantForAccessibility="no-hide-descendants"
							className="absolute inset-x-1 font-semibold text-[14px] text-foreground"
							style={head.title}
						>
							{ctx.t.name}
						</Animated.Text>
					)}
					{ctx ? (
						<Animated.View
							className="min-w-0 shrink flex-row items-center"
							style={head.heading}
						>
							<View className="min-w-0 shrink">
								<Breadcrumb t={ctx.t} projects={ctx.projects} />
							</View>
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								/
							</Text>
							<Text
								numberOfLines={1}
								className="shrink-0 px-1.5 font-mono text-xs"
								style={{ color: q.text3 }}
							>
								{ctx.t.key}
							</Text>
						</Animated.View>
					) : (
						detail.data === undefined && (
							<Skeleton className="h-5 w-32 rounded-md" />
						)
					)}
				</View>
				{ctx && (
					<>
						{editable && (
							<Button
								size="sm"
								variant={done ? "secondary" : "ghost"}
								onPress={() =>
									save(ctx.t, { status: done ? "todo" : "completed" })
								}
							>
								<Icon
									name={
										done
											? "solar:check-circle-bold"
											: "solar:check-circle-linear"
									}
									size={15}
									color={done ? q.green : q.text2}
								/>
								<Button.Label style={done ? { color: q.green } : undefined}>
									{done ? "Completed" : "Complete"}
								</Button.Label>
							</Button>
						)}
						{iconBtn(
							"solar:chat-round-dots-linear",
							"Chat about this task",
							() =>
								openChatFor({ kind: "task", id: ctx.t.id, title: ctx.t.name }),
						)}
						{iconBtn(
							ctx.t.isFavorite ? "solar:star-bold" : "solar:star-linear",
							ctx.t.isFavorite ? "Unfavorite" : "Favorite",
							() =>
								void change(
									() =>
										graphql(TOGGLE_TASK_FAVORITE, {
											slug: ctx.slug,
											id: ctx.t.id,
										}),
									(d) => {
										d.isFavorite = !d.isFavorite;
									},
								).catch((error: Error) =>
									toast.error("Couldn't update favorites", {
										desc: error.message,
									}),
								),
							ctx.t.isFavorite ? q.amber : q.text2,
						)}
						{/* Copy link lives in the ⋯ menu: the header keeps room for the project name */}
						{iconBtn("solar:menu-dots-bold", "More actions", () =>
							setMenu(true),
						)}
					</>
				)}
			</View>

			<Animated.ScrollView
				onScroll={head.onScroll}
				scrollEventThrottle={16}
				className="flex-1"
				contentContainerClassName="px-4 pt-3 pb-6"
				keyboardShouldPersistTaps="handled"
				refreshControl={
					<Refresh
						refreshing={detail.refreshing}
						onRefresh={detail.refresh}
						tintColor={accent}
						colors={[accent]}
					/>
				}
			>
				{!ctx ? (
					detail.data === undefined && !detail.error ? (
						<TaskSkeleton />
					) : (
						<Text className="font-normal text-sm" style={{ color: q.text3 }}>
							{detail.error ?? "This task doesn't exist or you can't see it."}
						</Text>
					)
				) : (
					<>
						{done ? (
							<Note icon="solar:check-circle-linear" tone={q.green}>
								Completed {ctx.t.completedAt ? ago(ctx.t.completedAt) : ""}.{" "}
								{editable && (
									<Text
										className="font-medium underline"
										onPress={() => save(ctx.t, { status: "todo" })}
									>
										Reopen task
									</Text>
								)}
							</Note>
						) : (
							isOverdue(ctx.t) && (
								<Note icon="solar:alarm-linear" tone={q.red}>
									Overdue by {overBy} day{overBy > 1 ? "s" : ""}.
								</Note>
							)
						)}
						{!done && isOverdue(ctx.t) && editable && (
							<View className="-mt-2 mb-3 flex-row">
								<PickPill
									label="Reschedule"
									width={276}
									pill={
										<Text
											className="font-medium text-sm"
											style={{ color: q.red }}
										>
											Reschedule
										</Text>
									}
									content={(close) => (
										<DateContent
											value={ctx.t.dueDate}
											onPick={(d) => save(ctx.t, { dueDate: d })}
											close={close}
										/>
									)}
								/>
							</View>
						)}
						<TitleEdit {...ctx} />
						<TaskFields {...ctx} />
						<Description {...ctx} />
						{!ctx.t.parentId && <Subtasks {...ctx} />}
						<Attachments {...ctx} />
						<PullRequests t={ctx.t} />
						<Invoices t={ctx.t} />
						<Conversation
							{...ctx}
							activity={workspace?.activity ?? []}
							fullAccess={hasRight(p?.myAccess ?? null, "full")}
						/>
					</>
				)}
			</Animated.ScrollView>

			{ctx && hasRight(p?.myAccess ?? null, "comment") && (
				<View style={{ paddingBottom: insets.bottom + 8 }}>
					<Composer {...ctx} />
				</View>
			)}
			{ctx && menu && (
				<View style={StyleSheet.absoluteFill}>
					<TaskMenu {...ctx} onClose={() => setMenu(false)} />
				</View>
			)}
		</KeyboardAvoidingView>
	);
}

/** The drawer's completed or overdue note. */
function Note({
	icon,
	tone,
	children,
}: {
	icon: IconName;
	tone: string;
	children: React.ReactNode;
}) {
	return (
		<View
			className="mb-3 flex-row items-center gap-2 rounded-xl px-3 py-2.5"
			style={{ backgroundColor: `${tone}1f` }}
		>
			<Icon name={icon} size={15} color={tone} />
			<Text className="flex-1 font-normal text-sm" style={{ color: tone }}>
				{children}
			</Text>
		</View>
	);
}

/** The page's own layout while the task loads: real labels, placeholder values. */
function TaskSkeleton() {
	const q = useQ();
	return (
		<View accessibilityLabel="Loading task" accessibilityRole="progressbar">
			<Skeleton className="h-6 w-3/5 rounded-md" />
			<View className="mt-3">
				{SKELETON_PROPS.map(([icon, label, w]) => (
					<View key={label} className="min-h-10 flex-row items-center gap-2">
						<View className="w-[108px] flex-row items-center gap-1.5">
							<Icon name={icon} size={14} color={q.text3} />
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								{label}
							</Text>
						</View>
						<Skeleton className="h-3 rounded-md" style={{ width: w }} />
					</View>
				))}
			</View>
			<SectionHead title="Description" />
			<View className="gap-2">
				<Skeleton className="h-2.5 w-[92%] rounded-md" />
				<Skeleton className="h-2.5 w-[78%] rounded-md" />
				<Skeleton className="h-2.5 w-[54%] rounded-md" />
			</View>
			<SectionHead title="Subtasks" />
			<View className="gap-2.5">
				<Skeleton className="h-3 w-[70%] rounded-md" />
				<Skeleton className="h-3 w-1/2 rounded-md" />
			</View>
			<SectionHead title="Attachments" />
			<Skeleton className="h-12 w-full rounded-xl" />
		</View>
	);
}
