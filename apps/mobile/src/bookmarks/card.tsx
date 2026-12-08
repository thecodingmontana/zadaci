import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { useThemeColor } from "heroui-native";
import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import {
	ARCHIVE_BOOKMARK,
	BOOKMARKS,
	type BookmarkCollectionItem,
	type BookmarkItem,
	type BookmarkKind,
	DELETE_BOOKMARK,
	TOGGLE_BOOKMARK_FAVORITE,
} from "@zadaci/shared/graphql/bookmark-operations";
import { ago } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { useEdit } from "@/lib/query";
import { ConfirmModal } from "@/settings/confirm";
import { PickPill, useQ } from "@/workspace/task-bits";

// A saved link as a card (grid) or a row (list), with its "…" menu, as the website's
// components/bookmarks/bookmark-card.tsx. Its edits change the Bookmarks answer at once.

export const KINDS: Record<BookmarkKind, { label: string; icon: IconName }> = {
	article: { label: "Article", icon: "solar:notebook-linear" },
	document: { label: "Document", icon: "solar:document-text-linear" },
	video: { label: "Video", icon: "solar:play-circle-linear" },
};

export const openLink = (url: string) =>
	void WebBrowser.openBrowserAsync(url).catch(() => {});

export type CardProps = {
	slug: string;
	b: BookmarkItem;
	collections: BookmarkCollectionItem[];
	/** opens the edit sheet; without it there's no Edit in the menu */
	onEdit?: (b: BookmarkItem) => void;
};

function Thumb({ b, small }: { b: BookmarkItem; small?: boolean }) {
	const q = useQ();
	const border = useThemeColor("border");
	const [broken, setBroken] = useState(false);
	return (
		<View
			className="items-center justify-center overflow-hidden"
			style={
				small
					? {
							width: 72,
							height: 46,
							borderRadius: 6,
							borderWidth: 1,
							borderColor: border,
							backgroundColor: q.surface2,
						}
					: {
							aspectRatio: 16 / 10,
							borderBottomWidth: 1,
							borderColor: border,
							backgroundColor: q.surface2,
						}
			}
		>
			{b.image && !broken ? (
				<Image
					source={{ uri: b.image }}
					onError={() => setBroken(true)}
					style={{ width: "100%", height: "100%" }}
					resizeMode="cover"
				/>
			) : (
				<Icon
					name={KINDS[b.kind]?.icon ?? "solar:bookmark-linear"}
					size={small ? 18 : 24}
					color={q.text3}
				/>
			)}
		</View>
	);
}

function Tags({ tags }: { tags: string[] }) {
	const accent = useThemeColor("accent");
	if (!tags.length) return null;
	return (
		<Text
			numberOfLines={1}
			className="font-medium text-[11px]"
			style={{ color: accent }}
		>
			{tags.map((t) => `#${t}`).join("  ")}
		</Text>
	);
}

function Meta({ b }: { b: BookmarkItem }) {
	const q = useQ();
	return (
		<View className="mt-1 min-w-0 flex-row items-center gap-1.5">
			{b.isFavorite && (
				<View accessibilityLabel="Favorite">
					<Icon name="solar:star-bold" size={12} color={q.amber} />
				</View>
			)}
			{b.isPrivate && (
				<View accessibilityLabel="Private">
					<Icon name="solar:lock-keyhole-linear" size={12} color={q.text3} />
				</View>
			)}
			{b.archivedAt && (
				<View accessibilityLabel="Archived">
					<Icon name="solar:archive-linear" size={12} color={q.text3} />
				</View>
			)}
			<Text
				numberOfLines={1}
				className="shrink font-normal text-[11px]"
				style={{ color: q.text3 }}
			>
				{b.site ? `${b.site} · ` : ""}
				{ago(b.createdAt)}
			</Text>
		</View>
	);
}

/** A link as a card, the image on top: tapping it opens the link. */
export function BookmarkCard(props: CardProps) {
	const { b } = props;
	const q = useQ();
	return (
		<Pressable
			accessibilityRole="link"
			accessibilityLabel={b.title}
			onPress={() => openLink(b.url)}
			className="overflow-hidden rounded-2xl border border-border bg-surface"
		>
			<Thumb b={b} />
			<View className="gap-1 px-3 pt-2.5 pb-3">
				<Tags tags={b.tags} />
				<Text
					numberOfLines={2}
					className="font-semibold text-[14px] leading-5 text-foreground"
				>
					{b.title}
				</Text>
				{b.description && (
					<Text
						numberOfLines={2}
						className="font-normal text-xs leading-[18px]"
						style={{ color: q.text2 }}
					>
						{b.description}
					</Text>
				)}
				<Meta b={b} />
			</View>
			<View className="absolute top-1.5 right-1.5 rounded-lg border border-border bg-surface">
				<BookmarkMenu {...props} />
			</View>
		</Pressable>
	);
}

/** Links as cards, two a row as on the website at phone width. */
export function BookmarkGrid({
	items,
	...props
}: Omit<CardProps, "b"> & { items: BookmarkItem[] }) {
	return (
		<View className="gap-3">
			{Array.from({ length: Math.ceil(items.length / 2) }, (_, r) => (
				<View key={items[r * 2].id} className="flex-row gap-3">
					{items.slice(r * 2, r * 2 + 2).map((b) => (
						<View key={b.id} className="flex-1">
							<BookmarkCard b={b} {...props} />
						</View>
					))}
					{r * 2 + 1 === items.length && <View className="flex-1" />}
				</View>
			))}
		</View>
	);
}

/** A link as a row of a list: a small image, its tags, title and where it's from. */
export function BookmarkRow(props: CardProps) {
	const { b } = props;
	return (
		<Pressable
			accessibilityRole="link"
			accessibilityLabel={b.title}
			onPress={() => openLink(b.url)}
			className="min-h-[62px] flex-row items-center gap-3 border-t border-border px-3.5 py-2"
		>
			<Thumb b={b} small />
			<View className="min-w-0 flex-1">
				<Tags tags={b.tags} />
				<Text
					numberOfLines={1}
					className="font-semibold text-[14px] leading-5 text-foreground"
				>
					{b.title}
				</Text>
				<Meta b={b} />
			</View>
			<BookmarkMenu {...props} />
		</Pressable>
	);
}

/** The "…": open, copy, edit, favorite, archive, delete. Shown at once, put back if refused. */
function BookmarkMenu({ slug, b, onEdit }: CardProps) {
	const q = useQ();
	const edit = useEdit(BOOKMARKS, { slug });
	const [deleting, setDeleting] = useState(false);
	const change = (
		what: string,
		send: () => Promise<unknown>,
		patch: (x: BookmarkItem) => void,
		done?: string,
	) =>
		void edit(send, (d) => {
			const x = d.bookmarks.find((y) => y.id === b.id);
			if (x) patch(x);
		})
			.then(() => done && toast.success(done))
			.catch((error: Error) =>
				toast.error(`Couldn't ${what}`, { desc: error.message }),
			);
	const icon = (name: IconName, color = q.text2) => (
		<Icon name={name} size={14} color={color} />
	);
	return (
		<>
			<PickPill
				label={`Options for ${b.title}`}
				className="size-8 items-center justify-center rounded-lg"
				width={230}
				pill={<Icon name="solar:menu-dots-bold" size={14} color={q.text2} />}
				items={[
					{
						id: "open",
						name: "Open link",
						icon: icon("solar:square-top-down-linear"),
					},
					{ id: "copy", name: "Copy link", icon: icon("solar:link-linear") },
					...(b.canEdit && onEdit
						? [{ id: "edit", name: "Edit", icon: icon("solar:pen-2-linear") }]
						: []),
					{
						id: "star",
						name: b.isFavorite ? "Remove from favorites" : "Add to favorites",
						icon: b.isFavorite
							? icon("solar:star-bold", q.amber)
							: icon("solar:star-linear"),
					},
					...(b.canEdit
						? [
								{
									id: "archive",
									name: b.archivedAt ? "Restore from archive" : "Archive",
									icon: icon("solar:archive-linear"),
								},
							]
						: []),
					...(b.canDelete
						? [
								{
									id: "delete",
									name: "Delete",
									separator: true,
									icon: icon("solar:trash-bin-trash-linear", q.red),
								},
							]
						: []),
				]}
				onPick={(id) => {
					if (id === "open") openLink(b.url);
					else if (id === "copy")
						void Clipboard.setStringAsync(b.url).then(() =>
							toast.success("Link copied"),
						);
					else if (id === "edit") onEdit?.(b);
					else if (id === "star")
						change(
							"update favorites",
							() => graphql(TOGGLE_BOOKMARK_FAVORITE, { slug, id: b.id }),
							(x) => {
								x.isFavorite = !x.isFavorite;
							},
						);
					else if (id === "archive")
						change(
							"archive the bookmark",
							() =>
								graphql(ARCHIVE_BOOKMARK, {
									slug,
									id: b.id,
									archived: !b.archivedAt,
								}),
							(x) => {
								x.archivedAt = b.archivedAt ? null : new Date().toISOString();
							},
							b.archivedAt ? "Restored" : "Archived",
						);
					else if (id === "delete") setDeleting(true);
				}}
			/>
			<ConfirmModal
				open={deleting}
				onOpenChange={setDeleting}
				title={`Delete “${b.title}”?`}
				body="The bookmark will be removed from every collection."
				ok="Delete"
				danger
				onConfirm={() =>
					toast.promise(
						edit(
							() => graphql(DELETE_BOOKMARK, { slug, id: b.id }),
							(d) => {
								d.bookmarks = d.bookmarks.filter((y) => y.id !== b.id);
							},
						),
						{
							loading: "Deleting…",
							success: "Bookmark deleted",
							error: "Couldn't delete the bookmark",
						},
					)
				}
			/>
		</>
	);
}
