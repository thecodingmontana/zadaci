import {
	NodeViewContent,
	type NodeViewProps,
	NodeViewWrapper,
	ReactNodeViewRenderer,
} from "@tiptap/react";
import { useEffect, useState } from "react";
import CodeBlockShiki from "tiptap-extension-code-block-shiki";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "#/components/q/menu";
import { copy } from "#/lib/toast";
import {
	DEFAULT_THEME,
	LANGUAGES,
	type Theme,
	THEMES,
	themeOf,
} from "@zadaci/shared/lib/code-themes";
import { cn } from "@zadaci/shared/lib/utils";

// Code blocks highlighted by Shiki (each language and theme loads the first time it's used),
// with a header like Notion's: pick the language and colour theme, copy the code, wrap lines.

function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
	const language = (node.attrs.language as string | null) ?? null;
	const label =
		LANGUAGES.find(([id]) => id === language)?.[1] ?? language ?? "Plain text";
	const wrap = !!node.attrs.wrap;
	const theme = themeOf(node.attrs.themes);

	return (
		<NodeViewWrapper
			className={cn("code-wrap", wrap && "wrap")}
			style={useThemeBackground(theme)}
		>
			<div className="code-bar" contentEditable={false}>
				{editor.isEditable ? (
					<Menu>
						<MenuTrigger className="code-lang">
							{label}
							<span
								className="icon-[solar--alt-arrow-down-linear] size-3"
								aria-hidden="true"
							/>
						</MenuTrigger>
						<MenuContent width={180} align="end">
							<div className="code-langs">
								{LANGUAGES.map(([id, name]) => (
									<MenuItem
										key={name}
										checked={id === language}
										onSelect={() => updateAttributes({ language: id })}
									>
										{name}
									</MenuItem>
								))}
							</div>
						</MenuContent>
					</Menu>
				) : (
					<span className="code-lang">{label}</span>
				)}
				<span className="code-sep" />
				{editor.isEditable && (
					<Menu>
						<MenuTrigger
							className="ibtn ibtn-xs"
							aria-label={`Colour theme: ${theme.label}`}
							data-tip="Colour theme"
						>
							<span
								className="icon-[solar--palette-linear] size-4"
								aria-hidden="true"
							/>
						</MenuTrigger>
						<MenuContent width={180} align="end">
							<div className="code-langs">
								{THEMES.map((t) => (
									<MenuItem
										key={t.id}
										checked={t.id === theme.id}
										onSelect={() =>
											updateAttributes({
												themes:
													t.id === DEFAULT_THEME.id
														? null
														: { light: t.light, dark: t.dark },
											})
										}
									>
										{t.label}
									</MenuItem>
								))}
							</div>
						</MenuContent>
					</Menu>
				)}
				<button
					type="button"
					className="ibtn ibtn-xs"
					aria-label="Copy code"
					data-tip="Copy"
					onClick={() => copy(node.textContent, "code")}
				>
					<span
						className="icon-[solar--copy-linear] size-4"
						aria-hidden="true"
					/>
				</button>
				{editor.isEditable && (
					<button
						type="button"
						className={cn("ibtn ibtn-xs", wrap && "on")}
						aria-label="Wrap long lines"
						aria-pressed={wrap}
						data-tip={wrap ? "Don't wrap" : "Wrap lines"}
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
			// read by the Shiki plugin; only pairs from THEMES are written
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
	// the app switches themes with a "dark" class; notes.css swaps the token colours
	themes: { light: DEFAULT_THEME.light, dark: DEFAULT_THEME.dark },
});

/** A chosen theme's own backgrounds, light and dark, read from Shiki (the default keeps the page's grey). */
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
		void import("shiki").then(async ({ bundledThemes }) => {
			const read = async (name: keyof typeof bundledThemes) => {
				const t = (await bundledThemes[name]()).default as {
					bg?: string;
					colors?: Record<string, string>;
				};
				return t.bg ?? t.colors?.["editor.background"] ?? null;
			};
			const [light, dark] = await Promise.all([
				read(theme.light),
				read(theme.dark),
			]);
			if (current && light && dark) setRead({ id: theme.id, light, dark });
		});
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
