import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as WebBrowser from "expo-web-browser";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import {
	Image,
	Modal,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import {
	ADD_ATTACHMENT,
	ATTACHMENT_UPLOAD,
	PROJECT_FILES,
	REMOVE_ATTACHMENT,
	RENAME_ATTACHMENT,
	type SettingsMember,
	type TaskAttachment,
} from "@zadaci/shared/graphql/operations";
import {
	FILE_TYPES,
	type FileKind,
	fileKind,
	fmtSize,
	maxUpload,
} from "@zadaci/shared/lib/files";
import { hasRight, type ProjectRight } from "@zadaci/shared/lib/permissions";
import { ago } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { ImageViewer } from "@/image-viewer";
import { Icon, iconOf } from "@/icons";
import { graphql } from "@/lib/api";
import { useEdit, useQuery } from "@/lib/query";
import { ConfirmModal } from "@/settings/confirm";
import { openTask } from "@/tasks/context";
import { Empty, SkeletonCards } from "@/workspace/parts";
import {
	noOutline,
	oneLine,
	PickPill,
	PillText,
	useQ,
} from "@/workspace/task-bits";
import { uploadable } from "@/lib/upload";
import { Refresh } from "@/workspace/refresh";

// The project's Files tab (components/tasks/files-view.tsx): every file on the project and its
// tasks, with upload, search, type filter, sort, and grid or list layout.

type Picked = DocumentPicker.DocumentPickerAsset;
const KINDS = (
	Object.entries(FILE_TYPES) as [FileKind, (typeof FILE_TYPES)[FileKind]][]
).filter(([k]) => k !== "other");
const SORTS = [
	["date", "Sort: Newest"],
	["name", "Sort: Name"],
	["type", "Sort: Type"],
] as const;

const open = (f: TaskAttachment) => void WebBrowser.openBrowserAsync(f.url);
const copy = (url: string) =>
	void Clipboard.setStringAsync(url).then(() => toast.success("Link copied"));

/** One file to the project (not a task): a signed Cloudinary slot, then recorded on the project. */
async function uploadFile(slug: string, projectId: string, file: Picked) {
	const max = maxUpload(file.mimeType ?? "");
	if ((file.size ?? 0) > max)
		throw new Error(
			`${file.name} is over ${max / 1024 / 1024} MB, the limit for this kind of file`,
		);
	const { attachmentUpload: slot } = await graphql(ATTACHMENT_UPLOAD, {
		slug,
		projectId,
	});
	const body = new FormData();
	body.append("file", uploadable(file));
	body.append("api_key", slot.apiKey);
	body.append("timestamp", String(slot.timestamp));
	body.append("signature", slot.signature);
	body.append("public_id", slot.publicId);
	body.append("folder", slot.folder);
	const res = await fetch(slot.url, { method: "POST", body });
	if (!res.ok) throw new Error("Upload failed");
	const sent = (await res.json()) as { secure_url: string; bytes: number };
	await graphql(ADD_ATTACHMENT, {
		slug,
		projectId,
		name: file.name,
		url: sent.secure_url,
		mime: file.mimeType ?? null,
		size: sent.bytes,
	});
}

export function FilesView({
	slug,
	projectId,
	members,
}: {
	slug: string;
	projectId: string;
	members: SettingsMember[];
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const data = useQuery(PROJECT_FILES, { slug, projectId });
	const [text, setText] = useState("");
	const [kind, setKind] = useState<"all" | FileKind>("all");
	const [sort, setSort] = useState<"date" | "name" | "type">("date");
	const [layout, setLayout] = useState<"grid" | "list">("grid");
	const [preview, setPreview] = useState<TaskAttachment | null>(null);
	// files on their way up (fetch can't report progress, so no percentage)
	const [uploading, setUploading] = useState<string[]>([]);
	const project = data.data?.workspace?.project;
	const editable = hasRight(
		(project?.myAccess ?? null) as ProjectRight | null,
		"edit",
	);
	const files = (project?.attachments ?? [])
		.filter(
			(f) =>
				(!text || f.name.toLowerCase().includes(text.toLowerCase())) &&
				(kind === "all" || fileKind(f.name) === kind),
		)
		.sort((a, b) =>
			sort === "name"
				? a.name.localeCompare(b.name)
				: sort === "type"
					? fileKind(a.name).localeCompare(fileKind(b.name))
					: b.createdAt.localeCompare(a.createdAt),
		);
	const who = (id: string | null) =>
		members.find((m) => m.id === id)?.name.split(" ")[0] ?? "Someone";
	const filtered = !!text || kind !== "all";

	async function upload() {
		const picked = await DocumentPicker.getDocumentAsync({
			multiple: true,
			copyToCacheDirectory: true,
		});
		if (picked.canceled) return;
		for (const file of picked.assets) {
			setUploading((u) => [...u, file.name]);
			await uploadFile(slug, projectId, file).catch((e: Error) =>
				toast.error(`Couldn't upload ${file.name}`, { desc: e.message }),
			);
			setUploading((u) => u.filter((n) => n !== file.name));
		}
		await data.reload();
	}

	const select = (
		label: string,
		value: string,
		options: readonly (readonly [string, string])[],
		onPick: (v: string) => void,
	) => (
		<PickPill
			label={label}
			className="h-8 flex-row items-center gap-1.5 rounded-lg border border-border px-2"
			pill={
				<>
					<PillText>{options.find(([k]) => k === value)?.[1]}</PillText>
					<Icon name="solar:alt-arrow-down-linear" size={12} color={q.text2} />
				</>
			}
			items={options.map(([id, name]) => ({ id, name, on: id === value }))}
			onPick={onPick}
		/>
	);

	return (
		<>
			<ScrollView
				contentContainerClassName="gap-3 px-4 pt-3 pb-10"
				keyboardShouldPersistTaps="handled"
				refreshControl={
					<Refresh
						refreshing={data.refreshing}
						onRefresh={data.refresh}
						tintColor={accent}
						colors={[accent]}
					/>
				}
			>
				<View className="h-9 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-2.5">
					<Icon name="solar:magnifer-linear" size={13} color={q.text3} />
					<TextInput
						accessibilityLabel="Search files"
						placeholder="Search files"
						placeholderTextColor={q.text3}
						value={text}
						onChangeText={setText}
						style={oneLine}
						className="h-full flex-1 font-normal text-sm text-foreground"
					/>
				</View>
				<View className="flex-row flex-wrap items-center gap-1.5">
					{select(
						"Filter by type",
						kind,
						[
							["all", "All types"],
							...KINDS.map(([k, v]) => [k, v.name] as const),
						],
						(v) => setKind(v as typeof kind),
					)}
					{select("Sort", sort, SORTS, (v) => setSort(v as typeof sort))}
					<View className="flex-1" />
					<View
						className="flex-row rounded-lg p-0.5"
						style={{ backgroundColor: q.surface2 }}
					>
						{(
							[
								["grid", "solar:widget-linear"],
								["list", "solar:list-linear"],
							] as const
						).map(([k, icon]) => (
							<Pressable
								key={k}
								accessibilityRole="button"
								accessibilityLabel={`${k} view`}
								accessibilityState={{ selected: layout === k }}
								onPress={() => setLayout(k)}
								className={`size-7 items-center justify-center rounded-md ${layout === k ? "bg-surface" : ""}`}
							>
								<Icon
									name={icon}
									size={13}
									color={layout === k ? undefined : q.text2}
								/>
							</Pressable>
						))}
					</View>
				</View>

				{editable && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Upload files"
						onPress={upload}
						className="flex-row items-center gap-2.5 rounded-xl border border-dashed p-4"
						style={{ borderColor: q.borderStrong }}
					>
						<Icon name="solar:cloud-upload-linear" size={18} color={q.text2} />
						<Text
							className="flex-1 font-normal text-sm"
							style={{ color: q.text2 }}
						>
							<Text style={{ color: accent }}>Upload files</Text> — images up to
							5 MB, videos 20 MB, other files 25 MB
						</Text>
					</Pressable>
				)}

				{uploading.map((name) => {
					const k = FILE_TYPES[fileKind(name)];
					return (
						<View
							key={name}
							className="flex-row items-center gap-2.5 rounded-xl border border-border bg-surface p-3"
						>
							<FileType kind={k} />
							<Text
								numberOfLines={1}
								className="flex-1 font-medium text-sm text-foreground"
							>
								{name}
							</Text>
							<Spinner size="sm" color={accent} />
						</View>
					);
				})}

				{!project ? (
					data.error ? (
						<Text className="font-normal text-sm text-danger">
							{data.error}
						</Text>
					) : (
						<SkeletonCards count={3} />
					)
				) : !files.length ? (
					<Empty
						icon={
							filtered
								? "solar:magnifer-bug-linear"
								: "solar:folder-open-linear"
						}
						title={filtered ? "No results found" : "No files yet"}
						hint={
							filtered
								? "No files match your search."
								: "Upload designs, documents, and assets to share them with the project."
						}
					/>
				) : layout === "grid" ? (
					<View className="flex-row flex-wrap gap-3">
						{files.map((f) => (
							<View
								key={f.id}
								className="overflow-hidden rounded-xl border border-border bg-surface"
								style={{ width: "47.8%" }}
							>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={`Preview ${f.name}`}
									onPress={() => setPreview(f)}
									className="h-24"
									style={{ backgroundColor: q.surface2 }}
								>
									<Preview f={f} />
								</Pressable>
								<View className="flex-row items-start gap-1 p-2.5">
									<View className="min-w-0 flex-1">
										<Text
											numberOfLines={1}
											className="font-medium text-[12.5px] text-foreground"
										>
											{f.name}
										</Text>
										<Text
											numberOfLines={1}
											className="font-normal text-[11px]"
											style={{ color: q.text3 }}
										>
											{fmtSize(f.size)} · {who(f.uploadedBy)} ·{" "}
											{ago(f.createdAt)}
										</Text>
									</View>
									<FileMenu slug={slug} f={f} editable={editable} />
								</View>
							</View>
						))}
					</View>
				) : (
					<View className="overflow-hidden rounded-xl border border-border bg-surface">
						{files.map((f, i) => {
							const k = FILE_TYPES[fileKind(f.name)];
							return (
								<Pressable
									key={f.id}
									accessibilityRole="button"
									onPress={() => setPreview(f)}
									className={`flex-row items-center gap-2.5 px-3 py-2.5 ${i ? "border-t border-border" : ""}`}
								>
									<FileType kind={k} />
									<View className="min-w-0 flex-1">
										<View className="flex-row items-center gap-1.5">
											<Text
												numberOfLines={1}
												className="flex-shrink font-medium text-sm text-foreground"
											>
												{f.name}
											</Text>
											{f.taskId && f.taskKey && (
												<Pressable
													accessibilityRole="button"
													accessibilityLabel={`Open task ${f.taskKey}`}
													onPress={() => openTask(f.taskId as string)}
													className="flex-row items-center gap-0.5 rounded-md px-1.5 py-0.5"
													style={{ backgroundColor: q.surface2 }}
												>
													<Icon
														name="solar:link-linear"
														size={10}
														color={q.text2}
													/>
													<Text
														className="font-medium text-[10px]"
														style={{ color: q.text2 }}
													>
														{f.taskKey}
													</Text>
												</Pressable>
											)}
										</View>
										<Text
											numberOfLines={1}
											className="font-normal text-xs"
											style={{ color: q.text3 }}
										>
											{k.name} · {fmtSize(f.size)} · {who(f.uploadedBy)} ·{" "}
											{ago(f.createdAt)}
										</Text>
									</View>
									<FileMenu slug={slug} f={f} editable={editable} />
								</Pressable>
							);
						})}
					</View>
				)}
			</ScrollView>

			<FilePreview
				f={preview}
				uploader={preview ? who(preview.uploadedBy) : undefined}
				onClose={() => setPreview(null)}
				onAccent={onAccent}
			/>
		</>
	);
}

function FileType({ kind }: { kind: (typeof FILE_TYPES)[FileKind] }) {
	return (
		<View
			className="size-8 items-center justify-center rounded-lg"
			style={{ backgroundColor: `${kind.c}1f` }}
		>
			<Icon name={iconOf(kind.icon)} size={14} color={kind.c} />
		</View>
	);
}

/** Images show themselves; everything else shows its kind, with its extension. */
function Preview({
	f,
	fit = "cover",
}: {
	f: TaskAttachment;
	fit?: "cover" | "contain";
}) {
	const kind = fileKind(f.name);
	const k = FILE_TYPES[kind];
	return (
		<View className="flex-1 items-center justify-center">
			{kind === "img" ? (
				<Image
					source={{ uri: f.url }}
					resizeMode={fit}
					accessibilityIgnoresInvertColors
					style={{ width: "100%", height: "100%" }}
				/>
			) : (
				<Icon name={iconOf(k.icon)} size={32} color={k.c} />
			)}
			<View
				className="absolute bottom-1.5 left-1.5 rounded px-1 py-0.5"
				style={{ backgroundColor: k.c }}
			>
				<Text className="font-semibold text-[9px] uppercase text-white">
					{(f.name.split(".").pop() ?? "").slice(0, 4)}
				</Text>
			</View>
		</View>
	);
}

/** One file, larger: who added it, where it's attached, its link. */
function FilePreview({
	f,
	uploader,
	onClose,
	onAccent,
}: {
	f: TaskAttachment | null;
	uploader?: string;
	onClose: () => void;
	onAccent: string;
}) {
	const q = useQ();
	const k = f ? FILE_TYPES[fileKind(f.name)] : null;
	// the url shown full screen, so another file opening later starts closed
	const [viewing, setViewing] = useState<string | null>(null);
	return (
		<Modal
			transparent
			visible={!!f}
			animationType="fade"
			onRequestClose={onClose}
		>
			<View className="flex-1 justify-center bg-black/50 px-4">
				<Pressable
					className="absolute inset-0"
					accessibilityLabel="Close"
					onPress={onClose}
				/>
				{f && k && (
					<View className="gap-3 rounded-2xl bg-surface p-4">
						<View>
							<Text
								numberOfLines={2}
								className="font-semibold text-base text-foreground"
							>
								{f.name}
							</Text>
							<Text className="font-normal text-xs" style={{ color: q.text3 }}>
								{k.name} · {fmtSize(f.size)} · Uploaded by{" "}
								{uploader ?? "someone"} {ago(f.createdAt)}
							</Text>
						</View>
						<Pressable
							accessibilityRole={
								fileKind(f.name) === "img" ? "imagebutton" : "link"
							}
							accessibilityLabel={`Open ${f.name}`}
							onPress={() =>
								fileKind(f.name) === "img" ? setViewing(f.url) : open(f)
							}
							className="overflow-hidden rounded-xl border border-border"
							style={{ aspectRatio: 16 / 9, backgroundColor: q.surface2 }}
						>
							<Preview f={f} fit="contain" />
						</Pressable>
						{f.taskId && f.taskKey && (
							<View className="flex-row items-center gap-1.5">
								<Icon name="solar:link-linear" size={13} color={q.text3} />
								<Text
									className="font-normal text-[12.5px]"
									style={{ color: q.text3 }}
								>
									Attached to{" "}
								</Text>
								<Pressable
									accessibilityRole="link"
									onPress={() => {
										onClose();
										openTask(f.taskId as string);
									}}
								>
									<Text className="font-medium text-[12.5px] text-accent">
										{f.taskKey}
									</Text>
								</Pressable>
							</View>
						)}
						<View className="flex-row gap-2">
							<Button
								className="flex-1"
								variant="outline"
								onPress={() => copy(f.url)}
							>
								<Icon name="solar:link-linear" size={14} color={q.text2} />
								<Button.Label>Copy link</Button.Label>
							</Button>
							<Button className="flex-1" onPress={() => open(f)}>
								<Icon name="solar:eye-linear" size={14} color={onAccent} />
								<Button.Label>Open</Button.Label>
							</Button>
						</View>
					</View>
				)}
			</View>
			<ImageViewer
				url={viewing && viewing === f?.url ? viewing : null}
				name={f?.name ?? ""}
				onClose={() => setViewing(null)}
			/>
		</Modal>
	);
}

/** A file's "…": open it, its task, copy the link, and for editors rename and delete. */
function FileMenu({
	slug,
	f,
	editable,
}: {
	slug: string;
	f: TaskAttachment;
	editable: boolean;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const edit = useEdit(PROJECT_FILES, { slug, projectId: f.projectId });
	const [renaming, setRenaming] = useState(false);
	const [name, setName] = useState(f.name);
	const [deleting, setDeleting] = useState(false);

	// shown at once; put back with a note if the server refuses
	function rename() {
		const to = name.trim();
		if (!to) return;
		setRenaming(false);
		void edit(
			() => graphql(RENAME_ATTACHMENT, { slug, id: f.id, name: to }),
			(d) => {
				const x = d.workspace?.project?.attachments.find((a) => a.id === f.id);
				if (x) x.name = to;
			},
		).catch((error: Error) =>
			toast.error("Couldn't rename the file", { desc: error.message }),
		);
	}

	return (
		<>
			<PickPill
				label={`Options for ${f.name}`}
				className="size-7 items-center justify-center rounded-md"
				width={210}
				pill={<Icon name="solar:menu-dots-bold" size={13} color={q.text2} />}
				items={[
					{
						id: "open",
						name: "Open",
						icon: <Icon name="solar:eye-linear" size={14} color={q.text2} />,
					},
					...(f.taskId
						? [
								{
									id: "task",
									name: `Open task ${f.taskKey ?? ""}`,
									icon: (
										<Icon
											name="solar:checklist-minimalistic-linear"
											size={14}
											color={q.text2}
										/>
									),
								},
							]
						: []),
					{
						id: "copy",
						name: "Copy link",
						icon: <Icon name="solar:link-linear" size={14} color={q.text2} />,
					},
					...(editable
						? [
								{
									id: "rename",
									name: "Rename",
									icon: (
										<Icon name="solar:pen-linear" size={14} color={q.text2} />
									),
								},
								{
									id: "delete",
									name: "Delete",
									separator: true,
									icon: (
										<Icon
											name="solar:trash-bin-minimalistic-linear"
											size={14}
											color={q.red}
										/>
									),
								},
							]
						: []),
				]}
				onPick={(id) => {
					if (id === "open") open(f);
					else if (id === "task" && f.taskId) openTask(f.taskId);
					else if (id === "copy") copy(f.url);
					else if (id === "rename") {
						setName(f.name);
						setRenaming(true);
					} else if (id === "delete") setDeleting(true);
				}}
			/>
			<Modal
				transparent
				visible={renaming}
				animationType="fade"
				onRequestClose={() => {
					setRenaming(false);
				}}
			>
				<View className="flex-1 justify-center bg-black/40 px-5">
					<Pressable
						className="absolute inset-0"
						accessibilityLabel="Close"
						onPress={() => setRenaming(false)}
					/>
					<View className="gap-3 rounded-2xl bg-surface p-5">
						<Text className="font-semibold text-base text-foreground">
							Rename file
						</Text>
						<View className="gap-1.5">
							<Text className="font-medium text-sm text-foreground">
								File name
							</Text>
							<TextInput
								accessibilityLabel="File name"
								value={name}
								onChangeText={setName}
								maxLength={255}
								autoFocus
								onSubmitEditing={rename}
								style={{ ...noOutline, borderColor: accent }}
								className="h-11 rounded-lg border bg-field px-3 font-normal text-sm text-foreground"
							/>
						</View>
						<View className="flex-row justify-end gap-2">
							<Button variant="outline" onPress={() => setRenaming(false)}>
								<Button.Label>Cancel</Button.Label>
							</Button>
							<Button onPress={rename} isDisabled={!name.trim()}>
								<Button.Label>Save</Button.Label>
							</Button>
						</View>
					</View>
				</View>
			</Modal>
			<ConfirmModal
				open={deleting}
				onOpenChange={setDeleting}
				title={`Delete ${f.name}?`}
				body="The file is removed from the project and its task."
				ok="Delete file"
				danger
				onConfirm={() =>
					void edit(
						() => graphql(REMOVE_ATTACHMENT, { slug, id: f.id }),
						(d) => {
							const p = d.workspace?.project;
							if (p) p.attachments = p.attachments.filter((a) => a.id !== f.id);
						},
					).catch((error: Error) =>
						toast.error("Couldn't delete the file", { desc: error.message }),
					)
				}
			/>
		</>
	);
}
