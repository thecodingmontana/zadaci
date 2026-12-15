"use dom";

import "@zadaci/shared/ui.css";
import "@zadaci/shared/notes/notes.css";
import "katex/dist/katex.min.css";
import "./icons.generated.css";
import "./editor.css";
import {
	Details,
	DetailsContent,
	DetailsSummary,
} from "@tiptap/extension-details";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Mathematics from "@tiptap/extension-mathematics";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import Typography from "@tiptap/extension-typography";
import Youtube from "@tiptap/extension-youtube";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { NotePerson } from "@zadaci/shared/graphql/note-operations";
import {
	Callout,
	EMOJI_EVENT,
	Embed,
	FILE_EVENT,
	INSERT_EVENT,
	type InsertKind,
	MediaLayout,
	NoteFile,
} from "@zadaci/shared/notes/blocks";
import { ColorHighlight, TextColor } from "@zadaci/shared/notes/colors";
import { watchMediaLoading } from "@zadaci/shared/notes/media-loading";
import { peopleMention } from "@zadaci/shared/notes/mention";
import { SlashCommands } from "@zadaci/shared/notes/slash-menu";
import { coverBackground } from "@zadaci/shared/lib/note-covers";
import { cn } from "@zadaci/shared/lib/utils";
import { type EmbedCard, ItemEmbed, LinkCard, TableOfContents } from "./blocks";
import { CodeBlock } from "./code-block";

// A note's page in the app: the website's editor (its blocks, "/" menu, "@" people and styles
// from @zadaci/shared/notes), run as web code in a webview by Expo. It only edits: the native
// screen (app/notes/[id].tsx) saves what `onChange` hands it, through the app's data layer.

// typing is sent this long after it stops, so the bridge isn't crossed on every key
const SEND_MS = 400;

/** What a block asks the app for: a link, an item, an image, a file, an emoji or a formula. */
export type BlockAsk = {
	kind: InsertKind | "file" | "audio" | "emoji" | "math";
	/** the formula being changed */
	latex?: string;
};
/** The app's answer: a block (or text) for the cursor, or a formula ("" removes it). */
export type BlockAnswer =
	| { content: Record<string, unknown> | string }
	| { latex: string };

export type NotePatch = {
	title?: string;
	doc?: unknown;
	icon?: string | null;
	cover?: string | null;
	coverY?: number;
};

export default function NoteEditor({
	doc,
	title: startTitle,
	icon: startIcon,
	cover: startCover,
	coverY: startCoverY,
	editable,
	dark,
	accent,
	people,
	onChange,
	onBlocked,
	openLink,
	openItem,
	pickIcon,
	pickCover,
	askBlock,
	lookup,
	onReady,
}: {
	/** the page when the editor opens; later changes to it are ignored (it's the editor's now) */
	doc: unknown;
	title: string;
	icon: string | null;
	cover: string | null;
	coverY: number;
	editable: boolean;
	dark: boolean;
	/** the app's accent name (ui.css data-accent) */
	accent: string;
	people: NotePerson[];
	onChange: (patch: NotePatch) => Promise<void>;
	/** the page has something this editor doesn't know: it stays read-only and never saves */
	onBlocked: () => Promise<void>;
	openLink: (url: string) => Promise<void>;
	openItem: (kind: string, id: string) => Promise<void>;
	/** the app's emoji sheet: an emoji, null to remove it, undefined when closed */
	pickIcon: (hasIcon: boolean) => Promise<string | null | undefined>;
	/** the app's cover sheet: a cover, null to remove it, undefined when closed */
	pickCover: (hasCover: boolean) => Promise<string | null | undefined>;
	/** the app's sheet for a block's link, item, image, file, emoji or formula */
	askBlock: (ask: BlockAsk) => Promise<BlockAnswer | undefined>;
	/** a task, project or bookmark card's live details, as this reader may see them */
	lookup: (kind: string, id: string) => Promise<EmbedCard | null>;
	/** the page is drawn: the app keeps its skeleton over the web view until then */
	onReady?: () => Promise<void>;
	dom?: import("expo/dom").DOMProps;
}) {
	const [title, setTitle] = useState(startTitle);
	const [icon, setIcon] = useState(startIcon);
	const [cover, setCover] = useState(startCover);
	const [coverY, setCoverY] = useState(startCoverY);
	// Reposition: where the image sits while it's dragged (null when not repositioning)
	const [moving, setMoving] = useState<number | null>(null);
	const drag = useRef<{ y: number; start: number } | null>(null);
	const [blocked, setBlocked] = useState(false);
	const pending = useRef<NotePatch>({});
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const send = () => {
		clearTimeout(timer.current);
		const patch = pending.current;
		pending.current = {};
		if (Object.keys(patch).length) void onChange(patch);
	};
	const queue = (patch: NotePatch) => {
		pending.current = { ...pending.current, ...patch };
		clearTimeout(timer.current);
		timer.current = setTimeout(send, SEND_MS);
	};
	// the "@" picker and the callbacks read the latest props each time
	const latest = useRef({
		people,
		openLink,
		openItem,
		askBlock,
		lookup,
		onReady,
	});
	useLayoutEffect(() => {
		latest.current = { people, openLink, openItem, askBlock, lookup, onReady };
	});
	const canEdit = editable && !blocked;

	const editor = useEditor({
		immediatelyRender: false,
		editable: canEdit,
		content: (doc as object | null) ?? undefined,
		// a block or field this editor doesn't know would be dropped on save: stop instead
		enableContentCheck: true,
		onContentError: ({ editor: e }) => {
			e.setEditable(false, false);
			setBlocked(true);
			void onBlocked();
		},
		extensions: [
			StarterKit.configure({
				heading: { levels: [1, 2, 3] },
				link: { openOnClick: false, autolink: true },
				trailingNode: false,
				codeBlock: false,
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
			TableKit,
			Details.configure({ persist: true }),
			DetailsSummary,
			DetailsContent,
			Callout,
			Embed,
			MediaLayout,
			NoteFile,
			TableOfContents,
			// oxlint-disable-next-line react/refs -- the editor calls these later, not during render
			peopleMention(() => latest.current.people),
			Mathematics.configure({
				inlineOptions: {
					onClick: (node, pos) => editMath("inline", node, pos),
				},
				blockOptions: { onClick: (node, pos) => editMath("block", node, pos) },
				katexOptions: { throwOnError: false },
			}),
			Typography,
			// oxlint-disable-next-line react/refs -- the editor calls these later, not during render
			ItemEmbed.configure({
				open: (kind, id) => void latest.current.openItem(kind, id),
				lookup: (kind, id) => latest.current.lookup(kind, id),
			}),
			// oxlint-disable-next-line react/refs -- the editor calls these later, not during render
			LinkCard.configure({
				open: (url) => void latest.current.openLink(url),
			}),
		],
		onUpdate: ({ editor: e, transaction }) => {
			if (transaction.docChanged) queue({ doc: e.getJSON() });
		},
	});

	useEffect(() => {
		editor?.setEditable(canEdit, false);
	}, [editor, canEdit]);
	// a formula opens the app's formula sheet (as the website's prompt); empty removes it
	const editorRef = useRef(editor);
	useLayoutEffect(() => {
		editorRef.current = editor;
	});
	async function editMath(
		kind: "inline" | "block",
		node: { attrs: Record<string, unknown> },
		pos: number,
	) {
		const ed = editorRef.current;
		if (!ed?.isEditable) return;
		const answer = await latest.current.askBlock({
			kind: "math",
			latex: String(node.attrs.latex ?? ""),
		});
		if (!answer || !("latex" in answer)) return;
		const latex = answer.latex.trim();
		const chain = ed.chain().setNodeSelection(pos);
		if (!latex)
			(kind === "inline"
				? chain.deleteInlineMath()
				: chain.deleteBlockMath()
			).run();
		else
			(kind === "inline"
				? chain.updateInlineMath({ latex })
				: chain.updateBlockMath({ latex })
			).run();
	}
	// the "/" blocks that ask for something first (a link, an item, a file, an emoji): the app's
	// sheet answers, and the block goes where the cursor was
	useEffect(() => {
		if (!editor || !canEdit) return;
		const ask = (kind: BlockAsk["kind"]) => async () => {
			const answer = await latest.current.askBlock({ kind });
			if (!answer || !("content" in answer) || editor.isDestroyed) return;
			editor.chain().focus().insertContent(answer.content).run();
		};
		const onInsert = (e: Event) =>
			void ask((e as CustomEvent<InsertKind>).detail)();
		const onFile = (e: Event) =>
			void ask((e as CustomEvent<"file" | "audio">).detail)();
		const onEmoji = () => void ask("emoji")();
		window.addEventListener(INSERT_EVENT, onInsert);
		window.addEventListener(FILE_EVENT, onFile);
		window.addEventListener(EMOJI_EVENT, onEmoji);
		return () => {
			window.removeEventListener(INSERT_EVENT, onInsert);
			window.removeEventListener(FILE_EVENT, onFile);
			window.removeEventListener(EMOJI_EVENT, onEmoji);
		};
	}, [editor, canEdit]);
	useEffect(
		() => (editor ? watchMediaLoading(editor.view.dom) : undefined),
		[editor],
	);
	// before the first paint, so a dark page never shows light first
	useLayoutEffect(() => {
		document.documentElement.classList.toggle("dark", dark);
		if (accent === "orange") delete document.documentElement.dataset.accent;
		else document.documentElement.dataset.accent = accent;
	}, [dark, accent]);
	const told = useRef(false);
	useEffect(() => {
		if (!editor || told.current) return;
		told.current = true;
		requestAnimationFrame(() => void latest.current.onReady?.());
	}, [editor]);
	// leaving the page (or the app going to the background) sends what's waiting
	useEffect(() => {
		const onHide = () => {
			if (document.visibilityState === "hidden") send();
		};
		document.addEventListener("visibilitychange", onHide);
		return () => {
			document.removeEventListener("visibilitychange", onHide);
			send();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps -- register once; send reads refs
	}, []);
	// links in the text open in the phone's browser, not in this webview
	useEffect(() => {
		const onClick = (e: MouseEvent) => {
			const a = (e.target as Element | null)?.closest?.("a[href]");
			if (!a) return;
			e.preventDefault();
			void latest.current.openLink((a as HTMLAnchorElement).href);
		};
		document.addEventListener("click", onClick);
		return () => document.removeEventListener("click", onClick);
	}, []);

	const chooseIcon = async () => {
		const picked = await pickIcon(!!icon);
		if (picked === undefined) return;
		setIcon(picked);
		queue({ icon: picked });
	};
	const chooseCover = async () => {
		const picked = await pickCover(!!cover);
		if (picked === undefined) return;
		setCover(picked);
		setCoverY(50);
		setMoving(null);
		queue({ cover: picked, coverY: 50 });
	};
	const coverStyle = cover ? coverBackground(cover, moving ?? coverY) : null;
	const isImage = !!cover && !cover.startsWith("gallery:");

	return (
		<div className="app-note">
			{/* the cover, icon and title stay put while the page scrolls under them, as on the website */}
			<div className={cn("note-head", coverStyle && "has-cover")}>
				{coverStyle && (
					// as the website's NoteCover: Change cover, and Reposition by dragging the image
					<div
						className={cn("note-cover", moving !== null && "moving")}
						style={{
							...coverStyle,
							touchAction: moving !== null ? "none" : undefined,
						}}
						onPointerDown={(e) => {
							if (
								moving === null ||
								(e.target as HTMLElement).closest(".cover-acts")
							)
								return;
							e.currentTarget.setPointerCapture(e.pointerId);
							drag.current = { y: e.clientY, start: moving };
						}}
						onPointerMove={(e) => {
							if (!drag.current) return;
							// dragging down shows more of the top of the image
							const dy = e.clientY - drag.current.y;
							const next =
								drag.current.start - (dy / e.currentTarget.clientHeight) * 100;
							setMoving(Math.round(Math.min(100, Math.max(0, next))));
						}}
						onPointerUp={() => {
							drag.current = null;
						}}
					>
						{moving !== null && (
							<span className="cover-hint">Drag image to reposition</span>
						)}
						{canEdit && (
							<div className="cover-acts">
								{moving !== null ? (
									<>
										<button
											type="button"
											onClick={() => {
												setCoverY(moving);
												queue({ coverY: moving });
												setMoving(null);
											}}
										>
											Save position
										</button>
										<button type="button" onClick={() => setMoving(null)}>
											Cancel
										</button>
									</>
								) : (
									<>
										<button type="button" onClick={() => void chooseCover()}>
											Change cover
										</button>
										{isImage && (
											<button type="button" onClick={() => setMoving(coverY)}>
												Reposition
											</button>
										)}
									</>
								)}
							</div>
						)}
					</div>
				)}
				<div className={cn("note-page", coverStyle && "has-cover")}>
					{blocked && (
						<div className="note-banner" role="alert">
							<span
								className="icon-[solar--danger-triangle-linear] size-4"
								aria-hidden="true"
							/>
							This page has a block the app can't edit yet. Open it on the
							website to edit; here it's read-only.
						</div>
					)}
					{icon && (
						<button
							type="button"
							className="note-icon"
							aria-label="Change icon"
							disabled={!canEdit}
							onClick={() => void chooseIcon()}
						>
							{icon}
						</button>
					)}
					{canEdit && (!icon || !coverStyle) && (
						<div className="note-adds">
							{!icon && (
								<button type="button" onClick={() => void chooseIcon()}>
									<span
										className="icon-[solar--emoji-funny-circle-linear] size-4"
										aria-hidden="true"
									/>
									Add icon
								</button>
							)}
							{!coverStyle && (
								<button type="button" onClick={() => void chooseCover()}>
									<span
										className="icon-[solar--gallery-wide-linear] size-4"
										aria-hidden="true"
									/>
									Add cover
								</button>
							)}
						</div>
					)}
					<textarea
						className="note-title"
						value={title}
						placeholder="Untitled"
						maxLength={200}
						readOnly={!canEdit}
						rows={1}
						aria-label="Page title"
						onChange={(e) => {
							const value = e.target.value.replace(/\n/g, "");
							setTitle(value);
							queue({ title: value });
						}}
						onKeyDown={(e) => {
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
				<EditorContent editor={editor} className="note-body" />
			</div>
		</div>
	);
}
