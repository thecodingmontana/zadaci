import CodeBlockBase from "@tiptap/extension-code-block";
import { mergeAttributes, Node } from "@tiptap/react";

// The blocks whose website versions draw with website-only parts (Shiki, live task cards, a
// Radix menu): the same names and fields, drawn simply, so a page keeps every one of them when
// the app saves it. Everything else comes from @zadaci/shared/notes, as on the website.

const KIND: Record<string, string> = {
	task: "Task",
	bookmark: "Bookmark",
	project: "Project",
	note: "Page",
};
const hostOf = (url: string) => {
	try {
		return new URL(url).hostname.replace(/^www\./, "");
	} catch {
		return url;
	}
};
const el = (tag: string, className: string, text?: string) => {
	const node = document.createElement(tag);
	node.className = className;
	if (text) node.textContent = text;
	return node;
};

/** A code block, keeping the website's theme and wrap choices (highlighting stays on the website). */
export const CodeBlock = CodeBlockBase.extend({
	addAttributes() {
		return {
			...this.parent?.(),
			themes: { default: null, rendered: false },
			wrap: {
				default: false,
				parseHTML: (e: HTMLElement) => e.hasAttribute("data-wrap"),
				renderHTML: (attrs: { wrap?: boolean }) =>
					attrs.wrap ? { "data-wrap": "" } : {},
			},
		};
	},
});

/** A task, bookmark, project or page shown as a card; tapping it calls `open(kind, id)`. */
export const ItemEmbed = Node.create<{
	open: (kind: string, id: string) => void;
}>({
	name: "itemEmbed",
	group: "block",
	atom: true,
	draggable: true,
	addOptions() {
		return { open: () => {} };
	},
	addAttributes() {
		return { kind: { default: "task" }, id: { default: "" } };
	},
	parseHTML() {
		return [
			{
				tag: 'div[data-type="item-embed"]',
				getAttrs: (e) => ({
					kind: e.getAttribute("data-kind"),
					id: e.getAttribute("data-id"),
				}),
			},
		];
	},
	renderHTML({ node, HTMLAttributes }) {
		return [
			"div",
			mergeAttributes(HTMLAttributes, {
				"data-type": "item-embed",
				"data-kind": node.attrs.kind,
				"data-id": node.attrs.id,
			}),
		];
	},
	addNodeView() {
		return ({ node }) => {
			const dom = el("div", "item-embed-wrap");
			const card = el("button", "item-embed");
			card.setAttribute("type", "button");
			card.contentEditable = "false";
			card.append(
				el("span", "item-embed-title", KIND[node.attrs.kind] ?? "Item"),
				el("span", "item-embed-sub", "Tap to open"),
			);
			card.onclick = () => this.options.open(node.attrs.kind, node.attrs.id);
			dom.append(card);
			return { dom };
		};
	},
});

/** A link saved as a card: its title, site and picture; tapping it calls `open(url)`. */
export const LinkCard = Node.create<{ open: (url: string) => void }>({
	name: "linkCard",
	group: "block",
	atom: true,
	draggable: true,
	addOptions() {
		return { open: () => {} };
	},
	addAttributes() {
		return {
			url: { default: "" },
			title: { default: null },
			site: { default: null },
			image: { default: null },
		};
	},
	parseHTML() {
		return [
			{
				tag: 'div[data-type="link-card"]',
				getAttrs: (e) => ({ url: e.getAttribute("data-url") }),
			},
		];
	},
	renderHTML({ node, HTMLAttributes }) {
		return [
			"div",
			mergeAttributes(HTMLAttributes, {
				"data-type": "link-card",
				"data-url": node.attrs.url,
			}),
		];
	},
	addNodeView() {
		return ({ node }) => {
			const { url, title, site, image } = node.attrs;
			const dom = el("div", "item-embed-wrap");
			const card = el("button", "link-card");
			card.setAttribute("type", "button");
			card.contentEditable = "false";
			const text = el("span", "link-card-text");
			text.append(
				el("span", "item-embed-title", title || url),
				el("span", "item-embed-sub", site || hostOf(url)),
			);
			card.append(text);
			if (image) {
				const img = document.createElement("img");
				img.src = image;
				img.alt = "";
				img.loading = "lazy";
				card.append(img);
			}
			card.onclick = () => this.options.open(url);
			dom.append(card);
			return { dom };
		};
	},
});

/** The page's headings, kept current; tapping one scrolls to it. */
export const TableOfContents = Node.create({
	name: "toc",
	group: "block",
	atom: true,
	draggable: true,
	parseHTML() {
		return [{ tag: 'div[data-type="toc"]' }];
	},
	renderHTML() {
		return ["div", { "data-type": "toc", class: "note-toc" }];
	},
	addNodeView() {
		return ({ editor }) => {
			const dom = el("div", "note-toc");
			dom.contentEditable = "false";
			const draw = () => {
				const items: HTMLElement[] = [];
				editor.state.doc.descendants((node, pos) => {
					if (node.type.name !== "heading") return true;
					const b = el(
						"button",
						"note-toc-item",
						node.textContent || "Untitled",
					);
					b.setAttribute("type", "button");
					b.style.paddingLeft = `${8 + (node.attrs.level - 1) * 16}px`;
					b.onclick = () =>
						(editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({
							behavior: "smooth",
							block: "start",
						});
					items.push(b);
					return false;
				});
				dom.replaceChildren(
					el("div", "note-toc-title", "Contents"),
					...(items.length
						? items
						: [
								el(
									"p",
									"faint note-toc-empty",
									"Add headings to the page and they'll be listed here.",
								),
							]),
				);
			};
			draw();
			editor.on("update", draw);
			return { dom, destroy: () => editor.off("update", draw) };
		};
	},
});
