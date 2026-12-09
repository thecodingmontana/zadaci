import {
	Button,
	Checkbox,
	ControlField,
	Label,
	Spinner,
	useThemeColor,
} from "heroui-native";
import { useEffect, useState } from "react";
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
	BOOKMARKS,
	type BookmarkCollectionItem,
	type BookmarkItem,
	type BookmarkKind,
	CREATE_BOOKMARK,
	LINK_PREVIEW,
	UPDATE_BOOKMARK,
} from "@zadaci/shared/graphql/bookmark-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useEdit, useQuery } from "@/lib/query";
import { Seg } from "@/tasks/workspace-tasks";
import { Sheet } from "@/workspace/sheet";
import { noOutline, useQ } from "@/workspace/task-bits";
import { KINDS } from "./card";

// Add or edit a bookmark, as the website's bookmark-modal.tsx: paste a link and the page's title,
// description and image fill in (all editable), then file it in collections and tag it.

type Form = {
	url: string;
	title: string;
	description: string;
	image: string | null;
	kind: BookmarkKind | null;
	tags: string[];
	collectionIds: string[];
	isPrivate: boolean;
};
type Filled = Pick<Form, "title" | "description" | "image" | "kind">;

const fromBookmark = (b: BookmarkItem): Form => ({
	url: b.url,
	title: b.title,
	description: b.description ?? "",
	image: b.image,
	kind: b.kind,
	tags: b.tags,
	collectionIds: b.collectionIds,
	isPrivate: b.isPrivate,
});

export function BookmarkSheet({
	slug,
	bookmark,
	collections,
	collectionId,
	url,
	allTags,
	onClose,
}: {
	slug: string;
	/** a link to start from (shared into Zadaci from another app) */
	url?: string;
	/** given: edit it; otherwise add a new one */
	bookmark?: BookmarkItem;
	collections: BookmarkCollectionItem[];
	/** the collection a new bookmark starts in */
	collectionId?: string;
	allTags: string[];
	onClose: () => void;
}) {
	const q = useQ();
	const danger = useThemeColor("danger");
	const border = useThemeColor("border");
	const onAccent = useThemeColor("accent-foreground");
	const edit = useEdit(BOOKMARKS, { slug });
	const [form, setForm] = useState<Form>(() =>
		bookmark
			? fromBookmark(bookmark)
			: {
					url: url ?? "",
					title: "",
					description: "",
					image: null,
					kind: null,
					tags: [],
					collectionIds: collectionId ? [collectionId] : [],
					isPrivate: false,
				},
	);
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState("");
	const set = <K extends keyof Form>(key: K, value: Form[K]) =>
		setForm((f) => ({ ...f, [key]: value }));
	const targets = collections.filter(
		(c) => c.canEdit || form.collectionIds.includes(c.id),
	);

	// the link's page, read by the server; `applied` is the link whose details are in the form
	const [link, setLink] = useState(url ?? "");
	const [applied, setApplied] = useState(bookmark?.url ?? "");
	const [filled, setFilled] = useState<Filled>({
		title: "",
		description: "",
		image: null,
		kind: null,
	});
	const preview = useQuery(LINK_PREVIEW, link ? { slug, url: link } : null);
	const page = preview.data?.linkPreview;
	const loading = !!link && applied !== link && !preview.error;
	useEffect(() => {
		if (!page || applied === link) return;
		// the page's details replace what came from the last link, never what was typed
		const keep = <T,>(typed: T, before: T, next: T) =>
			!typed || typed === before ? next : typed;
		setForm((f) => ({
			...f,
			url: page.url,
			title: keep(f.title, filled.title, page.title),
			description: keep(
				f.description,
				filled.description,
				page.description ?? "",
			),
			image: keep(f.image, filled.image, page.image),
			kind: keep(f.kind, filled.kind, page.kind),
		}));
		setFilled({
			title: page.title,
			description: page.description ?? "",
			image: page.image,
			kind: page.kind,
		});
		setApplied(link);
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- apply each link's page once
	}, [page, link]);
	const read = (url: string) => {
		const next = url.trim();
		if (next && next !== link && next !== applied && next !== page?.url)
			setLink(next);
	};

	const submit = async () => {
		if (!form.url.trim()) return setErr("Paste a link first");
		const fields = {
			url: form.url.trim(),
			title: form.title.trim() || undefined,
			description: form.description.trim() || null,
			image: form.image,
			kind: form.kind ?? undefined,
			tags: form.tags,
			// only the author may change it; others leave it as it is
			...((!bookmark || bookmark.isAuthor) && { isPrivate: form.isPrivate }),
		};
		if (bookmark) {
			const refiled =
				[...form.collectionIds].sort().join() !==
				[...bookmark.collectionIds].sort().join();
			onClose();
			// shown at once; put back with a toast if the server refuses
			return edit(
				() =>
					graphql(UPDATE_BOOKMARK, {
						slug,
						id: bookmark.id,
						patch: {
							...fields,
							...(refiled && { collectionIds: form.collectionIds }),
						},
					}),
				(d) => {
					const x = d.bookmarks.find((y) => y.id === bookmark.id);
					if (x)
						Object.assign(x, {
							...fields,
							title: fields.title ?? x.title,
							kind: fields.kind ?? x.kind,
							collectionIds: form.collectionIds,
						});
				},
			)
				.then(() => toast.success("Bookmark saved"))
				.catch((error: Error) =>
					toast.error("Couldn't save the bookmark", { desc: error.message }),
				);
		}
		// a new one waits for the server, which fills in what the page didn't give
		setBusy(true);
		try {
			await edit(() =>
				graphql(CREATE_BOOKMARK, {
					slug,
					input: { ...fields, collectionIds: form.collectionIds },
				}),
			);
			toast.success("Bookmark added");
			onClose();
		} catch (error) {
			setErr((error as Error).message);
			setBusy(false);
		}
	};

	const field =
		"rounded-lg border border-border bg-field px-3 font-normal text-[14px] text-foreground";
	return (
		<Modal transparent visible animationType="none" onRequestClose={onClose}>
			<Sheet
				title={bookmark ? "Edit bookmark" : "Add bookmark"}
				busy={busy}
				onClose={onClose}
				footer={
					<>
						<Button
							size="lg"
							onPress={() => void submit()}
							isDisabled={busy || loading}
						>
							{busy ? (
								<Spinner color={onAccent} />
							) : (
								<Button.Label>
									{bookmark ? "Save changes" : "Save bookmark"}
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
				<ScrollView
					keyboardShouldPersistTaps="handled"
					contentContainerClassName="gap-4 px-4 pb-4"
				>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">Link</Text>
						<View
							className="h-11 flex-row items-center gap-2 rounded-lg border bg-field px-3"
							style={{ borderColor: err ? danger : border }}
						>
							{loading ? (
								<Spinner size="sm" />
							) : (
								<Icon name="solar:link-linear" size={14} color={q.text3} />
							)}
							<TextInput
								accessibilityLabel="Link"
								value={form.url}
								placeholder="https://…"
								placeholderTextColor={q.text3}
								keyboardType="url"
								autoCapitalize="none"
								autoCorrect={false}
								autoFocus={!bookmark}
								onChangeText={(v) => {
									// a link pasted in whole is read at once
									if (v.length - form.url.length > 1) read(v);
									set("url", v);
									if (err) setErr("");
								}}
								onBlur={() => read(form.url)}
								onSubmitEditing={() => read(form.url)}
								style={noOutline}
								className="h-full flex-1 font-normal text-[14px] text-foreground"
							/>
						</View>
						{!!(err || preview.error) && (
							<View
								className="flex-row items-center gap-1"
								accessibilityLiveRegion="polite"
							>
								<Icon
									name="solar:danger-circle-linear"
									size={12}
									color={danger}
								/>
								<Text className="shrink font-normal text-xs text-danger">
									{err || preview.error}
								</Text>
							</View>
						)}
					</View>

					<View className="flex-row items-start gap-3">
						<View
							className="w-[112px] items-center justify-center overflow-hidden rounded-lg border border-border"
							style={{ aspectRatio: 16 / 10, backgroundColor: q.surface2 }}
						>
							{form.image ? (
								<>
									<Image
										source={{ uri: form.image }}
										style={{ width: "100%", height: "100%" }}
										resizeMode="cover"
									/>
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Remove image"
										onPress={() => set("image", null)}
										className="absolute top-1 right-1 size-6 items-center justify-center rounded-md border border-border bg-surface"
									>
										<Icon name="solar:close-linear" size={12} color={q.text2} />
									</Pressable>
								</>
							) : (
								<Icon
									name={KINDS[form.kind ?? "article"].icon}
									size={24}
									color={q.text3}
								/>
							)}
						</View>
						<View className="min-w-0 flex-1 gap-1.5">
							<TextInput
								accessibilityLabel="Title"
								value={form.title}
								placeholder={loading ? "Reading the page…" : "Title"}
								placeholderTextColor={q.text3}
								maxLength={300}
								onChangeText={(v) => set("title", v)}
								style={noOutline}
								className={`h-10 ${field}`}
							/>
							<TextInput
								accessibilityLabel="Description"
								value={form.description}
								placeholder="Description"
								placeholderTextColor={q.text3}
								maxLength={1000}
								multiline
								numberOfLines={2}
								onChangeText={(v) => set("description", v)}
								style={{
									...noOutline,
									minHeight: 56,
									textAlignVertical: "top",
								}}
								className={`py-2 ${field}`}
							/>
						</View>
					</View>

					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">Type</Text>
						<View className="flex-row">
							<Seg
								value={form.kind ?? "article"}
								options={(Object.keys(KINDS) as BookmarkKind[]).map(
									(k) => [k, KINDS[k].label, KINDS[k].icon] as const,
								)}
								onPick={(k) => set("kind", k)}
							/>
						</View>
					</View>

					{targets.length > 0 && (
						<View className="gap-1">
							<Text className="font-medium text-sm text-foreground">
								Collections
							</Text>
							{targets.map((c) => (
								<ControlField
									key={c.id}
									isDisabled={!c.canEdit}
									isSelected={form.collectionIds.includes(c.id)}
									onSelectedChange={(on) =>
										set(
											"collectionIds",
											on
												? [...form.collectionIds, c.id]
												: form.collectionIds.filter((x) => x !== c.id),
										)
									}
									className="min-h-10"
								>
									<ControlField.Indicator>
										<Checkbox />
									</ControlField.Indicator>
									<View className="min-w-0 flex-1 flex-row items-center gap-2">
										{c.icon ? (
											<Text className="text-sm text-foreground">{c.icon}</Text>
										) : (
											<Icon
												name="solar:folder-linear"
												size={14}
												color={q.text3}
											/>
										)}
										<Text
											numberOfLines={1}
											className="shrink font-normal text-[14px] text-foreground"
										>
											{c.name}
										</Text>
										{c.isPrivate && (
											<Icon
												name="solar:lock-keyhole-linear"
												size={12}
												color={q.text3}
											/>
										)}
									</View>
								</ControlField>
							))}
						</View>
					)}

					{(!bookmark || bookmark.isAuthor) && (
						<ControlField
							isSelected={form.isPrivate}
							onSelectedChange={(on) => set("isPrivate", on)}
						>
							<ControlField.Indicator>
								<Checkbox />
							</ControlField.Indicator>
							<View className="flex-1">
								<Label className="text-[14px]">Private</Label>
								<Text
									className="font-normal text-[13px]"
									style={{ color: q.text3 }}
								>
									Only you can see it, even in shared collections
								</Text>
							</View>
						</ControlField>
					)}

					<TagInput
						tags={form.tags}
						suggestions={allTags}
						onChange={(tags) => set("tags", tags)}
					/>
				</ScrollView>
			</Sheet>
		</Modal>
	);
}

/** Tags as chips, typed in one by one, with the workspace's other tags to tap. */
function TagInput({
	tags,
	suggestions,
	onChange,
}: {
	tags: string[];
	suggestions: string[];
	onChange: (tags: string[]) => void;
}) {
	const q = useQ();
	const [text, setText] = useState("");
	const has = (t: string) =>
		tags.some((x) => x.toLowerCase() === t.toLowerCase());
	const add = (raw: string) => {
		const tag = raw.trim().replace(/^#+/, "").trim().slice(0, 40);
		setText("");
		if (!tag || has(tag)) return;
		onChange([...tags, tag]);
	};
	const full = tags.length >= 20;
	const hints = suggestions
		.filter(
			(s) =>
				!has(s) &&
				(!text.trim() || s.toLowerCase().includes(text.toLowerCase())),
		)
		.slice(0, 8);
	const chip =
		"h-7 flex-row items-center gap-1 rounded-md border border-border px-2";
	return (
		<View className="gap-1.5">
			<Text className="font-medium text-sm text-foreground">Tags</Text>
			{tags.length > 0 && (
				<View className="flex-row flex-wrap gap-1.5">
					{tags.map((t) => (
						<Pressable
							key={t}
							accessibilityRole="button"
							accessibilityLabel={`Remove tag ${t}`}
							onPress={() => onChange(tags.filter((x) => x !== t))}
							className={chip}
							style={{ backgroundColor: q.surface2 }}
						>
							<Text className="font-normal text-sm text-foreground">#{t}</Text>
							<Icon name="solar:close-linear" size={12} color={q.text2} />
						</Pressable>
					))}
				</View>
			)}
			<TextInput
				accessibilityLabel="Add a tag"
				value={text}
				editable={!full}
				placeholder={full ? "20 tags at most" : "Add a tag"}
				placeholderTextColor={q.text3}
				autoCapitalize="none"
				onChangeText={(v) =>
					v.endsWith(",") ? add(v.slice(0, -1)) : setText(v)
				}
				onSubmitEditing={() => add(text)}
				submitBehavior="submit"
				onBlur={() => text && add(text)}
				style={noOutline}
				className="h-10 rounded-lg border border-border bg-field px-3 font-normal text-[14px] text-foreground"
			/>
			{!full && hints.length > 0 && (
				<View className="flex-row flex-wrap gap-1.5">
					{hints.map((s) => (
						<Pressable
							key={s}
							accessibilityRole="button"
							accessibilityLabel={`Add tag ${s}`}
							onPress={() => add(s)}
							className={chip}
						>
							<Text className="font-normal text-sm" style={{ color: q.text2 }}>
								#{s}
							</Text>
						</Pressable>
					))}
				</View>
			)}
		</View>
	);
}
