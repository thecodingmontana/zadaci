// The code block's languages and colour themes (Shiki ids), the same on the website and the app.

/** [Shiki id, label]; null is plain text */
export const LANGUAGES: [string | null, string][] = [
	[null, "Plain text"],
	["javascript", "JavaScript"],
	["typescript", "TypeScript"],
	["jsx", "JSX"],
	["tsx", "TSX"],
	["json", "JSON"],
	["html", "HTML"],
	["css", "CSS"],
	["bash", "Bash"],
	["python", "Python"],
	["go", "Go"],
	["rust", "Rust"],
	["java", "Java"],
	["kotlin", "Kotlin"],
	["swift", "Swift"],
	["c", "C"],
	["cpp", "C++"],
	["csharp", "C#"],
	["php", "PHP"],
	["ruby", "Ruby"],
	["sql", "SQL"],
	["graphql", "GraphQL"],
	["yaml", "YAML"],
	["markdown", "Markdown"],
	["dockerfile", "Dockerfile"],
];

/** Colour themes, each a light and dark pair so code reads well in both app modes. */
export const THEMES = [
	{ id: "github", label: "GitHub", light: "github-light", dark: "github-dark" },
	{
		id: "vitesse",
		label: "Vitesse",
		light: "vitesse-light",
		dark: "vitesse-dark",
	},
	{ id: "one", label: "One", light: "one-light", dark: "one-dark-pro" },
	{
		id: "catppuccin",
		label: "Catppuccin",
		light: "catppuccin-latte",
		dark: "catppuccin-mocha",
	},
	{
		id: "rose-pine",
		label: "Rosé Pine",
		light: "rose-pine-dawn",
		dark: "rose-pine",
	},
	{
		id: "night-owl",
		label: "Night Owl",
		light: "night-owl-light",
		dark: "night-owl",
	},
	{
		id: "kanagawa",
		label: "Kanagawa",
		light: "kanagawa-lotus",
		dark: "kanagawa-wave",
	},
	{
		id: "everforest",
		label: "Everforest",
		light: "everforest-light",
		dark: "everforest-dark",
	},
	{
		id: "gruvbox",
		label: "Gruvbox",
		light: "gruvbox-light-medium",
		dark: "gruvbox-dark-medium",
	},
	{
		id: "solarized",
		label: "Solarized",
		light: "solarized-light",
		dark: "solarized-dark",
	},
	{
		id: "material",
		label: "Material",
		light: "material-theme-lighter",
		dark: "material-theme-darker",
	},
	{ id: "min", label: "Minimal", light: "min-light", dark: "min-dark" },
] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = THEMES[0];
/** The block's theme; anything unknown (an edited page) falls back to the default. */
export const themeOf = (value: unknown): Theme =>
	THEMES.find(
		(t) => t.light === (value as { light?: unknown } | null)?.light,
	) ?? DEFAULT_THEME;
