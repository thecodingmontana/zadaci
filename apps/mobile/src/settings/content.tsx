import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Button, Skeleton, Spinner, useThemeColor } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import {
	ARCHIVE_BOOKMARK,
	BOOKMARK_COLLECTIONS,
	BOOKMARKS,
	type BookmarkCollectionItem,
	type BookmarkItem,
	CREATE_BOOKMARK_COLLECTION,
	DELETE_BOOKMARK,
	DELETE_BOOKMARK_COLLECTION,
	IMPORT_BOOKMARKS,
	UPDATE_BOOKMARK_COLLECTION,
} from "@zadaci/shared/graphql/bookmark-operations";
import {
	DELETE_NOTE,
	DUPLICATE_NOTE,
	NOTES,
	type NoteItem,
} from "@zadaci/shared/graphql/note-operations";
import {
	SHELL,
	type ShellProject,
	type WorkspaceSummary,
} from "@zadaci/shared/graphql/operations";
import { parseBookmarkExport } from "@zadaci/shared/lib/export";
import { can, hasRight } from "@zadaci/shared/lib/permissions";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { Sheet } from "@/workspace/sheet";
import { noOutline, PickPill, useQ } from "@/workspace/task-bits";
import { ConfirmModal } from "./confirm";
import type { SectionProps } from "./general";
import { SBlock, Select, SettingsHeader, SRow } from "./ui";

// The website's settings for notes, bookmarks and collections (components/settings/
// content-sections.tsx): what's there, who can add to it, and the cleanup that would otherwise
// mean hunting through the pages.

function Empty({ text }: { text: string }) {
	const q = useQ();
	return (
		<Text
			className="py-2.5 font-normal text-[12.5px]"
			style={{ color: q.text3 }}
		>
			{text}
		</Text>
	);
}

/** Rows still loading, shaped like a settings row. */
function LoadingRows() {
	return (
		<View accessibilityLabel="Loading" accessibilityRole="progressbar">
			{["60%", "44%", "52%"].map((w) => (
				<View
					key={w}
					className="flex-row items-center gap-2.5 border-b border-border py-3.5"
				>
					<Skeleton className="size-4 rounded-md" />
					<Skeleton
						className="h-3.5 rounded-md"
						style={{ width: w as `${number}%` }}
					/>
				</View>
			))}
		</View>
	);
}

/** One row of a list: what it is on the left, its count and menu on the right. */
function ItemRow({
	icon,
	name,
	sub,
	right,
	onPress,
}: {
	icon: ReactNode;
	name: string;
	sub?: ReactNode;
	right?: ReactNode;
	onPress?: () => void;
}) {
	return (
		<View className="min-h-12 flex-row items-center gap-3 border-b border-border py-2.5">
			<Pressable
				accessibilityRole="link"
				onPress={onPress}
				className="min-w-0 flex-1 flex-row items-center gap-2"
			>
				{icon}
				<View className="min-w-0 flex-1">
					<Text
						numberOfLines={1}
						className="font-medium text-[14px] text-foreground"
					>
						{name}
					</Text>
					{sub}
				</View>
			</Pressable>
			{right}
		</View>
	);
}

/** An emoji the item was given, or its kind's glyph. */
function ItemIcon({ emoji, icon }: { emoji: string | null; icon: IconName }) {
	const q = useQ();
	return emoji ? (
		<Text className="w-5 text-center text-base text-foreground">{emoji}</Text>
	) : (
		<Icon name={icon} size={16} color={q.text2} />
	);
}

/** The website's "…" menu on a row. */
function RowMenu({
	label,
	items,
	onPick,
}: {
	label: string;
	items: { id: string; name: string; separator?: boolean }[];
	onPick: (id: string) => void;
}) {
	const q = useQ();
	return (
		<PickPill
			label={label}
			width={220}
			className="size-8 items-center justify-center rounded-lg"
			pill={<Icon name="solar:menu-dots-bold" size={16} color={q.text2} />}
			items={items}
			onPick={onPick}
		/>
	);
}

function WhoCanAdd({ workspace }: Pick<SectionProps, "workspace">) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const guests = can("guest", "workspaceContent", workspace.settings);
	const members = can("member", "workspaceContent", workspace.settings);
	return (
		<SRow
			t="Who can add outside projects"
			d={
				<>
					Inside a project, it follows the project's access.{" "}
					<Text
						accessibilityRole="link"
						style={{ color: accent }}
						onPress={() => router.push("/settings/permissions")}
					>
						Change in Permissions
					</Text>
				</>
			}
		>
			<Text className="font-normal text-[12.5px]" style={{ color: q.text2 }}>
				{guests
					? "Everyone, guests too"
					: members
						? "Everyone but guests"
						: "Admins only"}
			</Text>
		</SRow>
	);
}

const copyLink = (path: string) =>
	void toast
		.promise(Clipboard.setStringAsync(`${SITE_URL}${path}`), {
			loading: "Copying link…",
			success: "Link copied",
			error: "Couldn't copy the link",
		})
		.catch(() => {});

export function NotesSection({ slug, workspace, title }: SectionProps) {
	const q = useQ();
	const notesQ = useQuery(NOTES, { slug });
	const data = notesQ.data;
	const notes = data?.notes ?? [];
	const top = notes.filter((n) => !n.parentId);
	const inside = (id: string) => notes.filter((n) => n.parentId === id).length;
	const [deleting, setDeleting] = useState<NoteItem>();
	const noteTitle = (n: NoteItem) => n.title || "Untitled";

	return (
		<>
			<SettingsHeader
				title={title}
				lead="Pages your workspace keeps, and who can add them."
			/>
			<WhoCanAdd workspace={workspace} />
			<SRow t="Pages you can see">
				{data ? (
					<Text className="font-normal text-sm" style={{ color: q.text2 }}>
						{notes.length}
					</Text>
				) : (
					<Skeleton className="h-4 w-8 rounded-md" />
				)}
			</SRow>
			<View className="h-6" />
			<SBlock title="Top-level pages">
				{!data && <LoadingRows />}
				{data && !top.length && <Empty text="No pages yet." />}
				{top.map((n) => (
					<ItemRow
						key={n.id}
						icon={<ItemIcon emoji={n.icon} icon="solar:document-text-linear" />}
						name={noteTitle(n)}
						// shortcut: a page opens on the website until the app has notes
						onPress={() => openOnWebsite(`/w/${slug}/notes/${n.id}`)}
						right={
							<View className="flex-row items-center gap-1.5">
								{n.isPrivate && (
									<Icon
										name="solar:lock-keyhole-linear"
										size={12}
										color={q.text3}
									/>
								)}
								{inside(n.id) > 0 && (
									<Text
										className="font-normal text-xs"
										style={{ color: q.text3 }}
									>
										{inside(n.id)} inside
									</Text>
								)}
								<RowMenu
									label={`Options for ${noteTitle(n)}`}
									items={[
										{ id: "duplicate", name: "Duplicate" },
										{ id: "copy", name: "Copy link" },
										...(n.canDelete
											? [{ id: "delete", name: "Delete", separator: true }]
											: []),
									]}
									onPick={(id) => {
										if (id === "copy") copyLink(`/w/${slug}/notes/${n.id}`);
										if (id === "delete") setDeleting(n);
										if (id === "duplicate")
											void toast
												.promise(
													graphql(DUPLICATE_NOTE, { slug, id: n.id }).then(() =>
														notesQ.reload(),
													),
													{
														loading: "Duplicating…",
														success: "Page duplicated",
														error: "Couldn't duplicate the page",
													},
												)
												.catch(() => {});
									}}
								/>
							</View>
						}
					/>
				))}
			</SBlock>
			<ConfirmModal
				open={!!deleting}
				onOpenChange={(o) => !o && setDeleting(undefined)}
				title={`Delete “${deleting ? noteTitle(deleting) : ""}”?`}
				body="The page and every page inside it will be deleted."
				ok="Delete"
				danger
				onConfirm={() =>
					deleting &&
					toast.promise(
						notesQ.change(
							() => graphql(DELETE_NOTE, { slug, id: deleting.id }),
							(d) => {
								// the page and every page under it
								const gone = new Set([deleting.id]);
								for (let more = true; more;) {
									more = false;
									for (const n of d.notes)
										if (n.parentId && gone.has(n.parentId) && !gone.has(n.id)) {
											gone.add(n.id);
											more = true;
										}
								}
								d.notes = d.notes.filter((n) => !gone.has(n.id));
							},
						),
						{
							loading: "Deleting…",
							success: "Page deleted",
							error: "Couldn't delete the page",
						},
					)
				}
			/>
		</>
	);
}

export function BookmarksSection({ slug, workspace, title }: SectionProps) {
	const q = useQ();
	const marks = useQuery(BOOKMARKS, { slug });
	const data = marks.data;
	const bookmarks = data?.bookmarks ?? [];
	const archived = bookmarks.filter((b) => b.archivedAt);
	const [deleting, setDeleting] = useState<BookmarkItem>();
	const count = (kind: string, word: string) => {
		const n = bookmarks.filter((b) => !b.archivedAt && b.kind === kind).length;
		return `${n} ${word}${n === 1 ? "" : "s"}`;
	};
	return (
		<>
			<SettingsHeader
				title={title}
				lead="Saved links, and the ones archived out of the way."
			/>
			<WhoCanAdd workspace={workspace} />
			<SRow
				t="Bookmarks you can see"
				d={
					data ? (
						`${count("article", "article")} · ${count("document", "document")} · ${count("video", "video")}`
					) : (
						<Skeleton className="mt-1 h-3.5 w-48 rounded-md" />
					)
				}
			>
				<View className="flex-row">
					<Button
						size="sm"
						variant="secondary"
						// shortcut: bookmarks open on the website until the app has them
						onPress={() => openOnWebsite(`/w/${slug}/bookmarks`)}
					>
						<Button.Label>Open bookmarks</Button.Label>
					</Button>
				</View>
			</SRow>
			<SRow
				t="Import from your browser"
				d="Export your bookmarks from Chrome, Firefox, Safari or Edge as an HTML file, then pick it here. Folders become tags; links you already saved are skipped."
			>
				<BookmarkImport slug={slug} onDone={marks.reload} />
			</SRow>
			<View className="h-6" />
			<SBlock title="Archived bookmarks">
				{!data && <LoadingRows />}
				{data && !archived.length && <Empty text="Nothing archived." />}
				{archived.map((b) => (
					<ItemRow
						key={b.id}
						icon={
							<Icon name="solar:bookmark-linear" size={16} color={q.text2} />
						}
						name={b.title}
						sub={
							<Text
								numberOfLines={1}
								className="font-normal text-xs"
								style={{ color: q.text3 }}
							>
								{b.site}
							</Text>
						}
						onPress={() => void WebBrowser.openBrowserAsync(b.url)}
						right={
							<View className="flex-row items-center gap-1.5">
								{b.canEdit && (
									<Button
										size="sm"
										variant="secondary"
										onPress={() =>
											void toast
												.promise(
													marks.change(
														() =>
															graphql(ARCHIVE_BOOKMARK, {
																slug,
																id: b.id,
																archived: false,
															}),
														(d) => {
															const x = d.bookmarks.find((y) => y.id === b.id);
															if (x) x.archivedAt = null;
														},
													),
													{
														loading: "Restoring…",
														success: "Restored",
														error: "Couldn't restore it",
													},
												)
												.catch(() => {})
										}
									>
										<Button.Label>Restore</Button.Label>
									</Button>
								)}
								{b.canDelete && (
									<Button
										size="sm"
										variant="ghost"
										onPress={() => setDeleting(b)}
									>
										<Button.Label className="text-danger">Delete</Button.Label>
									</Button>
								)}
							</View>
						}
					/>
				))}
			</SBlock>
			<ConfirmModal
				open={!!deleting}
				onOpenChange={(o) => !o && setDeleting(undefined)}
				title={`Delete “${deleting?.title ?? ""}”?`}
				body="The bookmark will be removed from every collection."
				ok="Delete"
				danger
				onConfirm={() =>
					deleting &&
					toast.promise(
						marks.change(
							() => graphql(DELETE_BOOKMARK, { slug, id: deleting.id }),
							(d) => {
								d.bookmarks = d.bookmarks.filter((y) => y.id !== deleting.id);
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

/** Reads a browser's bookmark export and adds its links, a thousand at a time. */
function BookmarkImport({
	slug,
	onDone,
}: {
	slug: string;
	onDone: () => Promise<unknown>;
}) {
	const [busy, setBusy] = useState(false);
	const run = async () => {
		const picked = await DocumentPicker.getDocumentAsync({
			type: ["text/html", "application/xhtml+xml", "*/*"],
			copyToCacheDirectory: true,
		});
		const asset = picked.canceled ? null : picked.assets[0];
		if (!asset) return;
		const links = parseBookmarkExport(await new File(asset.uri).text());
		if (!links.length)
			return toast.error("No links found", {
				desc: "Pick the HTML file your browser exports.",
			});
		setBusy(true);
		let added = 0;
		let skipped = 0;
		try {
			for (let i = 0; i < links.length; i += 1000) {
				const data = await graphql(IMPORT_BOOKMARKS, {
					slug,
					items: links
						.slice(i, i + 1000)
						.map((l) => ({ url: l.url, title: l.title, tag: l.folder })),
				});
				added += data.importBookmarks.added;
				skipped += data.importBookmarks.skipped;
			}
			toast.success(`Imported ${added} ${added === 1 ? "link" : "links"}`, {
				desc: skipped ? `${skipped} already saved or not web links` : undefined,
			});
			void onDone();
		} catch (error) {
			toast.error("Couldn't import the bookmarks", {
				desc: `${added} added before it stopped. ${(error as Error).message}`,
			});
		} finally {
			setBusy(false);
		}
	};
	const q = useQ();
	return (
		<View className="flex-row">
			<Button
				size="sm"
				variant="secondary"
				isDisabled={busy}
				onPress={() => void run()}
			>
				{busy ? (
					<Spinner size="sm" />
				) : (
					<Icon
						name="solar:upload-minimalistic-linear"
						size={14}
						color={q.text2}
					/>
				)}
				<Button.Label>Import file</Button.Label>
			</Button>
		</View>
	);
}

export function CollectionsSection({ slug, workspace, title }: SectionProps) {
	const q = useQ();
	const cols = useQuery(BOOKMARK_COLLECTIONS, { slug });
	const shell = useQuery(SHELL, { slug }).data?.workspace;
	const [editing, setEditing] = useState<BookmarkCollectionItem | "new">();
	const [deleting, setDeleting] = useState<BookmarkCollectionItem>();
	const data = cols.data;
	const collections = data?.bookmarkCollections ?? [];
	// open collections, or one linked to a project they edit
	const canCreate =
		can(shell?.role, "workspaceContent", shell?.settings) ||
		!!shell?.projects.some((p) => hasRight(p.myAccess, "edit"));
	const projectName = (id: string) =>
		shell?.projects.find((p) => p.id === id)?.title ?? "a project";
	return (
		<>
			<SettingsHeader
				title={title}
				lead="Folders of saved links, and who can see each one."
			/>
			<WhoCanAdd workspace={workspace} />
			<View className="h-6" />
			<SBlock title="Collections">
				{!data && <LoadingRows />}
				{data && !collections.length && <Empty text="No collections yet." />}
				{collections.map((c) => (
					<ItemRow
						key={c.id}
						icon={<ItemIcon emoji={c.icon} icon="solar:folder-linear" />}
						name={c.name}
						sub={
							<Text
								numberOfLines={1}
								className="font-normal text-xs"
								style={{ color: q.text3 }}
							>
								{c.isPrivate
									? "Only you"
									: c.projectId
										? `People in ${projectName(c.projectId)}`
										: "Everyone in the workspace"}{" "}
								· {c.count} {c.count === 1 ? "bookmark" : "bookmarks"}
							</Text>
						}
						onPress={() => openOnWebsite(`/w/${slug}/bookmarks?c=${c.id}`)}
						right={
							<RowMenu
								label={`Options for ${c.name}`}
								items={[
									...(c.canEdit ? [{ id: "edit", name: "Edit" }] : []),
									{ id: "copy", name: "Copy link" },
									...(c.canDelete
										? [{ id: "delete", name: "Delete", separator: true }]
										: []),
								]}
								onPick={(id) => {
									if (id === "edit") setEditing(c);
									if (id === "copy") copyLink(`/w/${slug}/bookmarks?c=${c.id}`);
									if (id === "delete") setDeleting(c);
								}}
							/>
						}
					/>
				))}
				{canCreate && (
					<View className="mt-2.5 flex-row">
						<Button
							size="sm"
							variant="secondary"
							onPress={() => setEditing("new")}
						>
							<Icon name="hugeicons:plus-sign" size={13} color={q.text2} />
							<Button.Label>New collection</Button.Label>
						</Button>
					</View>
				)}
			</SBlock>
			{editing && (
				<CollectionSheet
					slug={slug}
					collection={editing === "new" ? undefined : editing}
					shell={shell}
					onClose={() => setEditing(undefined)}
					onSaved={() => void cols.reload()}
				/>
			)}
			<ConfirmModal
				open={!!deleting}
				onOpenChange={(o) => !o && setDeleting(undefined)}
				title={`Delete “${deleting?.name ?? ""}”?`}
				body="Bookmarks that are only in this collection are deleted with it. Ones filed in other collections stay there."
				ok="Delete"
				danger
				onConfirm={() =>
					deleting &&
					toast.promise(
						cols.change(
							() =>
								graphql(DELETE_BOOKMARK_COLLECTION, { slug, id: deleting.id }),
							(d) => {
								d.bookmarkCollections = d.bookmarkCollections.filter(
									(y) => y.id !== deleting.id,
								);
							},
						),
						{
							loading: "Deleting…",
							success: "Collection deleted",
							error: "Couldn't delete the collection",
						},
					)
				}
			/>
		</>
	);
}

const WORKSPACE = "__workspace";
const PRIVATE = "__private";

/** "New collection" / "Edit collection", as the website's collection modal. */
function CollectionSheet({
	slug,
	collection,
	shell,
	onClose,
	onSaved,
}: {
	slug: string;
	collection?: BookmarkCollectionItem;
	shell: (WorkspaceSummary & { projects: ShellProject[] }) | null | undefined;
	onClose: () => void;
	onSaved: () => void;
}) {
	const q = useQ();
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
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
		setBusy(true);
		const fields = {
			name: name.trim(),
			icon: collection?.icon ?? null,
			isPrivate: share === PRIVATE,
			projectId: share === WORKSPACE || share === PRIVATE ? null : share,
		};
		try {
			if (collection) {
				await graphql(UPDATE_BOOKMARK_COLLECTION, {
					slug,
					id: collection.id,
					patch: {
						name: fields.name,
						icon: fields.icon,
						...(collection.canDelete && { projectId: fields.projectId }),
						...(canPrivate && { isPrivate: fields.isPrivate }),
					},
				});
				toast.success("Collection saved");
			} else {
				await graphql(CREATE_BOOKMARK_COLLECTION, { slug, input: fields });
				toast.success("Collection created");
			}
			onSaved();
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
