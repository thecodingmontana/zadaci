import * as Clipboard from "expo-clipboard";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Modal, Text, TextInput, View } from "react-native";
import {
	BOOKMARK_COLLECTIONS,
	type BookmarkCollectionItem,
	CREATE_BOOKMARK_COLLECTION,
	DELETE_BOOKMARK_COLLECTION,
	UPDATE_BOOKMARK_COLLECTION,
} from "@zadaci/shared/graphql/bookmark-operations";
import { SHELL } from "@zadaci/shared/graphql/operations";
import { can, hasRight } from "@zadaci/shared/lib/permissions";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useEdit, useQuery } from "@/lib/query";
import { ConfirmModal } from "@/settings/confirm";
import { Select } from "@/settings/ui";
import { Sheet } from "@/workspace/sheet";
import { noOutline, PickPill, useQ } from "@/workspace/task-bits";

// A bookmark collection's sheet (new or edit) and its "…" menu, as the website's
// components/bookmarks/collection-modal.tsx.

const WORKSPACE = "__workspace";
const PRIVATE = "__private";

/** Can the viewer make a collection: open ones, or one linked to a project they edit. */
export function useCanCreateCollection(slug: string | null) {
	const w = useQuery(SHELL, slug ? { slug } : null).data?.workspace;
	return (
		can(w?.role, "workspaceContent", w?.settings) ||
		!!w?.projects.some((p) => hasRight(p.myAccess, "edit"))
	);
}

/** "New collection" / "Edit collection": its name and who can see it. */
export function CollectionSheet({
	slug,
	collection,
	onClose,
	onCreated,
}: {
	slug: string;
	collection?: BookmarkCollectionItem;
	onClose: () => void;
	onCreated?: (c: BookmarkCollectionItem) => void;
}) {
	const q = useQ();
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
	const shell = useQuery(SHELL, { slug }).data?.workspace;
	const edit = useEdit(BOOKMARK_COLLECTIONS, { slug });
	// guests only work inside projects
	const openToAll = can(shell?.role, "workspaceContent", shell?.settings);
	const projects = (shell?.projects ?? []).filter((p) =>
		hasRight(p.myAccess, "edit"),
	);
	const [name, setName] = useState(collection?.name ?? "");
	const [share, setShare] = useState(
		collection?.projectId ??
			(collection?.isPrivate ? PRIVATE : openToAll ? WORKSPACE : ""),
	);
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	// only the author can make a collection private
	const canPrivate = !collection || collection.isAuthor;
	const options = [
		...(openToAll ? [[WORKSPACE, "Everyone in the workspace"] as const] : []),
		...(canPrivate ? [[PRIVATE, "Only me"] as const] : []),
		...projects.map((p) => [p.id, `People in ${p.title}`] as const),
	];
	const locked = !!collection && !collection.canDelete && !canPrivate;

	const submit = async () => {
		if (!name.trim()) return setErr("Name the collection");
		if (!share) return setErr("Pick a project to share it with");
		const fields = {
			name: name.trim(),
			icon: collection?.icon ?? null,
			isPrivate: share === PRIVATE,
			projectId: share === WORKSPACE || share === PRIVATE ? null : share,
		};
		if (collection) {
			const patch = {
				name: fields.name,
				icon: fields.icon,
				...(collection.canDelete && { projectId: fields.projectId }),
				...(canPrivate && { isPrivate: fields.isPrivate }),
			};
			onClose();
			// shown at once; put back with a toast if the server refuses
			return edit(
				() =>
					graphql(UPDATE_BOOKMARK_COLLECTION, {
						slug,
						id: collection.id,
						patch,
					}),
				(d) => {
					const x = d.bookmarkCollections.find((y) => y.id === collection.id);
					if (x) Object.assign(x, patch);
				},
			)
				.then(() => toast.success("Collection saved"))
				.catch((error: Error) =>
					toast.error("Couldn't save the collection", { desc: error.message }),
				);
		}
		// a new one waits for its id, to open it
		setBusy(true);
		try {
			const data = await graphql(CREATE_BOOKMARK_COLLECTION, {
				slug,
				input: fields,
			});
			await edit(
				async () => {},
				(d) => {
					d.bookmarkCollections.push(data.createBookmarkCollection);
				},
			);
			toast.success("Collection created");
			onCreated?.(data.createBookmarkCollection);
			onClose();
		} catch (error) {
			setErr((error as Error).message);
			setBusy(false);
		}
	};

	return (
		<Modal transparent visible animationType="none" onRequestClose={onClose}>
			<Sheet
				title={collection ? "Edit collection" : "New collection"}
				busy={busy}
				onClose={onClose}
				footer={
					<>
						<Button size="lg" onPress={() => void submit()} isDisabled={busy}>
							{busy ? (
								<Spinner color={onAccent} />
							) : (
								<Button.Label>
									{collection ? "Save changes" : "Create collection"}
								</Button.Label>
							)}
						</Button>
						<Button
							size="lg"
							variant="outline"
							onPress={onClose}
							isDisabled={busy}
						>
							<Button.Label>Cancel</Button.Label>
						</Button>
					</>
				}
			>
				<View className="gap-4 px-4 pb-4">
					{!collection && (
						<Text
							className="-mt-1 font-normal text-sm"
							style={{ color: q.text2 }}
						>
							Group saved links, for yourself or the team.
						</Text>
					)}
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">Name</Text>
						<TextInput
							accessibilityLabel="Name"
							value={name}
							maxLength={100}
							placeholder="e.g. Design inspiration"
							placeholderTextColor={q.text3}
							autoFocus
							onChangeText={(v) => {
								setName(v);
								if (err) setErr("");
							}}
							onSubmitEditing={() => void submit()}
							className="h-11 rounded-lg border border-border bg-field px-3 font-normal text-[14px] text-foreground"
							style={{ ...noOutline, ...(err && { borderColor: danger }) }}
						/>
						{!!err && (
							<View
								className="flex-row items-center gap-1"
								accessibilityLiveRegion="polite"
							>
								<Icon
									name="solar:danger-circle-linear"
									size={12}
									color={danger}
								/>
								<Text className="font-normal text-xs text-danger">{err}</Text>
							</View>
						)}
					</View>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">
							Who can see it
						</Text>
						{locked ? (
							<Text
								className="font-normal text-[14px]"
								style={{ color: q.text2 }}
							>
								{options.find(([k]) => k === share)?.[1] ?? "—"}
							</Text>
						) : (
							<Select
								label="Who can see it"
								value={share}
								options={share ? options : [["", "Pick a project"], ...options]}
								onChange={(v) => {
									setShare(v);
									if (err) setErr("");
								}}
							/>
						)}
					</View>
				</View>
			</Sheet>
		</Modal>
	);
}

/** The collection's "…": edit, copy link, delete. */
export function CollectionMenu({
	slug,
	collection,
	onDeleted,
}: {
	slug: string;
	collection: BookmarkCollectionItem;
	/** gone: leave it (and reload the links only it held) */
	onDeleted: () => void;
}) {
	const q = useQ();
	const edit = useEdit(BOOKMARK_COLLECTIONS, { slug });
	const [editing, setEditing] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const icon = (name: Parameters<typeof Icon>[0]["name"], color = q.text2) => (
		<Icon name={name} size={14} color={color} />
	);
	return (
		<>
			<PickPill
				label={`Options for ${collection.name}`}
				className="size-9 items-center justify-center rounded-lg border border-border bg-surface"
				width={200}
				pill={<Icon name="solar:menu-dots-bold" size={15} color={q.text2} />}
				items={[
					...(collection.canEdit
						? [{ id: "edit", name: "Edit", icon: icon("solar:pen-2-linear") }]
						: []),
					{ id: "copy", name: "Copy link", icon: icon("solar:link-linear") },
					...(collection.canDelete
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
					if (id === "edit") setEditing(true);
					else if (id === "delete") setDeleting(true);
					else if (id === "copy")
						void Clipboard.setStringAsync(
							`${SITE_URL}/w/${slug}/bookmarks?c=${collection.id}`,
						).then(() => toast.success("Link copied"));
				}}
			/>
			{editing && (
				<CollectionSheet
					slug={slug}
					collection={collection}
					onClose={() => setEditing(false)}
				/>
			)}
			<ConfirmModal
				open={deleting}
				onOpenChange={setDeleting}
				title={`Delete “${collection.name}”?`}
				body="Bookmarks that are only in this collection are deleted with it. Ones filed in other collections stay there."
				ok="Delete"
				danger
				onConfirm={async () => {
					await toast.promise(
						edit(
							() =>
								graphql(DELETE_BOOKMARK_COLLECTION, {
									slug,
									id: collection.id,
								}),
							(d) => {
								d.bookmarkCollections = d.bookmarkCollections.filter(
									(y) => y.id !== collection.id,
								);
							},
						),
						{
							loading: "Deleting…",
							success: "Collection deleted",
							error: "Couldn't delete the collection",
						},
					);
					onDeleted();
				}}
			/>
		</>
	);
}
