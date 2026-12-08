import { router } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
	NOTES,
	type NoteItem,
	TOGGLE_NOTE_FAVORITE,
} from "@zadaci/shared/graphql/note-operations";
import { SHELL } from "@zadaci/shared/graphql/operations";
import { childrenOf, noteTitle } from "@zadaci/shared/lib/note-tree";
import { can } from "@zadaci/shared/lib/permissions";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { Empty, SkeletonRows } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { useQ } from "@/workspace/task-bits";
import { useCreateNote } from "@/notes/create";

// The website's Notes (its sidebar tree, components/notes/notes-tree.tsx) as a page: pages nest,
// open and close with the chevron, and open in the website's editor (app/notes/[id].tsx).

export default function Notes() {
	const slug = useWorkspace();
	const vars = slug ? { slug } : null;
	const notes = useQuery(NOTES, vars);
	const shell = useQuery(SHELL, vars).data?.workspace;
	const onAccent = useThemeColor("accent-foreground");
	const create = useCreateNote(slug);
	// guests only add pages inside project pages they can edit
	const canAddTop = can(shell?.role, "workspaceContent", shell?.settings);
	const list = notes.data?.notes;
	const tree = useMemo(() => childrenOf(list ?? []), [list]);
	const [open, setOpen] = useState<Record<string, boolean>>({});

	const star = (n: NoteItem) =>
		slug &&
		notes
			.change(
				() => graphql(TOGGLE_NOTE_FAVORITE, { slug, id: n.id }),
				(d) => {
					const x = d.notes.find((y) => y.id === n.id);
					if (x) x.isFavorite = !x.isFavorite;
				},
			)
			.catch((e: Error) =>
				toast.error("Couldn't change the star", { desc: e.message }),
			);

	const rows = (parent: string | null, depth: number): React.ReactNode[] =>
		(tree.get(parent) ?? []).flatMap((n) => [
			<Row
				key={n.id}
				n={n}
				depth={depth}
				hasKids={!!tree.get(n.id)?.length}
				open={!!open[n.id]}
				onToggle={() => setOpen((o) => ({ ...o, [n.id]: !o[n.id] }))}
				onStar={() => void star(n)}
				onAdd={n.canEdit ? () => void create(n.id) : undefined}
			/>,
			...(open[n.id] ? rows(n.id, depth + 1) : []),
		]);

	return (
		<Page
			title="Notes"
			back
			refreshing={notes.refreshing}
			onRefresh={() => void notes.refresh()}
		>
			<PageHead title="Notes" sub="Pages for the team, nested like a wiki.">
				{canAddTop && (
					<View className="flex-row">
						<Button size="sm" onPress={() => void create()}>
							<Icon name="plus" size={16} color={onAccent} />
							<Button.Label>New page</Button.Label>
						</Button>
					</View>
				)}
			</PageHead>
			<View className="overflow-hidden rounded-2xl border border-border bg-surface">
				{!list ? (
					<SkeletonRows rows={5} />
				) : list.length ? (
					<View style={{ marginTop: -1 }}>{rows(null, 0)}</View>
				) : (
					<View style={{ marginTop: -1 }}>
						<Empty
							icon="solar:document-text-linear"
							title="No pages yet"
							hint="Write docs, meeting notes and plans next to your projects."
						/>
					</View>
				)}
			</View>
		</Page>
	);
}

function Row({
	n,
	depth,
	hasKids,
	open,
	onToggle,
	onStar,
	onAdd,
}: {
	n: NoteItem;
	depth: number;
	hasKids: boolean;
	open: boolean;
	onToggle: () => void;
	onStar: () => void;
	onAdd?: () => void;
}) {
	const q = useQ();
	const action = (
		icon: Parameters<typeof Icon>[0]["name"],
		label: string,
		color: string,
		onPress: () => void,
	) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			hitSlop={4}
			className="size-8 items-center justify-center rounded-lg"
		>
			<Icon name={icon} size={17} color={color} />
		</Pressable>
	);
	return (
		<Pressable
			onPress={() => router.push(`/notes/${n.id}`)}
			accessibilityRole="link"
			className="flex-row items-center gap-1 border-t border-border py-1.5 pr-2"
			style={{ paddingLeft: 6 + depth * 18 }}
		>
			{hasKids ? (
				action(
					open ? "solar:alt-arrow-down-linear" : "solar:alt-arrow-right-linear",
					open ? "Close" : "Open",
					q.text3,
					onToggle,
				)
			) : (
				<View className="size-8" />
			)}
			<View className="w-5 items-center">
				{n.icon ? (
					<Text className="text-[15px]">{n.icon}</Text>
				) : (
					<Icon name="solar:document-text-linear" size={17} color={q.text3} />
				)}
			</View>
			<Text
				numberOfLines={1}
				className="ml-1.5 min-w-0 flex-1 font-medium text-[15px] text-foreground"
			>
				{noteTitle(n)}
			</Text>
			{onAdd && action("plus", "Add a page inside", q.text3, onAdd)}
			{action(
				n.isFavorite ? "solar:star-bold" : "solar:star-linear",
				n.isFavorite ? "Unstar" : "Star",
				n.isFavorite ? q.amber : q.text3,
				onStar,
			)}
		</Pressable>
	);
}
