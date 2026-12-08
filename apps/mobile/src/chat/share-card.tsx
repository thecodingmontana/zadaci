import { Skeleton } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { ChatShare } from "@zadaci/shared/graphql/chat-operations";
import { NOTE_EMBED } from "@zadaci/shared/graphql/note-operations";
import { priority, taskStatus } from "@zadaci/shared/lib/tasks";
import { relDay } from "@zadaci/shared/lib/time";
import { isOverdue } from "@zadaci/shared/lib/view-engine";
import { Icon, type IconName } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { Faces } from "@/tasks/cells";
import { useProjectsData, useTasksData } from "@/workspace/data";
import { ProjectCard } from "@/workspace/project-card";
import { projectColor } from "@/workspace/parts";
import { PrIcon, StatusIcon, useQ } from "@/workspace/task-bits";

// What a message shares, as a card with its details (the website's ItemCard, fuller): a task
// with its status, project, priority, due day and people; a project as the Projects page draws
// it; a note or bookmark by its title. Tasks and projects come from what the phone already holds.

const ICON: Record<ChatShare["kind"], IconName> = {
	task: "solar:checklist-minimalistic-linear",
	project: "solar:folder-linear",
	note: "solar:document-text-linear",
	bookmark: "solar:bookmark-linear",
};

function Card({
	onPress,
	children,
}: {
	onPress?: () => void;
	children: ReactNode;
}) {
	return (
		<Pressable
			accessibilityRole="link"
			disabled={!onPress}
			onPress={onPress}
			className="gap-2 rounded-xl border border-border bg-surface px-3 py-2.5"
			style={{ maxWidth: 420 }}
		>
			{children}
		</Pressable>
	);
}

function TaskCard({ id, open }: { id: string; open: () => void }) {
	const q = useQ();
	const ws = useTasksData(useWorkspace()).data?.workspace;
	const t = ws?.tasks.find((x) => x.id === id);
	if (!ws) return <Skeleton className="h-16 w-64 rounded-xl" />;
	if (!t) return <Fallback s={{ kind: "task", id }} open={open} />;
	const project = ws.projects.find((p) => p.id === t.projectId);
	const people = t.assigneeIds.flatMap((a) =>
		ws.members.filter((m) => m.id === a),
	);
	const over = isOverdue(t);
	return (
		<Card onPress={open}>
			<View className="flex-row items-center gap-2">
				<StatusIcon status={t.status} size={15} />
				<Text
					numberOfLines={2}
					className="min-w-0 flex-1 font-semibold text-sm text-foreground"
				>
					{t.name}
				</Text>
			</View>
			<View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
				{project && (
					<View className="flex-row items-center gap-1.5">
						<View
							className="size-2 rounded-full"
							style={{ backgroundColor: projectColor(project.color) }}
						/>
						<Text
							numberOfLines={1}
							className="font-normal text-xs"
							style={{ color: q.text2, maxWidth: 140 }}
						>
							{project.title}
						</Text>
					</View>
				)}
				<Text className="font-normal text-xs" style={{ color: q.text2 }}>
					{taskStatus(t.status).name}
				</Text>
				{t.priority !== "none" && (
					<View className="flex-row items-center gap-1">
						<PrIcon p={t.priority} size={12} />
						<Text className="font-normal text-xs" style={{ color: q.text2 }}>
							{priority(t.priority).name}
						</Text>
					</View>
				)}
				{t.dueDate && (
					<View className="flex-row items-center gap-1">
						<Icon
							name="solar:calendar-linear"
							size={12}
							color={over ? q.red : q.text2}
						/>
						<Text
							className="font-normal text-xs"
							style={{ color: over ? q.red : q.text2 }}
						>
							{relDay(t.dueDate)}
						</Text>
					</View>
				)}
				<Faces people={people} />
			</View>
		</Card>
	);
}

function ProjectShare({ id, open }: { id: string; open: () => void }) {
	const ws = useProjectsData(useWorkspace()).data?.workspace;
	const p = ws?.projects.find((x) => x.id === id);
	if (!ws) return <Skeleton className="h-32 w-72 rounded-2xl" />;
	if (!p) return <Fallback s={{ kind: "project", id }} open={open} />;
	const s = ws.projectStats.find((x) => x.projectId === id);
	return (
		<View style={{ maxWidth: 420 }}>
			<ProjectCard
				p={p}
				s={s}
				people={(s?.memberIds ?? []).flatMap((m) =>
					ws.members.filter((x) => x.id === m),
				)}
			/>
		</View>
	);
}

/** A note, bookmark, or anything the phone doesn't hold: its title, as the server tells this reader. */
function Fallback({ s, open }: { s: ChatShare; open: () => void }) {
	const q = useQ();
	const slug = useWorkspace();
	const r = useQuery(
		NOTE_EMBED,
		slug ? { slug, kind: s.kind, id: s.id } : null,
	);
	const item = r.data?.noteEmbed;
	if (!r.data && !r.error) return <Skeleton className="h-12 w-56 rounded-xl" />;
	return (
		<Card onPress={item ? open : undefined}>
			<View className="flex-row items-center gap-2">
				{s.kind === "note" && item?.status ? (
					<Text className="text-sm">{item.status}</Text>
				) : (
					<Icon name={ICON[s.kind]} size={15} color={q.text2} />
				)}
				<View className="min-w-0 flex-1">
					<Text
						numberOfLines={1}
						className="font-semibold text-sm text-foreground"
					>
						{item?.title ?? "No access"}
					</Text>
					{!!item?.sub && (
						<Text
							numberOfLines={1}
							className="font-normal text-xs"
							style={{ color: q.text2 }}
						>
							{item.sub}
						</Text>
					)}
				</View>
			</View>
		</Card>
	);
}

export function ShareCard({ s, open }: { s: ChatShare; open: () => void }) {
	return s.kind === "task" ? (
		<TaskCard id={s.id} open={open} />
	) : s.kind === "project" ? (
		<ProjectShare id={s.id} open={open} />
	) : (
		<Fallback s={s} open={open} />
	);
}
