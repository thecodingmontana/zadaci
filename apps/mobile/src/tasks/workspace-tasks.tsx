import * as SecureStore from "expo-secure-store";
import { useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, type IconName } from "@/icons";
import { OVERVIEW } from "@zadaci/shared/graphql/operations";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { useProjectsData } from "@/workspace/data";
import { projectColor } from "@/workspace/parts";
import { PageHead, TopBar } from "@/workspace/shell";
import { useQ } from "@/workspace/task-bits";
import { TaskViewProvider } from "./context";
import { Body, type TaskViewType } from "./project-tasks";

// The workspace's task pages, as the website's (components/tasks/workspace-tasks.tsx): every
// project's tasks as a list, board or table (Tasks), on a calendar, or on a timeline.

export type WorkspaceKind = "tasks" | "calendar" | "timeline";

const HEAD: Record<WorkspaceKind, [string, string]> = {
	tasks: ["Tasks", ""],
	calendar: ["Calendar", "Deadlines and events across every project."],
	timeline: [
		"Timeline",
		"Schedules, dependencies, and milestones across projects.",
	],
};

/** Which layout a page shows, remembered on the phone (the website's per-browser one). */
export function useMode<T extends string>(key: string, modes: T[]) {
	const [mode, setMode] = useState<T>(modes[0] as T);
	const storage = `zadaci.mode.${key}`;
	useEffect(() => {
		SecureStore.getItemAsync(storage)
			.then((m) => m && modes.includes(m as T) && setMode(m as T))
			.catch(() => {});
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- read once per key
	}, [storage]);
	const pick = (m: T) => {
		setMode(m);
		void SecureStore.setItemAsync(storage, m).catch(() => {});
	};
	return [mode, pick] as const;
}

/** The website's .seg: a row of layouts, the open one raised. */
export function Seg<T extends string>({
	value,
	options,
	onPick,
	compact,
}: {
	value: T;
	/** icons only (the website hides the names on a phone) */
	compact?: boolean;
	options: readonly (readonly [T, string, IconName?])[];
	onPick: (v: T) => void;
}) {
	const q = useQ();
	const fg = useThemeColor("foreground");
	return (
		<View
			accessibilityRole="tablist"
			className="flex-row rounded-lg p-0.5"
			style={{ backgroundColor: q.surface2 }}
		>
			{options.map(([k, n, icon]) => {
				const on = k === value;
				return (
					<Pressable
						key={k}
						accessibilityRole="tab"
						accessibilityLabel={n}
						accessibilityState={{ selected: on }}
						onPress={() => onPick(k)}
						className={`h-8 flex-row items-center gap-1.5 rounded-md px-2.5 ${on ? "bg-surface" : ""}`}
					>
						{icon && <Icon name={icon} size={13} color={on ? fg : q.text2} />}
						{!compact && (
							<Text
								className="font-medium text-sm"
								style={{ color: on ? fg : q.text2 }}
							>
								{n}
							</Text>
						)}
					</Pressable>
				);
			})}
		</View>
	);
}

const LAYOUTS = [
	["list", "List", "solar:list-linear"],
	["board", "Board", "hugeicons:kanban"],
	["table", "Table", "solar:table-linear"],
] as const;

export function WorkspaceTasks({ kind }: { kind: WorkspaceKind }) {
	const slug = useWorkspace();
	const pj = useProjectsData(slug);
	const projects = pj.data?.workspace.projects;
	const [mode, setMode] = useMode<"list" | "board" | "table">("tasks", [
		"list",
		"board",
		"table",
	]);
	const [title, fixed] = HEAD[kind];
	const sub =
		kind === "tasks"
			? projects &&
				`Every task across ${projects.length} project${projects.length === 1 ? "" : "s"}.`
			: fixed;
	const type: TaskViewType = kind === "tasks" ? mode : kind;
	const ov = useQuery(OVERVIEW, kind === "timeline" && slug ? { slug } : null);
	const milestones =
		kind === "timeline"
			? (ov.data?.workspace?.projects ?? []).flatMap((p) =>
					p.milestones.map((m) => ({ ...m, color: projectColor(p.color) })),
				)
			: [];
	return (
		<View className="flex-1 bg-background">
			<TopBar title={title} back />
			<View className="px-4 pt-3 pb-1">
				<PageHead title={title} sub={sub || undefined} />
			</View>
			{slug && (
				<TaskViewProvider slug={slug}>
					<Body
						key={type}
						slug={slug}
						type={type}
						milestones={milestones}
						extra={
							kind === "tasks" && (
								<Seg compact value={mode} options={LAYOUTS} onPick={setMode} />
							)
						}
					/>
				</TaskViewProvider>
			)}
		</View>
	);
}
