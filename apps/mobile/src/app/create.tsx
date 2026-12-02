import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SHELL } from "@zadaci/shared/graphql/operations";
import { can, canInvite } from "@zadaci/shared/lib/permissions";
import { Icon, type IconName } from "@/icons";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";

type Item = {
	icon: IconName;
	title: string;
	desc: string;
	go: () => void;
	external?: boolean;
};

/** The + button's sheet: what you can make in this workspace. */
export default function Create() {
	const insets = useSafeAreaInsets();
	const accent = useThemeColor("accent");
	const muted = useThemeColor("muted");
	const foreground = useThemeColor("foreground");
	const slug = useWorkspace();
	const ws = useQuery(SHELL, slug ? { slug } : null).data?.workspace;
	const editable = ws?.projects.some(
		(p) => p.myAccess === "edit" || p.myAccess === "full",
	);
	const then = (path: "/new-task" | "/new-project" | "/invite") => () =>
		router.replace(path);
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
			icon: "solar:document-text-linear",
			title: "Note",
			desc: "Write a page for the team",
			go: () => openOnWebsite(`/w/${slug}/notes`),
			external: true,
		},
		{
			icon: "solar:bookmark-linear",
			title: "Bookmark",
			desc: "Save a link to a collection",
			go: () => openOnWebsite(`/w/${slug}/bookmarks`),
			external: true,
		},
	];
	return (
		<View
			className="bg-background px-5 pt-4"
			style={{ paddingBottom: insets.bottom + 16 }}
		>
			<View className="mb-2 flex-row items-center justify-between">
				<View className="size-9" />
				<Text className="font-semibold text-base text-foreground">Create</Text>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Close"
					onPress={() => router.back()}
					className="size-9 items-center justify-center"
				>
					<Icon name="close" size={20} color={foreground} />
				</Pressable>
			</View>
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
	);
}
