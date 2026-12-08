import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useEffect } from "react";
import { BackHandler, Pressable, Text, View } from "react-native";
import { SHELL } from "@zadaci/shared/graphql/operations";
import { can, canInvite } from "@zadaci/shared/lib/permissions";
import { Icon, type IconName } from "@/icons";
import { useQuery } from "@/lib/query";
import { useCreateNote } from "@/notes/create";
import { Sheet } from "@/workspace/sheet";
import { useWorkspace } from "@/lib/workspaces";

type Item = {
	icon: IconName;
	title: string;
	desc: string;
	go: () => void;
	external?: boolean;
};

/**
 * The + button's sheet: what you can make in this workspace. Drawn over the tabs, not a screen of
 * its own, so it opens on the tap with nothing to load.
 */
export function CreateSheet({ onClose }: { onClose: () => void }) {
	const accent = useThemeColor("accent");
	const muted = useThemeColor("muted");
	const slug = useWorkspace();
	const createNote = useCreateNote(slug);
	const ws = useQuery(SHELL, slug ? { slug } : null).data?.workspace;
	const editable = ws?.projects.some(
		(p) => p.myAccess === "edit" || p.myAccess === "full",
	);
	useEffect(() => {
		const sub = BackHandler.addEventListener("hardwareBackPress", () => {
			onClose();
			return true;
		});
		return () => sub.remove();
	}, [onClose]);
	const then = (path: "/new-task" | "/new-project" | "/invite") => () => {
		onClose();
		router.push(path);
	};
	const items: Item[] = [
		...(editable
			? [
					{
						icon: "solar:checklist-minimalistic-linear",
						title: "Task",
						desc: "Add a task to a project",
						go: then("/new-task"),
					} as Item,
				]
			: []),
		...(can(ws?.role, "createProjects", ws?.settings)
			? [
					{
						icon: "solar:add-folder-linear",
						title: "Project",
						desc: "Start a project for the team",
						go: then("/new-project"),
					} as Item,
				]
			: []),
		...(canInvite(ws?.role, ws?.settings)
			? [
					{
						icon: "solar:user-plus-linear",
						title: "Invite people",
						desc: "Bring your team into the workspace",
						go: then("/invite"),
					} as Item,
				]
			: []),
		{
			icon: "solar:buildings-2-linear",
			title: "Workspace",
			desc: "Set up a new workspace",
			go: () => {
				onClose();
				router.push("/onboarding");
			},
		},
		{
			icon: "solar:document-text-linear",
			title: "Note",
			desc: "Write a page for the team",
			go: () => {
				onClose();
				void createNote();
			},
		},
		{
			icon: "solar:bookmark-linear",
			title: "Bookmark",
			desc: "Save a link to a collection",
			go: () => {
				onClose();
				router.push({ pathname: "/bookmarks", params: { add: "1" } });
			},
		},
	];
	return (
		<Sheet title="Create" onClose={onClose}>
			<View className="px-4 pb-2">
				{items.map((it, i) => (
					<Pressable
						key={it.title}
						accessibilityRole="button"
						accessibilityHint={it.external ? "Opens on the website" : undefined}
						onPress={it.go}
						className={`flex-row items-center gap-3 py-3 ${i ? "border-t border-border" : ""}`}
					>
						<View
							className="size-10 items-center justify-center rounded-full"
							style={{ backgroundColor: `${accent}22` }}
						>
							<Icon name={it.icon} size={19} color={accent} />
						</View>
						<View className="min-w-0 flex-1">
							<Text className="font-semibold text-sm text-foreground">
								{it.title}
							</Text>
							<Text className="font-normal text-xs text-muted">{it.desc}</Text>
						</View>
						<Icon
							name={
								it.external
									? "solar:arrow-right-up-linear"
									: "solar:alt-arrow-right-linear"
							}
							size={16}
							color={muted}
						/>
					</Pressable>
				))}
			</View>
		</Sheet>
	);
}
