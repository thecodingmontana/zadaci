// "shiki" for the note editor's code blocks (metro.config.js points tiptap-extension-code-block-shiki
// here): only the website's languages and colour themes (components/notes/code-block.tsx), bundled
// in rather than fetched, on Shiki's JavaScript regex engine (the web view has no WASM to spare).
import { createBundledHighlighter } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

import _javascript from "shiki/langs/javascript.mjs";
import _typescript from "shiki/langs/typescript.mjs";
import _jsx from "shiki/langs/jsx.mjs";
import _tsx from "shiki/langs/tsx.mjs";
import _json from "shiki/langs/json.mjs";
import _html from "shiki/langs/html.mjs";
import _css from "shiki/langs/css.mjs";
import _bash from "shiki/langs/bash.mjs";
import _python from "shiki/langs/python.mjs";
import _go from "shiki/langs/go.mjs";
import _rust from "shiki/langs/rust.mjs";
import _java from "shiki/langs/java.mjs";
import _kotlin from "shiki/langs/kotlin.mjs";
import _swift from "shiki/langs/swift.mjs";
import _c from "shiki/langs/c.mjs";
import _cpp from "shiki/langs/cpp.mjs";
import _csharp from "shiki/langs/csharp.mjs";
import _php from "shiki/langs/php.mjs";
import _ruby from "shiki/langs/ruby.mjs";
import _sql from "shiki/langs/sql.mjs";
import _graphql from "shiki/langs/graphql.mjs";
import _yaml from "shiki/langs/yaml.mjs";
import _markdown from "shiki/langs/markdown.mjs";
import _dockerfile from "shiki/langs/dockerfile.mjs";
import _t_github_light from "shiki/themes/github-light.mjs";
import _t_github_dark from "shiki/themes/github-dark.mjs";
import _t_vitesse_light from "shiki/themes/vitesse-light.mjs";
import _t_vitesse_dark from "shiki/themes/vitesse-dark.mjs";
import _t_one_light from "shiki/themes/one-light.mjs";
import _t_one_dark_pro from "shiki/themes/one-dark-pro.mjs";
import _t_catppuccin_latte from "shiki/themes/catppuccin-latte.mjs";
import _t_catppuccin_mocha from "shiki/themes/catppuccin-mocha.mjs";
import _t_rose_pine_dawn from "shiki/themes/rose-pine-dawn.mjs";
import _t_rose_pine from "shiki/themes/rose-pine.mjs";
import _t_night_owl_light from "shiki/themes/night-owl-light.mjs";
import _t_night_owl from "shiki/themes/night-owl.mjs";
import _t_kanagawa_lotus from "shiki/themes/kanagawa-lotus.mjs";
import _t_kanagawa_wave from "shiki/themes/kanagawa-wave.mjs";
import _t_everforest_light from "shiki/themes/everforest-light.mjs";
import _t_everforest_dark from "shiki/themes/everforest-dark.mjs";
import _t_gruvbox_light_medium from "shiki/themes/gruvbox-light-medium.mjs";
import _t_gruvbox_dark_medium from "shiki/themes/gruvbox-dark-medium.mjs";
import _t_solarized_light from "shiki/themes/solarized-light.mjs";
import _t_solarized_dark from "shiki/themes/solarized-dark.mjs";
import _t_material_theme_lighter from "shiki/themes/material-theme-lighter.mjs";
import _t_material_theme_darker from "shiki/themes/material-theme-darker.mjs";
import _t_min_light from "shiki/themes/min-light.mjs";
import _t_min_dark from "shiki/themes/min-dark.mjs";

const now =
	<T>(m: T) =>
	() =>
		Promise.resolve({ default: m });
export const bundledLanguages = {
	javascript: now(_javascript),
	typescript: now(_typescript),
	jsx: now(_jsx),
	tsx: now(_tsx),
	json: now(_json),
	html: now(_html),
	css: now(_css),
	bash: now(_bash),
	python: now(_python),
	go: now(_go),
	rust: now(_rust),
	java: now(_java),
	kotlin: now(_kotlin),
	swift: now(_swift),
	c: now(_c),
	cpp: now(_cpp),
	csharp: now(_csharp),
	php: now(_php),
	ruby: now(_ruby),
	sql: now(_sql),
	graphql: now(_graphql),
	yaml: now(_yaml),
	markdown: now(_markdown),
	dockerfile: now(_dockerfile),
};
export const bundledThemes = {
	"github-light": now(_t_github_light),
	"github-dark": now(_t_github_dark),
	"vitesse-light": now(_t_vitesse_light),
	"vitesse-dark": now(_t_vitesse_dark),
	"one-light": now(_t_one_light),
	"one-dark-pro": now(_t_one_dark_pro),
	"catppuccin-latte": now(_t_catppuccin_latte),
	"catppuccin-mocha": now(_t_catppuccin_mocha),
	"rose-pine-dawn": now(_t_rose_pine_dawn),
	"rose-pine": now(_t_rose_pine),
	"night-owl-light": now(_t_night_owl_light),
	"night-owl": now(_t_night_owl),
	"kanagawa-lotus": now(_t_kanagawa_lotus),
	"kanagawa-wave": now(_t_kanagawa_wave),
	"everforest-light": now(_t_everforest_light),
	"everforest-dark": now(_t_everforest_dark),
	"gruvbox-light-medium": now(_t_gruvbox_light_medium),
	"gruvbox-dark-medium": now(_t_gruvbox_dark_medium),
	"solarized-light": now(_t_solarized_light),
	"solarized-dark": now(_t_solarized_dark),
	"material-theme-lighter": now(_t_material_theme_lighter),
	"material-theme-darker": now(_t_material_theme_darker),
	"min-light": now(_t_min_light),
	"min-dark": now(_t_min_dark),
};
/** @public read by tiptap-extension-code-block-shiki, through metro.config.js */
export const createHighlighter = createBundledHighlighter({
	langs: bundledLanguages,
	themes: bundledThemes,
	engine: () => createJavaScriptRegexEngine(),
});
