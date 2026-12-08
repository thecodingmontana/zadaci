import { useLocalSearchParams } from "expo-router";
import { Button, Skeleton, useThemeColor } from "heroui-native";
import { type ReactNode, useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import {
	BOOKMARK_COLLECTIONS,
	BOOKMARKS,
	type BookmarkItem,
	type BookmarkKind,
} from "@zadaci/shared/graphql/bookmark-operations";
import { SHELL } from "@zadaci/shared/graphql/operations";
import { can } from "@zadaci/shared/lib/permissions";
import { BookmarkSheet } from "@/bookmarks/bookmark-sheet";
import { BookmarkCard, BookmarkRow, KINDS } from "@/bookmarks/card";
import {
	CollectionMenu,
	CollectionSheet,
	useCanCreateCollection,
} from "@/bookmarks/collections";
import { Icon, type IconName } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { Seg, useMode } from "@/tasks/workspace-tasks";
import { Empty, SkeletonCards, SkeletonRows } from "@/workspace/parts";
import { Page } from "@/workspace/shell";
import { oneLine, PickPill, useQ } from "@/workspace/task-bits";

// The website's Bookmarks page (routes/_authed/w/$slug/bookmarks.tsx): every saved link the viewer
// can see, narrowed by collection, type, tags, favorites and search, as cards or a list.
// `/bookmarks?c=<collection id>` (or `c=unsorted`) opens on one collection.

const SORTS = [
	["newest", "Newest added"],
	["oldest", "Oldest added"],
	["az", "Name (A–Z)"],
	["za", "Name (Z–A)"],
] as const;
type Sort = (typeof SORTS)[number][0];
const LAYOUTS = [
	["grid", "Grid", "solar:widget-linear"],
	["list", "List", "solar:list-linear"],
] as const;
const UNSORTED = "unsorted";
const NEW_COLLECTION = "__new";
// "Design" and "design" are one tag
const sameTag = (t: string) => t.toLowerCase();
const hasTag = (tags: string[], t: string) =>
	tags.some((x) => sameTag(x) === sameTag(t));

export default function Bookmarks() {
	const slug = useWorkspace();
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const params = useLocalSearchParams<{ c?: string; add?: string }>();
	const vars = slug ? { slug } : null;
	const marks = useQuery(BOOKMARKS, vars);
	const cols = useQuery(BOOKMARK_COLLECTIONS, vars);
	const shell = useQuery(SHELL, vars).data?.workspace;
	const canCreateCollection = useCanCreateCollection(slug);
	const [c, setC] = useState(params.c || undefined);
	const [query, setQuery] = useState("");
	const [kind, setKind] = useState<BookmarkKind>();
	const [tags, setTags] = useState<string[]>([]);
	const [fav, setFav] = useState(false);
	const [archived, setArchived] = useState(false);
	const [sort, setSort] = useState<Sort>("newest");
	const [view, setView] = useMode<"grid" | "list">("bookmarks", [
		"grid",
		"list",
	]);
	// `?add=1` (the Create sheet) opens on the Add bookmark form
	const [form, setForm] = useState<{ bookmark?: BookmarkItem } | undefined>(
		params.add ? {} : undefined,
	);
	const [creatingCollection, setCreatingCollection] = useState(false);

	const all = marks.data?.bookmarks;
	const collections = cols.data?.bookmarkCollections ?? [];
	const collection = collections.find((x) => x.id === c);
	// guests only work inside projects: no unsorted links or open collections
	const isGuest =
		!!shell && !can(shell.role, "workspaceContent", shell.settings);

	const inPlace = useMemo(
		() =>
			(all ?? []).filter(
				(b) =>
					!b.archivedAt === !archived &&
					(!c ||
						(c === UNSORTED
							? !b.collectionIds.length
							: b.collectionIds.includes(c))),
			),
		[all, c, archived],
	);
	// every tag once, whatever its case (first spelling wins), most used first
	const allTags = useMemo(() => {
		const counts = new Map<string, { name: string; n: number }>();
		for (const b of all ?? [])
			for (const t of b.tags) {
				const seen = counts.get(sameTag(t));
				counts.set(sameTag(t), {
					name: seen?.name ?? t,
					n: (seen?.n ?? 0) + 1,
				});
			}
		return [...counts.values()].sort((a, b) => b.n - a.n).map((e) => e.name);
	}, [all]);
	const placeTags = allTags.filter((t) =>
		inPlace.some((b) => hasTag(b.tags, t)),
	);

	const qq = query.trim().toLowerCase();
	const shown = inPlace
		.filter(
			(b) =>
				(!kind || b.kind === kind) &&
				(!fav || b.isFavorite) &&
				(!tags.length || tags.some((t) => hasTag(b.tags, t))) &&
				(!qq ||
					[b.title, b.description, b.url, b.site, ...b.tags].some((v) =>
						v?.toLowerCase().includes(qq),
					)),
		)
		.sort((a, b) =>
			sort === "az" || sort === "za"
				? a.title.localeCompare(b.title) * (sort === "az" ? 1 : -1)
				: (a.createdAt < b.createdAt ? -1 : 1) * (sort === "oldest" ? 1 : -1),
		);

	const filtered = !!(kind || fav || tags.length || qq);
	const clear = () => {
		setQuery("");
		setKind(undefined);
		setTags([]);
		setFav(false);
	};
	const toggleTag = (t: string) =>
		setTags(
			hasTag(tags, t)
				? tags.filter((x) => sameTag(x) !== sameTag(t))
				: [...tags, t],
		);
	const canAdd = !isGuest || collections.some((x) => x.canEdit);
	const add = () => setForm({});
	const cardProps = {
		slug: slug ?? "",
		collections,
		onEdit: (bookmark: BookmarkItem) => setForm({ bookmark }),
	};
	// a collection's name is the server's; it waits, the rest of the page doesn't
	const naming = !!c && c !== UNSORTED && !cols.data;
	const title = collection
		? collection.name
		: c === UNSORTED
			? "Unsorted"
			: "Bookmarks";
	const filterCount = (kind ? 1 : 0) + (fav ? 1 : 0) + tags.length;
	const glyph = (name: IconName) => (
		<Icon name={name} size={14} color={q.text2} />
	);
	const pill = (text: string, extra?: ReactNode) => (
		<>
			<Text
				numberOfLines={1}
				className="max-w-[160px] font-normal text-sm text-foreground"
			>
				{text}
			</Text>
			{extra}
			<Icon name="solar:alt-arrow-down-linear" size={12} color={q.text2} />
		</>
	);
	const pillClass =
		"h-9 flex-row items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5";

	let body: ReactNode;
	if (!all || (c && c !== UNSORTED && !cols.data))
		body =
			marks.error && !all ? (
				<Text className="font-normal text-sm text-danger">{marks.error}</Text>
			) : view === "list" ? (
				<View className="overflow-hidden rounded-2xl border border-border bg-surface">
					<SkeletonRows rows={5} />
				</View>
			) : (
				<SkeletonCards />
			);
	else if (c && c !== UNSORTED && !collection)
		body = (
			<Nothing
				icon="solar:folder-error-linear"
				title="This collection isn't here"
				hint="It was deleted, or it isn't shared with you."
				action={["All bookmarks", () => setC(undefined)]}
			/>
		);
	else if (!inPlace.length)
		body = archived ? (
			<Nothing
				icon="solar:archive-linear"
				title="Nothing archived"
				hint="Bookmarks you archive wait here, out of the way."
			/>
		) : (
			<Nothing
				icon="solar:bookmark-linear"
				title={collection ? "No bookmarks here yet" : "No bookmarks yet"}
				hint="Save links to articles, documents and videos so the team can find them again."
				action={canAdd ? ["Add bookmark", add] : undefined}
				primary
			/>
		);
	else if (!shown.length)
		body = (
			<Nothing
				icon="solar:magnifer-bug-linear"
				title="No results found"
				hint="No bookmarks match your search or filters."
				action={["Clear filters", clear]}
			/>
		);
	else if (view === "list")
		body = (
			<View className="overflow-hidden rounded-2xl border border-border bg-surface">
				{shown.map((b, i) => (
					<View key={b.id} style={i ? undefined : { marginTop: -1 }}>
						<BookmarkRow b={b} {...cardProps} />
					</View>
				))}
			</View>
		);
	else
		body = (
			// two cards a row, as on the website at phone width
			<View className="gap-3">
				{Array.from({ length: Math.ceil(shown.length / 2) }, (_, r) => (
					<View key={shown[r * 2].id} className="flex-row gap-3">
						{shown.slice(r * 2, r * 2 + 2).map((b) => (
							<View key={b.id} className="flex-1">
								<BookmarkCard b={b} {...cardProps} />
							</View>
						))}
						{r * 2 + 1 === shown.length && <View className="flex-1" />}
					</View>
				))}
			</View>
		);

	return (
		<Page
			title={title}
			back
			refreshing={marks.refreshing}
			onRefresh={() => {
				void cols.refresh();
				void marks.refresh();
			}}
		>
			<View className="gap-3">
				<View className="gap-1">
					<View className="flex-row items-center gap-2">
						{naming ? (
							<Skeleton className="h-6 w-40 rounded-md" />
						) : (
							<>
								{collection?.icon && (
									<Text className="text-[18px] text-foreground">
										{collection.icon}
									</Text>
								)}
								<Text
									numberOfLines={1}
									className="shrink font-semibold text-[20px] text-foreground"
									style={{ letterSpacing: -0.3 }}
								>
									{title}
								</Text>
								{collection?.isPrivate && (
									<View accessibilityLabel="Private collection">
										<Icon
											name="solar:lock-keyhole-linear"
											size={15}
											color={q.text3}
										/>
									</View>
								)}
							</>
						)}
					</View>
					{all ? (
						<Text className="font-normal text-[14px] leading-5 text-muted">
							{shown.length} {shown.length === 1 ? "bookmark" : "bookmarks"}
							{archived && " archived"}
						</Text>
					) : (
						<Skeleton className="mt-1 h-3.5 w-24 rounded-md" />
					)}
				</View>
				<View className="flex-row items-center gap-2">
					{collection && slug && (
						<CollectionMenu
							slug={slug}
							collection={collection}
							onDeleted={() => {
								setC(undefined);
								void marks.reload();
							}}
						/>
					)}
					{canAdd && (
						<Button size="sm" onPress={add}>
							<Icon name="hugeicons:plus-sign" size={14} color={onAccent} />
							<Button.Label>Add bookmark</Button.Label>
						</Button>
					)}
				</View>
			</View>

			<View className="gap-2">
				<View className="h-9 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-2.5">
					<Icon name="solar:magnifer-linear" size={13} color={q.text3} />
					<TextInput
						accessibilityLabel="Search bookmarks"
						placeholder="Search bookmarks"
						placeholderTextColor={q.text3}
						value={query}
						onChangeText={setQuery}
						autoCapitalize="none"
						style={oneLine}
						className="h-full flex-1 font-normal text-sm text-foreground"
					/>
				</View>
				<View className="flex-row flex-wrap items-center gap-2">
					<PickPill
						label="Collection"
						className={pillClass}
						width={260}
						pill={pill(
							collection
								? `${collection.icon ? `${collection.icon} ` : ""}${collection.name}`
								: c === UNSORTED
									? "Unsorted"
									: "All bookmarks",
						)}
						items={[
							{ id: "", name: "All bookmarks", on: !c },
							...(isGuest
								? []
								: [{ id: UNSORTED, name: "Unsorted", on: c === UNSORTED }]),
							...collections.map((x) => ({
								id: x.id,
								name: `${x.icon ? `${x.icon} ` : ""}${x.name}`,
								on: x.id === c,
							})),
							...(canCreateCollection
								? [
										{
											id: NEW_COLLECTION,
											name: "New collection",
											separator: true,
											icon: glyph("solar:folder-with-files-linear"),
										},
									]
								: []),
						]}
						onPick={(id) =>
							id === NEW_COLLECTION
								? setCreatingCollection(true)
								: setC(id || undefined)
						}
					/>
					<PickPill
						label="Filter"
						className={pillClass}
						multi
						width={240}
						pill={
							<>
								<Icon name="solar:filter-linear" size={13} color={q.text2} />
								<Text className="font-normal text-sm text-foreground">
									Filter
								</Text>
								{filterCount > 0 && (
									<View
										className="min-w-4 items-center rounded-full px-1"
										style={{ backgroundColor: accent }}
									>
										<Text
											className="font-semibold text-[11px]"
											style={{ color: onAccent }}
										>
											{filterCount}
										</Text>
									</View>
								)}
							</>
						}
						heading="Type"
						items={[
							...(Object.keys(KINDS) as BookmarkKind[]).map((k) => ({
								id: `kind:${k}`,
								name: KINDS[k].label,
								icon: glyph(KINDS[k].icon),
								on: kind === k,
							})),
							{
								id: "fav",
								name: "Favorites only",
								icon: glyph("solar:star-linear"),
								on: fav,
								separator: true,
							},
							{
								id: "archived",
								name: "Show archived",
								icon: glyph("solar:archive-linear"),
								on: archived,
							},
							...placeTags.map((t, i) => ({
								id: `tag:${t}`,
								name: `#${t}`,
								on: hasTag(tags, t),
								separator: i === 0,
							})),
						]}
						onPick={(id) => {
							if (id === "fav") setFav(!fav);
							else if (id === "archived") setArchived(!archived);
							else if (id.startsWith("kind:")) {
								const k = id.slice(5) as BookmarkKind;
								setKind(kind === k ? undefined : k);
							} else if (id.startsWith("tag:")) toggleTag(id.slice(4));
						}}
					/>
					<PickPill
						label="Sort"
						className={pillClass}
						width={200}
						pill={pill(SORTS.find(([k]) => k === sort)?.[1] ?? "")}
						items={SORTS.map(([k, n]) => ({ id: k, name: n, on: sort === k }))}
						onPick={(id) => setSort(id as Sort)}
					/>
					<View className="flex-1" />
					<Seg compact value={view} options={LAYOUTS} onPick={setView} />
				</View>
				{(filtered || archived) && (
					<View className="flex-row flex-wrap items-center gap-1.5">
						{archived && (
							<Chip label="Archived" onRemove={() => setArchived(false)} />
						)}
						{kind && (
							<Chip
								label={KINDS[kind].label}
								onRemove={() => setKind(undefined)}
							/>
						)}
						{fav && <Chip label="Favorites" onRemove={() => setFav(false)} />}
						{tags.map((t) => (
							<Chip key={t} label={`#${t}`} onRemove={() => toggleTag(t)} />
						))}
						{filtered && (
							<Button size="sm" variant="ghost" onPress={clear}>
								<Button.Label>Clear filters</Button.Label>
							</Button>
						)}
					</View>
				)}
			</View>

			{body}

			{form && slug && (
				<BookmarkSheet
					slug={slug}
					bookmark={form.bookmark}
					collections={collections}
					collectionId={collection?.id}
					allTags={allTags}
					onClose={() => setForm(undefined)}
				/>
			)}
			{creatingCollection && slug && (
				<CollectionSheet
					slug={slug}
					onClose={() => setCreatingCollection(false)}
					onCreated={(x) => setC(x.id)}
				/>
			)}
		</Page>
	);
}

/** A filter that's on, with an ✕ to take it off. */
function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
	const q = useQ();
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`Remove filter ${label}`}
			onPress={onRemove}
			className="h-7 flex-row items-center gap-1 rounded-md border border-border px-2"
			style={{ backgroundColor: q.surface2 }}
		>
			<Text className="font-normal text-sm text-foreground">{label}</Text>
			<Icon name="solar:close-linear" size={12} color={q.text2} />
		</Pressable>
	);
}

/** An empty page, in a panel, with the website's one way forward. */
function Nothing({
	icon,
	title,
	hint,
	action,
	primary,
}: {
	icon: IconName;
	title: string;
	hint: string;
	action?: readonly [string, () => void];
	primary?: boolean;
}) {
	return (
		<View className="items-center overflow-hidden rounded-2xl border border-border bg-surface pb-6">
			<View className="-mt-px self-stretch">
				<Empty icon={icon} title={title} hint={hint} />
			</View>
			{action && (
				<Button
					size="sm"
					variant={primary ? "primary" : "secondary"}
					onPress={action[1]}
				>
					<Button.Label>{action[0]}</Button.Label>
				</Button>
			)}
		</View>
	);
}
