import * as DocumentPicker from "expo-document-picker";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { LINK_PREVIEW } from "@zadaci/shared/graphql/bookmark-operations";
import { EXPAND_MAP_LINK } from "@zadaci/shared/graphql/note-operations";
import { SEARCH } from "@zadaci/shared/graphql/operations";
import {
	EMBED_PROVIDERS,
	isImageSrc,
	isShortMapLink,
	isYoutubeSrc,
	toEmbed,
} from "@zadaci/shared/lib/note-embeds";
import { toast } from "@zadaci/shared/lib/toast";
import { EmojiPicker } from "@/chat/emoji";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { projectColor } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import { noOutline, StatusIcon, useQ } from "@/workspace/task-bits";
import { CoverSheet } from "./cover-sheet";
import type { BlockAnswer, BlockAsk } from "./editor";
import { uploadToNote } from "./upload";

// What a "/" block asks for before it goes in the page, as the website's InsertDialog
// (components/notes/insert-dialog.tsx), ImagePicker, ItemPicker and its formula prompt: a link,
// an item, an image, a file, an emoji or a formula. The editor puts the answer at the cursor.

type LinkKind = "youtube" | "embed" | "link";
type ItemKind = "task" | "bookmark" | "project";

const COPY: Record<
	LinkKind | ItemKind,
	{ title: string; placeholder: string; hint: string }
> = {
	youtube: {
		title: "Embed a YouTube video",
		placeholder: "Paste a YouTube link…",
		hint: "Watch, share or Shorts links all work.",
	},
	embed: {
		title: "Embed a link",
		placeholder: "Paste a link…",
		hint: `Works with ${EMBED_PROVIDERS.join(", ")}.`,
	},
	link: {
		title: "Add a link",
		placeholder: "Paste any web link…",
		hint: "Shows the page's title, site and picture as a card.",
	},
	task: {
		title: "Add a task",
		placeholder: "Search tasks…",
		hint: 'People who can\'t see the task get a "No access" card.',
	},
	project: {
		title: "Add a project",
		placeholder: "Search projects…",
		hint: 'People who can\'t see the project get a "No access" card.',
	},
	bookmark: {
		title: "Add a bookmark",
		placeholder: "Search bookmarks…",
		hint: "Private bookmarks only show for you.",
	},
};

const field =
	"h-11 rounded-xl border border-border bg-field px-3 font-normal text-[15px] text-foreground";

export function BlockSheet({
	slug,
	noteId,
	ask,
	onDone,
}: {
	slug: string;
	noteId: string;
	ask: BlockAsk;
	/** what goes in the page, or undefined when closed without one */
	onDone: (answer?: BlockAnswer) => void;
}) {
	const close = () => onDone();
	const k = ask.kind;
	if (k === "image")
		return (
			<CoverSheet
				slug={slug}
				noteId={noteId}
				hasCover={false}
				image
				onPick={(src) =>
					src ? onDone({ content: { type: "image", attrs: { src } } }) : close()
				}
				onClose={close}
			/>
		);
	if (k === "emoji")
		return (
			<EmojiPicker onPick={(e) => onDone({ content: e })} onClose={close} />
		);
	if (k === "file" || k === "audio")
		return (
			<FileUpload
				slug={slug}
				noteId={noteId}
				audio={k === "audio"}
				onDone={onDone}
			/>
		);
	if (k === "math") return <Formula latex={ask.latex ?? ""} onDone={onDone} />;
	if (k === "task" || k === "bookmark" || k === "project")
		return (
			<Sheet title={COPY[k].title} onClose={close}>
				<ItemSearch
					slug={slug}
					kind={k}
					onPick={(id) =>
						onDone({ content: { type: "itemEmbed", attrs: { kind: k, id } } })
					}
				/>
			</Sheet>
		);
	return <LinkForm slug={slug} kind={k} onDone={onDone} />;
}

/** YouTube, an embed, or a link card: the link, checked the way the website checks it. */
function LinkForm({
	slug,
	kind,
	onDone,
}: {
	slug: string;
	kind: LinkKind;
	onDone: (answer?: BlockAnswer) => void;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const [link, setLink] = useState("");
	const [busy, setBusy] = useState(false);
	const copy = COPY[kind];

	const submit = async () => {
		let url = link.trim();
		if (!url) return;
		if (kind === "link") {
			if (!/^https?:\/\//i.test(url) && !/^[\w-]+(\.[\w-]+)+/.test(url))
				return toast.error("Paste a web link, like https://example.com");
			if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
			setBusy(true);
			// a page that can't be read still goes in, as a plain link card
			const page = await graphql(LINK_PREVIEW, { slug, url })
				.then((d) => d.linkPreview)
				.catch(() => null);
			const image = page?.image && isImageSrc(page.image) ? page.image : null;
			return onDone({
				content: {
					type: "linkCard",
					attrs: {
						url: page?.url ?? url,
						title: page?.title?.slice(0, 300) ?? null,
						site: page?.site?.slice(0, 300) ?? null,
						image,
					},
				},
			});
		}
		if (kind === "youtube") {
			if (!isYoutubeSrc(url))
				return toast.error("That isn't a YouTube video link");
			return onDone({ content: { type: "youtube", attrs: { src: url } } });
		}
		if (isShortMapLink(url)) {
			setBusy(true);
			try {
				url = (await graphql(EXPAND_MAP_LINK, { url })).expandMapLink;
			} catch (e) {
				setBusy(false);
				return toast.error("Couldn't open that map link", {
					desc: (e as Error).message,
				});
			}
		}
		const embed = toEmbed(url);
		if (!embed) {
			setBusy(false);
			return toast.error("We can't embed that link", { desc: copy.hint });
		}
		onDone({ content: { type: "embed", attrs: embed } });
	};

	return (
		<Sheet title={copy.title} busy={busy} onClose={() => onDone()}>
			<View className="gap-2.5 px-4 pb-2">
				<TextInput
					accessibilityLabel={copy.title}
					value={link}
					onChangeText={setLink}
					placeholder={copy.placeholder}
					placeholderTextColor={q.text3}
					keyboardType="url"
					autoCapitalize="none"
					autoCorrect={false}
					autoFocus
					onSubmitEditing={() => void submit()}
					style={noOutline}
					className={field}
				/>
				<Text className="font-normal text-xs text-muted">{copy.hint}</Text>
				<Button
					size="sm"
					isDisabled={!link.trim() || busy}
					onPress={() => void submit()}
				>
					{busy ? (
						<Spinner size="sm" color={onAccent} />
					) : (
						<Button.Label>
							{kind === "link" ? "Add link" : "Embed"}
						</Button.Label>
					)}
				</Button>
			</View>
		</Sheet>
	);
}

/** Finds a task, project or bookmark with the workspace search (which hides what you can't see). */
function ItemSearch({
	slug,
	kind,
	onPick,
}: {
	slug: string;
	kind: ItemKind;
	onPick: (id: string) => void;
}) {
	const q = useQ();
	const [text, setText] = useState("");
	const [term, setTerm] = useState("");
	useEffect(() => {
		const id = setTimeout(() => setTerm(text.trim()), 250);
		return () => clearTimeout(id);
	}, [text]);
	const found = useQuery(SEARCH, term ? { slug, q: term } : null);
	const s = found.data?.search;
	const items =
		kind === "task"
			? (s?.tasks ?? []).map((t) => ({
					id: t.id,
					name: t.name,
					sub: t.projectTitle,
					icon: <StatusIcon status={t.status} size={15} />,
				}))
			: kind === "project"
				? (s?.projects ?? []).map((p) => ({
						id: p.id,
						name: p.title,
						sub: "",
						icon: (
							<View
								className="size-2 rounded-sm"
								style={{ backgroundColor: projectColor(p.color) }}
							/>
						),
					}))
				: (s?.bookmarks ?? []).map((b) => ({
						id: b.id,
						name: b.title,
						sub: b.site ?? b.url,
						icon: (
							<Icon name="solar:bookmark-linear" size={15} color={q.text3} />
						),
					}));
	const copy = COPY[kind];
	return (
		<View className="gap-2 px-4 pb-2">
			<TextInput
				accessibilityLabel={copy.title}
				value={text}
				onChangeText={setText}
				placeholder={copy.placeholder}
				placeholderTextColor={q.text3}
				autoFocus
				autoCorrect={false}
				onSubmitEditing={() => items[0] && onPick(items[0].id)}
				style={noOutline}
				className={field}
			/>
			<ScrollView
				className="max-h-72"
				keyboardShouldPersistTaps="handled"
				accessibilityRole="list"
			>
				{items.map((it) => (
					<Pressable
						key={it.id}
						accessibilityRole="button"
						onPress={() => onPick(it.id)}
						className="min-h-11 flex-row items-center gap-2.5 rounded-lg px-1 py-2"
					>
						{it.icon}
						<Text
							numberOfLines={1}
							className="min-w-0 flex-1 font-normal text-[15px] text-foreground"
						>
							{it.name}
						</Text>
						{!!it.sub && (
							<Text
								numberOfLines={1}
								className="max-w-[40%] font-normal text-xs"
								style={{ color: q.text3 }}
							>
								{it.sub}
							</Text>
						)}
					</Pressable>
				))}
				{!!term && !!s && !items.length && (
					<Text className="py-2 font-normal text-sm" style={{ color: q.text3 }}>
						Nothing found.
					</Text>
				)}
			</ScrollView>
			<Text className="font-normal text-xs text-muted">{copy.hint}</Text>
		</View>
	);
}

/** The File and Audio blocks: the phone's file chooser, then the upload, shown while it goes. */
function FileUpload({
	slug,
	noteId,
	audio,
	onDone,
}: {
	slug: string;
	noteId: string;
	audio: boolean;
	onDone: (answer?: BlockAnswer) => void;
}) {
	const q = useQ();
	const [name, setName] = useState<string | null>(null);
	useEffect(() => {
		void (async () => {
			const picked = await DocumentPicker.getDocumentAsync({
				type: audio ? "audio/*" : "*/*",
				copyToCacheDirectory: true,
			});
			const file = picked.canceled ? null : picked.assets[0];
			if (!file) return onDone();
			setName(file.name);
			try {
				const src = await uploadToNote(slug, noteId, file);
				const mime = file.mimeType ?? "";
				onDone({
					content: mime.startsWith("image/")
						? { type: "image", attrs: { src, alt: file.name } }
						: {
								type: "noteFile",
								attrs: { src, name: file.name, bytes: file.size ?? null, mime },
							},
				});
				toast.success(`${file.name} added`);
			} catch (e) {
				toast.error(`Couldn't upload ${file.name}`, {
					desc: (e as Error).message,
				});
				onDone();
			}
		})();
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- once, when the block is picked
	}, []);
	if (!name) return null;
	return (
		<Sheet title={audio ? "Adding audio" : "Adding a file"} busy>
			<View className="flex-row items-center gap-3 px-4 pb-4">
				<Spinner size="sm" />
				<Text
					numberOfLines={1}
					className="flex-1 font-normal text-sm"
					style={{ color: q.text2 }}
				>
					Uploading {name}…
				</Text>
			</View>
		</Sheet>
	);
}

/** A formula (LaTeX), as the website's prompt: empty removes it. */
function Formula({
	latex,
	onDone,
}: {
	latex: string;
	onDone: (answer?: BlockAnswer) => void;
}) {
	const q = useQ();
	const [value, setValue] = useState(latex);
	const save = () => onDone({ latex: value });
	return (
		<Sheet
			title="Formula"
			onClose={() => onDone()}
			footer={
				<Button onPress={save}>
					<Button.Label>
						{value.trim() ? "Save formula" : "Remove formula"}
					</Button.Label>
				</Button>
			}
		>
			<View className="gap-2 px-4 pb-2">
				<TextInput
					accessibilityLabel="Formula (LaTeX)"
					value={value}
					onChangeText={setValue}
					placeholder="E = mc^2"
					placeholderTextColor={q.text3}
					autoCapitalize="none"
					autoCorrect={false}
					autoFocus
					multiline
					style={[noOutline, { fontFamily: "monospace" }]}
					className="min-h-11 rounded-xl border border-border bg-field px-3 py-2.5 text-[15px] text-foreground"
				/>
				<Text className="font-normal text-xs text-muted">
					LaTeX, like x^2 or \frac{"{a}{b}"}. Leave it empty to remove it.
				</Text>
			</View>
		</Sheet>
	);
}
