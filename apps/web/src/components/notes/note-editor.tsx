import { CombinedGraphQLErrors } from "@apollo/client";
import { useApolloClient, useMutation, useQuery } from "@apollo/client/react";
import {
	Details,
	DetailsContent,
	DetailsSummary,
} from "@tiptap/extension-details";
import FileHandler from "@tiptap/extension-file-handler";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Mathematics from "@tiptap/extension-mathematics";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import Typography from "@tiptap/extension-typography";
import Youtube from "@tiptap/extension-youtube";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import "katex/dist/katex.min.css";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import {
	type Editor,
	EditorContent,
	useEditor,
	useEditorState,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import {
	type ReactNode,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import GlobalDragHandle from "tiptap-extension-global-drag-handle";
import { IconMenu } from "#/components/q/icon-menu";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
} from "#/components/q/menu";
import {
	NOTE_PEOPLE,
	type NoteDetail,
	type NoteItem,
	type NotePerson,
	UPDATE_NOTE,
} from "@zadaci/shared/graphql/note-operations";
import { randomGalleryCover } from "@zadaci/shared/lib/note-covers";
import { toast } from "#/lib/toast";
import { cn } from "@zadaci/shared/lib/utils";
import { BlockToolbar, moveBlock } from "./block-toolbar";
import {
	Callout,
	EMOJI_EVENT,
	Embed,
	FILE_EVENT,
	MediaLayout,
	NoteFile,
} from "@zadaci/shared/notes/blocks";
import { CodeBlock } from "./code-block";
import {
	ColorHighlight,
	NOTE_COLORS,
	TextColor,
} from "@zadaci/shared/notes/colors";
import {
	CalloutMenu,
	EmojiSuggest,
	NoteEmojiPopover,
	TableOfContents,
} from "./extras";
import { InsertDialog } from "./insert-dialog";
import { ItemEmbed, LinkCard } from "./item-embed";
import { watchMediaLoading } from "@zadaci/shared/notes/media-loading";
import { peopleMention } from "@zadaci/shared/notes/mention";
import { NoteActions } from "./note-actions";
import { NoteCover } from "./note-cover";
import {
	addFileToNote,
	chooseFile,
	UploadPlaceholders,
	uploadToNote,
} from "./note-upload";
import { SLASH_COMMANDS, SlashCommands } from "@zadaci/shared/notes/slash-menu";
import { useClientValue } from "#/lib/client-value";

// A note's page: emoji, title and a Tiptap body. Changes save on their own a moment after
// you stop typing; a newer save by someone else is never overwritten.

const SAVE_MS = 800;
const HANDLE_ID = "note-block-handle";

type Patch = {
	title?: string;
	icon?: string | null;
	doc?: unknown;
	cover?: string | null;
	coverY?: number;
};
type Status = "saved" | "saving" | "conflict" | "error";

function useAutosave(slug: string, note: NoteDetail) {
	const [updateNote] = useMutation(UPDATE_NOTE);
	const pending = useRef<Patch>({});
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const base = useRef(note.updatedAt);
	// one save at a time, in order, so a slow save can't land after a newer one
	const inflight = useRef<Promise<void>>(Promise.resolve());
	const [status, setStatus] = useState<Status>("saved");

	const send = async () => {
		const patch = pending.current;
		if (!Object.keys(patch).length) return;
		pending.current = {};
		setStatus("saving");
		try {
			const { data } = await updateNote({
				variables: { slug, id: note.id, patch, baseUpdatedAt: base.current },
			});
			if (data) base.current = data.updateNote.updatedAt;
			setStatus(Object.keys(pending.current).length ? "saving" : "saved");
		} catch (error) {
			const conflict =
				CombinedGraphQLErrors.is(error) &&
				error.errors.some((e) => e.extensions?.code === "CONFLICT");
			setStatus(conflict ? "conflict" : "error");
			if (conflict) return;
			// keep the edits; the next change (or leaving the page) sends them again
			pending.current = { ...patch, ...pending.current };
			toast.error("Couldn't save the page", {
				desc: (error as Error).message,
			});
		}
	};
	const flush = () => {
		clearTimeout(timer.current);
		inflight.current = inflight.current.then(send);
		return inflight.current;
	};
	const queue = (patch: Patch) => {
		pending.current = { ...pending.current, ...patch };
		setStatus("saving");
		clearTimeout(timer.current);
		timer.current = setTimeout(() => void flush(), SAVE_MS);
	};
	// leaving the page, or closing the tab, saves what's waiting
	const save = useEffectEvent(() => void flush());
	useEffect(() => {
		const onHide = () => save();
		window.addEventListener("pagehide", onHide);
		return () => {
			window.removeEventListener("pagehide", onHide);
			save();
		};
	}, []);
	return { queue, status };
}

/** Puts page actions in the top bar, right of the breadcrumb (the slot is client-only). */
function TopbarSlot({ children }: { children: ReactNode }) {
	const slot = useClientValue(
		() => document.getElementById("topbar-page"),
		null,
	);
	return slot ? createPortal(children, slot) : null;
}

export function NoteEditor({
	slug,
	note,
	live,
	onAdd,
}: {
	slug: string;
	note: NoteDetail;
	/** the sidebar's copy of the page, which follows saves (edited time, privacy, star) */
	live: NoteItem;
	/** adds a page inside this one (from the page menu) */
	onAdd: () => void;
}) {
	const client = useApolloClient();
	const { queue, status } = useAutosave(slug, note);
	const [title, setTitle] = useState(note.title);
	const [icon, setIcon] = useState(note.icon);
	const [cover, setCover] = useState({ value: note.cover, y: note.coverY });
	const editable = note.canEdit && status !== "conflict";

	// the sidebar shows the new title and icon while you type, before the save lands
	const showInSidebar = (fields: { title?: string; icon?: string | null }) =>
		client.cache.modify({
			id: client.cache.identify({ __typename: "Note", id: note.id }),
			fields: Object.fromEntries(
				Object.entries(fields).map(([k, v]) => [k, () => v]),
			),
		});

	const upload = (file: File, signal?: AbortSignal) =>
		uploadToNote(client, slug, note.id, file, signal);
	// the "@" picker reads the latest list each time it opens
	const members =
		useQuery(NOTE_PEOPLE, { variables: { slug } }).data?.workspace?.members ??
		[];
	const people = useRef<NotePerson[]>([]);
	useLayoutEffect(() => {
		people.current = members;
	});
	// a formula is edited by clicking it; the editor isn't made yet when its options are
	const editorRef = useRef<Editor | null>(null);
	const editMath =
		(kind: "inline" | "block") => (node: PMNode, pos: number) => {
			const ed = editorRef.current;
			if (!ed?.isEditable) return;
			const latex = window.prompt("Formula (LaTeX)", node.attrs.latex ?? "");
			if (latex === null) return;
			const chain = ed.chain().setNodeSelection(pos);
			if (!latex.trim())
				(kind === "inline"
					? chain.deleteInlineMath()
					: chain.deleteBlockMath()
				).run();
			else
				(kind === "inline"
					? chain.updateInlineMath({ latex })
					: chain.updateBlockMath({ latex })
				).run();
		};
	const editor = useEditor({
		immediatelyRender: false,
		editable,
		content: (note.doc as object | null) ?? undefined,
		extensions: [
			StarterKit.configure({
				heading: { levels: [1, 2, 3] },
				link: { openOnClick: false, autolink: true },
				// no forced empty line at the end of the page (Notion doesn't keep one)
				trailingNode: false,
				// replaced by the Shiki-highlighted block below
				codeBlock: false,
				dropcursor: { color: "var(--q-accent)", width: 3 },
			}),
			TextAlign.configure({ types: ["heading", "paragraph"] }),
			TextStyle,
			TextColor,
			ColorHighlight,
			TaskList,
			TaskItem.configure({ nested: true }),
			Placeholder.configure({
				placeholder: "Write something, or type / for blocks",
			}),
			SlashCommands,
			CodeBlock,
			Image.configure({ allowBase64: false }),
			Youtube.configure({ nocookie: true, modestBranding: true }),
			TableKit.configure({ table: { resizable: true } }),
			Details.configure({ persist: true }),
			DetailsSummary,
			DetailsContent,
			Callout,
			Embed,
			MediaLayout,
			NoteFile,
			UploadPlaceholders,
			TableOfContents,
			EmojiSuggest,
			// oxlint-disable-next-line react/refs -- the editor calls these later, not during render
			peopleMention(() => people.current),
			// oxlint-disable-next-line react/refs -- the editor calls these later, not during render
			Mathematics.configure({
				inlineOptions: { onClick: editMath("inline") },
				blockOptions: { onClick: editMath("block") },
				katexOptions: { throwOnError: false },
			}),
			// "--" becomes an en dash, quotes curl, (c) becomes ©
			Typography,
			CharacterCount,
			// files pasted or dropped onto the page upload into it
			FileHandler.configure({
				onPaste: (ed, files, html) => {
					// pasted web content brings its own images
					if (html) return;
					for (const file of files)
						void addFileToNote(ed, upload, file, ed.state.selection.anchor);
				},
				onDrop: (ed, files, pos) => {
					for (const file of files) void addFileToNote(ed, upload, file, pos);
				},
			}),
			ItemEmbed.configure({ slug }),
			LinkCard,
			GlobalDragHandle.configure({
				dragHandleSelector: `#${HANDLE_ID}`,
				// the handle holds + and ⋮⋮, so it sits this far left of the block
				dragHandleWidth: 46,
			}),
		],
		// only real changes save (switching editing on or off also counts as an "update")
		onUpdate: ({ editor, transaction }) => {
			if (transaction.docChanged) queue({ doc: editor.getJSON() });
		},
	});
	useEffect(() => {
		// false: don't announce it as an edit, or opening a page would save it
		editor?.setEditable(editable, false);
		editorRef.current = editor;
	}, [editor, editable]);
	// the emoji picker at the cursor (the Emoji block), and a callout's kind from its icon
	const [emojiAt, setEmojiAt] = useState<{
		rect: DOMRect;
		pick: (emoji: string) => void;
	} | null>(null);
	const [calloutAt, setCalloutAt] = useState<{
		rect: DOMRect;
		pos: number;
		variant: string;
	} | null>(null);
	useEffect(() => {
		if (!editor || !editable) return;
		const atCursor = () => {
			const { from } = editor.state.selection;
			const c = editor.view.coordsAtPos(from);
			setEmojiAt({
				rect: new DOMRect(c.left, c.top, 0, c.bottom - c.top),
				pick: (emoji) => editor.chain().focus().insertContent(emoji).run(),
			});
		};
		const onCalloutIcon = (e: MouseEvent) => {
			const icon = (e.target as Element | null)?.closest?.(".callout-icon");
			const box = icon?.closest('[data-type="callout"]');
			if (!icon || !box) return;
			const pos = editor.view.posAtDOM(box, 0) - 1;
			const node = editor.state.doc.nodeAt(pos);
			if (node?.type.name !== "callout") return;
			e.preventDefault();
			setCalloutAt({
				rect: icon.getBoundingClientRect(),
				pos,
				variant: node.attrs.variant,
			});
		};
		window.addEventListener(EMOJI_EVENT, atCursor);
		editor.view.dom.addEventListener("click", onCalloutIcon);
		return () => {
			window.removeEventListener(EMOJI_EVENT, atCursor);
			editor.view.dom.removeEventListener("click", onCalloutIcon);
		};
	}, [editor, editable]);
	const words =
		useEditorState({
			editor,
			selector: ({ editor: e }) =>
				(e?.storage.characterCount?.words() as number | undefined) ?? 0,
		}) ?? 0;
	// pictures, videos and audio shimmer until they've loaded
	useEffect(
		() => (editor ? watchMediaLoading(editor.view.dom) : undefined),
		[editor],
	);
	// the File and Audio blocks from the "/" menu
	const addFile = useEffectEvent((editor: Editor, file: File) =>
		addFileToNote(editor, upload, file, editor.state.selection.anchor),
	);
	useEffect(() => {
		if (!editor || !editable) return;
		const pick = (e: Event) => {
			const kind = (e as CustomEvent<"file" | "audio">).detail;
			chooseFile(kind === "audio" ? "audio/*" : "", (file) =>
				addFile(editor, file),
			);
		};
		window.addEventListener(FILE_EVENT, pick);
		return () => window.removeEventListener(FILE_EVENT, pick);
	}, [editor, editable]);

	const setIconTo = (value: string | null) => {
		setIcon(value);
		showInSidebar({ icon: value });
		queue({ icon: value });
	};
	const changeCover = (patch: { cover?: string | null; coverY?: number }) => {
		setCover((c) => ({
			value: patch.cover !== undefined ? patch.cover : c.value,
			y: patch.coverY ?? c.y,
		}));
		queue(patch);
	};

	return (
		<>
			{/* the cover, icon and title stay put while the page scrolls under them */}
			<div className={cn("note-head", cover.value && "has-cover")}>
				{cover.value && (
					<NoteCover
						slug={slug}
						noteId={note.id}
						cover={cover.value}
						coverY={cover.y}
						editable={editable}
						onChange={changeCover}
					/>
				)}
				<div className={cn("note-page", cover.value && "has-cover")}>
					{status === "conflict" && (
						<div className="note-banner" role="alert">
							<span
								className="icon-[solar--danger-triangle-linear] size-4"
								aria-hidden="true"
							/>
							Someone else changed this page. Reload to see their version; your
							last changes weren't saved.
							<button
								type="button"
								className="btn btn-secondary btn-sm"
								onClick={() => window.location.reload()}
							>
								Reload
							</button>
						</div>
					)}
					{icon && (
						<IconMenu icon={icon} onPick={setIconTo} disabled={!editable}>
							<button
								type="button"
								className="note-icon"
								aria-label="Change icon"
							>
								{icon}
							</button>
						</IconMenu>
					)}
					{editable && (!icon || !cover.value) && (
						<div className="note-adds">
							{!icon && (
								<IconMenu icon={icon} onPick={setIconTo}>
									<button type="button">
										<span
											className="icon-[solar--emoji-funny-circle-linear] size-4"
											aria-hidden="true"
										/>
										Add icon
									</button>
								</IconMenu>
							)}
							{!cover.value && (
								<button
									type="button"
									onClick={() =>
										changeCover({ cover: randomGalleryCover(), coverY: 50 })
									}
								>
									<span
										className="icon-[solar--gallery-wide-linear] size-4"
										aria-hidden="true"
									/>
									Add cover
								</button>
							)}
						</div>
					)}
					<TopbarSlot>
						<NoteActions
							slug={slug}
							note={live}
							saving={status === "saving"}
							failed={status === "error"}
							isAuthor={note.isAuthor}
							onAdd={onAdd}
						/>
					</TopbarSlot>
					<textarea
						className="note-title"
						value={title}
						placeholder="Untitled"
						maxLength={200}
						readOnly={!editable}
						rows={1}
						aria-label="Page title"
						onChange={(e) => {
							const value = e.target.value.replace(/\n/g, "");
							setTitle(value);
							showInSidebar({ title: value });
							queue({ title: value });
						}}
						onKeyDown={(e) => {
							// Enter moves into the body, like Notion
							if (e.key === "Enter") {
								e.preventDefault();
								editor?.commands.focus("start");
							}
						}}
						ref={(el) => {
							if (!el) return;
							el.style.height = "auto";
							el.style.height = `${el.scrollHeight}px`;
						}}
					/>
				</div>
			</div>
			<div className="note-page note-page-body">
				{editor && editable && <SelectionMenu editor={editor} />}
				{editor && editable && <BlockToolbar editor={editor} />}
				{/* rendered before the editor starts: the drag-handle extension looks it up by id */}
				{editable && <BlockHandle editor={editor} />}
				{editor && editable && (
					<InsertDialog slug={slug} noteId={note.id} editor={editor} />
				)}
				{/* the editor starts just after the page renders; hold its place meanwhile */}
				{!editor && (
					<div className="note-body-sk" aria-busy="true">
						<span className="sr">Loading page</span>
						{[94, 100, 82, 0, 68, 90, 56].map((w, i) =>
							w ? (
								// oxlint-disable-next-line react/no-array-index-key -- fixed placeholder lines
								<span key={i} className="sk" style={{ width: `${w}%` }} />
							) : (
								// oxlint-disable-next-line react/no-array-index-key -- fixed placeholder lines
								<span key={i} style={{ height: 8 }} />
							),
						)}
					</div>
				)}
				<EditorContent editor={editor} className="note-body" />
				{editor && editable && <NoteTail editor={editor} />}
				{editor && calloutAt && (
					<CalloutMenu
						at={calloutAt.rect}
						current={calloutAt.variant}
						onPick={(variant) =>
							editor.view.dispatch(
								editor.state.tr.setNodeAttribute(
									calloutAt.pos,
									"variant",
									variant,
								),
							)
						}
						onClose={() => setCalloutAt(null)}
					/>
				)}
				{emojiAt && (
					<NoteEmojiPopover
						at={emojiAt.rect}
						onPick={emojiAt.pick}
						onClose={() => setEmojiAt(null)}
					/>
				)}
				{editor && words > 0 && (
					<p className="note-stats faint">
						{words} {words === 1 ? "word" : "words"} ·{" "}
						{Math.max(1, Math.round(words / 230))} min read
					</p>
				)}
			</div>
		</>
	);
}

/**
 * The space under the page: a tap there continues on a new line at the end, so a page ending in
 * an image or table can still grow. Touch screens never see the hover handle, so it also holds
 * the + that opens the / menu.
 */
function NoteTail({ editor }: { editor: Editor }) {
	const newLine = (slash: boolean) => {
		const { doc } = editor.state;
		const last = doc.lastChild;
		const chain = editor.chain();
		if (last?.type.name !== "paragraph" || last.content.size > 0)
			chain.insertContentAt(doc.content.size, { type: "paragraph" });
		chain.focus("end");
		if (slash) chain.insertContent("/");
		chain.run();
	};
	return (
		// oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a pointer shortcut; the button and Enter in the text do the same
		<div
			className="note-tail"
			onClick={(e) => e.target === e.currentTarget && newLine(false)}
		>
			<button
				type="button"
				className="note-tail-add"
				onClick={() => newLine(true)}
			>
				<span
					className="icon-[hugeicons--plus-sign] size-4"
					aria-hidden="true"
				/>
				Add a block
			</button>
		</div>
	);
}

/**
 * Notion's block handle: + adds a block below (and opens the / menu), ⋮⋮ drags the block
 * or, on click, opens the block menu. The drag-handle extension finds this element by id,
 * moves it beside the hovered block and starts the drag; every part carries "drag-handle"
 * so moving onto + or ⋮⋮ doesn't count as leaving the editor.
 */
function BlockHandle({ editor }: { editor: Editor | null }) {
	const handle = useRef<HTMLDivElement>(null);
	const block = useRef<{ pos: number; size: number } | null>(null);
	const [menuOpen, setMenuOpen] = useState(false);

	/** The top-level block beside the handle right now. */
	const blockBeside = () => {
		const box = handle.current?.getBoundingClientRect();
		if (!editor || !box) return null;
		const hit = editor.view.posAtCoords({
			left: box.right + 60,
			top: box.top + 12,
		});
		if (!hit) return null;
		const at = hit.inside >= 0 ? hit.inside : hit.pos;
		const $at = editor.state.doc.resolve(at);
		const pos = $at.depth ? $at.before(1) : at;
		const node = editor.state.doc.nodeAt(pos);
		return node ? { pos, size: node.nodeSize } : null;
	};
	const openMenu = () => {
		block.current = blockBeside();
		if (block.current) setMenuOpen(true);
	};
	const at = () => block.current;

	return (
		<div
			ref={handle}
			id={HANDLE_ID}
			className="block-handle drag-handle"
			hidden={!editor}
		>
			<button
				type="button"
				className="ibtn ibtn-xs drag-handle"
				aria-label="Add a block below"
				data-tip="Add a block below"
				draggable={false}
				onClick={() => {
					const b = blockBeside();
					if (!editor || !b) return;
					const end = b.pos + b.size;
					editor
						.chain()
						.insertContentAt(end, { type: "paragraph" })
						.focus(end + 1)
						.insertContent("/")
						.run();
				}}
			>
				<span
					className="icon-[hugeicons--plus-sign] size-4 drag-handle"
					aria-hidden="true"
				/>
			</button>
			{/* some browsers won't start a drag from a <button>; role, tabIndex and keys give it button behaviour */}
			<span
				role="button"
				tabIndex={0}
				className="ibtn ibtn-xs grip drag-handle"
				aria-label="Drag to move, or click for block options"
				data-tip="Drag to move · Click for options"
				onClick={openMenu}
				onKeyDown={(e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						openMenu();
					}
				}}
			>
				<span
					className="icon-[hugeicons--drag-drop-vertical] size-4 drag-handle"
					aria-hidden="true"
				/>
			</span>
			<Menu open={menuOpen} onOpenChange={setMenuOpen}>
				<MenuTrigger asChild>
					<span className="block-anchor" aria-hidden="true" />
				</MenuTrigger>
				<MenuContent width={220} align="start">
					<div className="mh">Turn into</div>
					{SLASH_COMMANDS.filter((c) => c.title !== "Divider").map((c) => (
						<MenuItem
							key={c.title}
							icon={c.icon}
							onSelect={() => {
								const b = at();
								if (b && editor)
									c.run(
										editor
											.chain()
											.focus()
											.setTextSelection(b.pos + 1),
									).run();
							}}
						>
							{c.title}
						</MenuItem>
					))}
					<MenuSeparator />
					<MenuItem
						icon="icon-[solar--arrow-up-linear]"
						onSelect={() => {
							const b = at();
							if (b && editor) moveBlock(editor, b.pos, -1);
						}}
					>
						Move up
					</MenuItem>
					<MenuItem
						icon="icon-[solar--arrow-down-linear]"
						onSelect={() => {
							const b = at();
							if (b && editor) moveBlock(editor, b.pos, 1);
						}}
					>
						Move down
					</MenuItem>
					<MenuItem
						icon="icon-[solar--copy-linear]"
						onSelect={() => {
							const b = at();
							const node = b && editor?.state.doc.nodeAt(b.pos);
							if (b && node && editor)
								editor.view.dispatch(
									editor.state.tr.insert(b.pos + b.size, node),
								);
						}}
					>
						Duplicate
					</MenuItem>
					<MenuItem
						icon="icon-[solar--trash-bin-trash-linear]"
						danger
						onSelect={() => {
							const b = at();
							if (b && editor)
								editor.view.dispatch(
									editor.state.tr.delete(b.pos, b.pos + b.size),
								);
						}}
					>
						Delete
					</MenuItem>
				</MenuContent>
			</Menu>
		</div>
	);
}

/** The toolbar over selected text: style, bold/italic/underline/strike, link, align, highlight. */
function SelectionMenu({ editor }: { editor: Editor }) {
	const [linking, setLinking] = useState(false);
	const [href, setHref] = useState("");
	const on = useEditorState({
		editor,
		selector: ({ editor: e }) => ({
			bold: e.isActive("bold"),
			italic: e.isActive("italic"),
			underline: e.isActive("underline"),
			strike: e.isActive("strike"),
			code: e.isActive("code"),
			highlight: e.isActive("highlight"),
			textColor: (e.getAttributes("textStyle").color as string | null) ?? null,
			bgColor: e.isActive("highlight")
				? ((e.getAttributes("highlight").color as string | null) ?? "default")
				: null,
			link: e.isActive("link"),
			h1: e.isActive("heading", { level: 1 }),
			h2: e.isActive("heading", { level: 2 }),
			h3: e.isActive("heading", { level: 3 }),
			center: e.isActive({ textAlign: "center" }),
			right: e.isActive({ textAlign: "right" }),
		}),
	});
	const chain = () => editor.chain().focus();
	const btn = (
		label: string,
		icon: string,
		active: boolean,
		run: () => void,
	) => (
		<button
			type="button"
			className={cn("ibtn ibtn-sm", active && "on")}
			aria-label={label}
			aria-pressed={active}
			data-tip={label}
			onMouseDown={(e) => e.preventDefault()}
			onClick={run}
		>
			<span className={cn(icon, "size-4")} aria-hidden="true" />
		</button>
	);

	return (
		<BubbleMenu
			editor={editor}
			options={{ placement: "top" }}
			className="bmenu"
			// selected text only: a picked image or card gets the block toolbar instead
			shouldShow={({ editor: e, view, state }) =>
				e.isEditable &&
				view.hasFocus() &&
				!state.selection.empty &&
				!(state.selection instanceof NodeSelection)
			}
		>
			{linking ? (
				<form
					className="row"
					style={{ gap: 4 }}
					onSubmit={(e) => {
						e.preventDefault();
						const url = href.trim();
						if (!url) chain().unsetLink().run();
						else if (/^(https?:|mailto:)/i.test(url))
							chain().extendMarkRange("link").setLink({ href: url }).run();
						else
							chain()
								.extendMarkRange("link")
								.setLink({ href: `https://${url}` })
								.run();
						setLinking(false);
					}}
				>
					<input
						className="input input-sm"
						placeholder="Paste a link"
						value={href}
						// oxlint-disable-next-line jsx-a11y/no-autofocus -- the link field is the only thing in the menu now
						autoFocus
						onChange={(e) => setHref(e.target.value)}
						onKeyDown={(e) => e.key === "Escape" && setLinking(false)}
					/>
					<button type="submit" className="btn btn-sm btn-primary">
						Link
					</button>
				</form>
			) : (
				<>
					<Menu>
						<MenuTrigger
							className="btn btn-ghost btn-sm"
							onMouseDown={(e) => e.preventDefault()}
						>
							{on.h1
								? "Heading 1"
								: on.h2
									? "Heading 2"
									: on.h3
										? "Heading 3"
										: "Text"}
							<span
								className="icon-[solar--alt-arrow-down-linear] size-3"
								aria-hidden="true"
							/>
						</MenuTrigger>
						<MenuContent width={160} align="start">
							{(
								[
									["Text", () => chain().setParagraph().run()],
									[
										"Heading 1",
										() => chain().toggleHeading({ level: 1 }).run(),
									],
									[
										"Heading 2",
										() => chain().toggleHeading({ level: 2 }).run(),
									],
									[
										"Heading 3",
										() => chain().toggleHeading({ level: 3 }).run(),
									],
									["Bulleted list", () => chain().toggleBulletList().run()],
									["Numbered list", () => chain().toggleOrderedList().run()],
									["To-do list", () => chain().toggleTaskList().run()],
									["Quote", () => chain().toggleBlockquote().run()],
									["Code block", () => chain().toggleCodeBlock().run()],
								] as const
							).map(([label, run]) => (
								<button
									key={label}
									type="button"
									className="mi"
									style={{ width: "100%" }}
									onClick={run}
								>
									{label}
								</button>
							))}
						</MenuContent>
					</Menu>
					<span className="bsep" />
					{btn("Bold", "icon-[solar--text-bold-linear]", on.bold, () =>
						chain().toggleBold().run(),
					)}
					{btn("Italic", "icon-[solar--text-italic-linear]", on.italic, () =>
						chain().toggleItalic().run(),
					)}
					{btn(
						"Underline",
						"icon-[solar--text-underline-linear]",
						on.underline,
						() => chain().toggleUnderline().run(),
					)}
					{btn(
						"Strikethrough",
						"icon-[solar--text-cross-linear]",
						on.strike,
						() => chain().toggleStrike().run(),
					)}
					{btn("Code", "icon-[solar--code-linear]", on.code, () =>
						chain().toggleCode().run(),
					)}
					<Menu>
						<MenuTrigger
							className={cn(
								"ibtn ibtn-sm",
								(on.textColor || on.highlight) && "on",
							)}
							aria-label="Colour"
							data-tip="Colour"
							onMouseDown={(e) => e.preventDefault()}
						>
							<span
								className="icon-[solar--pallete-2-linear] size-4"
								aria-hidden="true"
							/>
						</MenuTrigger>
						<MenuContent width={236} align="start">
							<div className="mh">Text colour</div>
							<div className="swatches">
								<Swatch
									label="Default"
									on={!on.textColor}
									onPick={() =>
										chain()
											.setMark("textStyle", { color: null })
											.removeEmptyTextStyle()
											.run()
									}
								/>
								{NOTE_COLORS.map((c) => (
									<Swatch
										key={c}
										color={c}
										label={c}
										on={on.textColor === c}
										onPick={() =>
											chain().setMark("textStyle", { color: c }).run()
										}
									/>
								))}
							</div>
							<div className="mh">Background</div>
							<div className="swatches">
								<Swatch
									label="None"
									bg
									on={!on.bgColor}
									onPick={() => chain().unsetHighlight().run()}
								/>
								{NOTE_COLORS.map((c) => (
									<Swatch
										key={c}
										color={c}
										bg
										label={c}
										on={on.bgColor === c}
										onPick={() => chain().setHighlight({ color: c }).run()}
									/>
								))}
							</div>
						</MenuContent>
					</Menu>
					{btn("Link", "icon-[solar--link-linear]", on.link, () => {
						setHref(editor.getAttributes("link").href ?? "");
						setLinking(true);
					})}
					<span className="bsep" />
					{btn(
						"Align left",
						"icon-[solar--align-left-linear]",
						!on.center && !on.right,
						() => chain().setTextAlign("left").run(),
					)}
					{btn(
						"Align center",
						"icon-[solar--align-horizontal-center-linear]",
						on.center,
						() => chain().setTextAlign("center").run(),
					)}
					{btn(
						"Align right",
						"icon-[solar--align-right-linear]",
						on.right,
						() => chain().setTextAlign("right").run(),
					)}
				</>
			)}
		</BubbleMenu>
	);
}

/** One colour choice in the Colour menu: an "A" in that colour, or a filled square for backgrounds. */
function Swatch({
	color,
	label,
	bg = false,
	on,
	onPick,
}: {
	color?: string;
	label: string;
	bg?: boolean;
	on: boolean;
	onPick: () => void;
}) {
	const name = `${label[0]?.toUpperCase()}${label.slice(1)}`;
	return (
		<button
			type="button"
			className={cn("swatch", bg && "bg", on && "on")}
			data-color={color}
			aria-label={bg ? `${name} background` : `${name} text`}
			aria-pressed={on}
			data-tip={name}
			onMouseDown={(e) => e.preventDefault()}
			onClick={onPick}
		>
			A
		</button>
	);
}
