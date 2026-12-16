import {
	NodeViewContent,
	type NodeViewProps,
	NodeViewWrapper,
	ReactNodeViewRenderer,
} from "@tiptap/react";
import { useEffect, useState } from "react";
import CodeBlockShiki from "tiptap-extension-code-block-shiki";
import {
	DEFAULT_THEME,
	LANGUAGES,
	type Theme,
	THEMES,
	themeOf,
} from "@zadaci/shared/lib/code-themes";

import { bundledThemes } from "./shiki-lite";

// Code blocks highlighted by Shiki, as the website's (components/notes/code-block.tsx): the same
// languages, colour themes and fields, and a header to pick the language and theme, copy the
// code and wrap lines. The phone's own pickers stand in for the website's menus.

// the web view's clipboard API needs a secure page, which this isn't always: the old way works
function copyText(text: string) {
	const area = document.createElement("textarea");
	area.value = text;
	area.style.position = "fixed";
	area.style.opacity = "0";
	document.body.append(area);
	area.select();
	const ok = document.execCommand("copy");
	area.remove();
	return ok;
}

const pick: React.CSSProperties = {
	appearance: "none",
	background: "none",
	border: 0,
	font: "inherit",
	fontSize: 12,
};

function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
	const language = (node.attrs.language as string | null) ?? null;
	const label =
		LANGUAGES.find(([id]) => id === language)?.[1] ?? language ?? "Plain text";
	const wrap = !!node.attrs.wrap;
	const theme = themeOf(node.attrs.themes);
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const t = setTimeout(() => setCopied(false), 1500);
		return () => clearTimeout(t);
	}, [copied]);

	return (
		<NodeViewWrapper
			className={`code-wrap${wrap ? " wrap" : ""}`}
			style={useThemeBackground(theme)}
		>
			<div className="code-bar" contentEditable={false}>
				{editor.isEditable ? (
					<select
						className="code-lang"
						style={pick}
						aria-label="Language"
						value={language ?? ""}
						onChange={(e) =>
							updateAttributes({ language: e.target.value || null })
						}
					>
						{LANGUAGES.map(([id, name]) => (
							<option key={name} value={id ?? ""}>
								{name}
							</option>
						))}
					</select>
				) : (
					<span className="code-lang">{label}</span>
				)}
				<span className="code-sep" />
				{editor.isEditable && (
					<label
						className="ibtn ibtn-xs"
						style={{ position: "relative" }}
						aria-label={`Colour theme: ${theme.label}`}
					>
						<span
							className="icon-[solar--palette-linear] size-4"
							aria-hidden="true"
						/>
						{/* the phone's picker opens over the icon */}
						<select
							style={{ position: "absolute", inset: 0, opacity: 0 }}
							value={theme.id}
							onChange={(e) => {
								const t = THEMES.find((x) => x.id === e.target.value);
								if (!t) return;
								updateAttributes({
									themes:
										t.id === DEFAULT_THEME.id
											? null
											: { light: t.light, dark: t.dark },
								});
							}}
						>
							{THEMES.map((t) => (
								<option key={t.id} value={t.id}>
									{t.label}
								</option>
							))}
						</select>
					</label>
				)}
				<button
					type="button"
					className="ibtn ibtn-xs"
					aria-label={copied ? "Copied" : "Copy code"}
					onClick={() => {
						const text = node.textContent;
						if (!navigator.clipboard) return setCopied(copyText(text));
						navigator.clipboard.writeText(text).then(
							() => setCopied(true),
							() => setCopied(copyText(text)),
						);
					}}
				>
					<span
						className={`${copied ? "icon-[solar--check-read-linear]" : "icon-[solar--copy-linear]"} size-4`}
						aria-hidden="true"
					/>
				</button>
				{editor.isEditable && (
					<button
						type="button"
						className={`ibtn ibtn-xs${wrap ? " on" : ""}`}
						aria-label="Wrap long lines"
						aria-pressed={wrap}
						onClick={() => updateAttributes({ wrap: !wrap })}
					>
						<span
							className="icon-[hugeicons--text-wrap] size-4"
							aria-hidden="true"
						/>
					</button>
				)}
			</div>
			<pre>
				<NodeViewContent<"code"> as="code" />
			</pre>
		</NodeViewWrapper>
	);
}

export const CodeBlock = CodeBlockShiki.extend({
	addAttributes() {
		return {
			...this.parent?.(),
			themes: {
				default: null,
				parseHTML: (el: HTMLElement) => {
					const t = THEMES.find((x) => x.id === el.getAttribute("data-theme"));
					return t ? { light: t.light, dark: t.dark } : null;
				},
				renderHTML: (attrs: { themes?: unknown }) => {
					const t = themeOf(attrs.themes);
					return t.id === DEFAULT_THEME.id ? {} : { "data-theme": t.id };
				},
			},
			wrap: {
				default: false,
				parseHTML: (el: HTMLElement) => el.hasAttribute("data-wrap"),
				renderHTML: (attrs: { wrap?: boolean }) =>
					attrs.wrap ? { "data-wrap": "" } : {},
			},
		};
	},
	addNodeView() {
		return ReactNodeViewRenderer(CodeBlockView);
	},
}).configure({
	defaultTheme: DEFAULT_THEME.dark,
	// the page switches themes with a "dark" class; notes.css swaps the token colours
	themes: { light: DEFAULT_THEME.light, dark: DEFAULT_THEME.dark },
});

/** A picked theme's own backgrounds, light and dark (the default keeps the page's grey). */
function useThemeBackground(theme: Theme) {
	const [read, setRead] = useState<{
		id: string;
		light: string;
		dark: string;
	} | null>(null);
	// another theme's colours are stale until this one's arrive
	const bg = read?.id === theme.id ? read : null;
	useEffect(() => {
		if (theme.id === DEFAULT_THEME.id) return;
		let current = true;
		const read = async (name: keyof typeof bundledThemes) => {
			const t = (await bundledThemes[name]()).default as {
				bg?: string;
				colors?: Record<string, string>;
			};
			return t.bg ?? t.colors?.["editor.background"] ?? null;
		};
		void Promise.all([read(theme.light), read(theme.dark)]).then(
			([light, dark]) => {
				if (current && light && dark) setRead({ id: theme.id, light, dark });
			},
		);
		return () => {
			current = false;
		};
	}, [theme]);
	return bg
		? ({
				"--code-bg": bg.light,
				"--code-bg-dark": bg.dark,
			} as React.CSSProperties)
		: undefined;
}
