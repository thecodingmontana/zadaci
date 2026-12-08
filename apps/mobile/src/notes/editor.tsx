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
import { useEffect, useRef, useState } from "react";
import type { NotePerson } from "@zadaci/shared/graphql/note-operations";
import {
	Callout,
	Embed,
	MediaLayout,
	NoteFile,
} from "@zadaci/shared/notes/blocks";
import { ColorHighlight, TextColor } from "@zadaci/shared/notes/colors";
import { watchMediaLoading } from "@zadaci/shared/notes/media-loading";
import { peopleMention } from "@zadaci/shared/notes/mention";
import { SlashCommands } from "@zadaci/shared/notes/slash-menu";
import { coverBackground } from "@zadaci/shared/lib/note-covers";
import { cn } from "@zadaci/shared/lib/utils";
import { CodeBlock, ItemEmbed, LinkCard, TableOfContents } from "./blocks";

// A note's page in the app: the website's editor (its blocks, "/" menu, "@" people and styles
// from @zadaci/shared/notes), run as web code in a webview by Expo. It only edits: the native
// screen (app/notes/[id].tsx) saves what `onChange` hands it, through the app's data layer.

// "/" entries that need pickers the app doesn't have yet (uploads, embeds, a formula prompt)
const NOT_YET = [
	"Image",
	"YouTube",
	"Embed",
	"File",
	"Audio",
	"Task",
	"Bookmark",
	"Project",
	"Link",
	"Emoji",
	"Math",
	"Inline math",
];
// typing is sent this long after it stops, so the bridge isn't crossed on every key
const SEND_MS = 400;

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
	people,
	onChange,
	onBlocked,
	openLink,
	openItem,
	pickIcon,
	pickCover,
}: {
	/** the page when the editor opens; later changes to it are ignored (it's the editor's now) */
	doc: unknown;
	title: string;
	icon: string | null;
	cover: string | null;
	coverY: number;
	editable: boolean;
	dark: boolean;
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
	const latest = useRef({ people, openLink, openItem });
	latest.current = { people, openLink, openItem };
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
			SlashCommands.configure({ hide: NOT_YET }),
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
			peopleMention(() => latest.current.people),
			Mathematics.configure({ katexOptions: { throwOnError: false } }),
			Typography,
			ItemEmbed.configure({
				open: (kind, id) => void latest.current.openItem(kind, id),
			}),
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
	useEffect(
		() => (editor ? watchMediaLoading(editor.view.dom) : undefined),
		[editor],
	);
	useEffect(() => {
		document.documentElement.classList.toggle("dark", dark);
	}, [dark]);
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
