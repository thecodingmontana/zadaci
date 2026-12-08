import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SEARCH, type SearchResults } from "@zadaci/shared/graphql/operations";
import { Icon, iconOf } from "@/icons";
import { useQuery } from "@/lib/query";
import * as Storage from "@/lib/storage";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import { openTask } from "@/tasks/context";
import { useTasksData } from "@/workspace/data";
import { Empty, projectColor } from "@/workspace/parts";
import { Av, noOutline, StatusIcon, useQ } from "@/workspace/task-bits";

// Search, as the website's command menu in search mode (components/shell/command-menu.tsx): one
// box, scope chips, recent searches and suggestions while empty, then results by kind.

type Scope = "all" | "tasks" | "notes" | "bookmarks" | "projects" | "people";
const SCOPES: [Scope, string, string][] = [
	["all", "All", "icon-[solar--layers-linear]"],
	["tasks", "Tasks", "icon-[solar--check-circle-linear]"],
	["notes", "Notes", "icon-[solar--document-text-linear]"],
	["bookmarks", "Bookmarks", "icon-[solar--bookmark-linear]"],
	["projects", "Projects", "icon-[solar--folder-linear]"],
	["people", "People", "icon-[solar--users-group-rounded-linear]"],
];

type Item = {
	id: string;
	lead: ReactNode;
	name: string;
	sub?: string;
	run: () => void;
};

const RECENT_KEY = "zadaci.recentSearches";
async function readRecent(): Promise<string[]> {
	try {
		return JSON.parse((await Storage.getItemAsync(RECENT_KEY)) ?? "[]");
	} catch {
		return [];
	}
}
async function pushRecent(q: string) {
	const next = [q, ...(await readRecent()).filter((x) => x !== q)].slice(0, 5);
	await Storage.setItemAsync(RECENT_KEY, JSON.stringify(next)).catch(() => {});
}

/** The matched part of a name, in bold. */
function Hl({ text, q }: { text: string; q: string }) {
	const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
	if (i < 0) return <>{text}</>;
	return (
		<>
			{text.slice(0, i)}
			<Text className="font-semibold">{text.slice(i, i + q.length)}</Text>
			{text.slice(i + q.length)}
		</>
	);
}

export default function Search() {
	const slug = useWorkspace();
	const q = useQ();
	const fg = useThemeColor("foreground");
	const insets = useSafeAreaInsets();
	const [text, setText] = useState("");
	const [scope, setScope] = useState<Scope>("all");
	const [recent, setRecent] = useState<string[]>([]);
	const query = text.trim();
	const [debounced, setDebounced] = useState(query);
	useEffect(() => {
		const id = setTimeout(() => setDebounced(query), 150);
		return () => clearTimeout(id);
	}, [query]);
	useEffect(() => {
		void readRecent().then(setRecent);
	}, []);
	const res = useQuery(
		SEARCH,
		slug && debounced ? { slug, q: debounced } : null,
	);
	// only the answer for what's typed: an old one would sit among the phone's matches (and stay
	// there offline); the phone's matches cover the moment it takes
	const server = query ? res.data?.search : undefined;
	// tasks, projects and people saved on the phone match as you type, offline too; the server's
	// answer adds what isn't here (and notes, bookmarks, comments)
	const local = useTasksData(slug).data?.workspace;
	const results = useMemo(() => {
		if (!query || (!local && !server)) return server;
		const has = (x: string | null | undefined) =>
			!!x && x.toLowerCase().includes(query.toLowerCase());
		const merge = <T extends { id: string }>(mine: T[], theirs: T[] = []) => [
			...mine,
			...theirs.filter((t) => !mine.some((m) => m.id === t.id)),
		];
		const titles = new Map(local?.projects.map((p) => [p.id, p.title]));
		return {
			tasks: merge(
				(local?.tasks ?? [])
					.filter((t) => has(t.name))
					.map((t) => ({
						id: t.id,
						name: t.name,
						status: t.status,
						projectId: t.projectId,
						projectTitle: titles.get(t.projectId) ?? "",
					})),
				server?.tasks,
			),
			projects: merge(
				(local?.projects ?? [])
					.filter((p) => has(p.title))
					.map((p) => ({ id: p.id, title: p.title, color: p.color })),
				server?.projects,
			),
			people: merge(
				(local?.members ?? [])
					.filter((m) => has(m.name) || has(m.email))
					.map((m) => ({
						id: m.id,
						name: m.name,
						email: m.email,
						image: m.image,
					})),
				server?.people,
			),
			notes: server?.notes ?? [],
			bookmarks: server?.bookmarks ?? [],
			comments: server?.comments ?? [],
		} satisfies SearchResults;
	}, [query, local, server]);

	const icon = (name: string, color = q.text3) => (
		<Icon name={iconOf(name)} size={16} color={color} />
	);
	const go = (fn: () => void) => () => {
		void pushRecent(query);
		fn();
	};
	// shortcut: notes open on the website until the app has their pages
	const site = (path: string) => () => openOnWebsite(`/w/${slug}/${path}`);

	const groups: { name: string; items: Item[] }[] = [];
	if (!query) {
		if (recent.length)
			groups.push({
				name: "Recent searches",
				items: recent.map((s) => ({
					id: `r-${s}`,
					lead: icon("icon-[solar--history-linear]"),
					name: s,
					run: () => setText(s),
				})),
			});
		groups.push({
			name: "Suggested",
			items: [
				{
					id: "s-over",
					lead: icon("icon-[solar--alarm-linear]"),
					name: "Overdue tasks",
					run: () => router.navigate("/my-tasks"),
				},
				{
					id: "s-me",
					lead: icon("icon-[solar--user-linear]"),
					name: "Tasks assigned to me",
					run: () => router.navigate("/my-tasks"),
				},
			],
		});
	} else if (results) {
		const lim = scope === "all" ? 4 : 12;
		const has = (s: Scope) => scope === "all" || scope === s;
		if (has("tasks")) {
			groups.push({
				name: "Tasks",
				items: results.tasks.slice(0, lim).map((t) => ({
					id: `t-${t.id}`,
					lead: <StatusIcon status={t.status} size={15} />,
					name: t.name,
					sub: t.projectTitle,
					run: go(() => openTask(t.id)),
				})),
			});
			groups.push({
				name: "Comments",
				items: results.comments.slice(0, lim).map((c) => ({
					id: `c-${c.id}`,
					lead: icon("icon-[solar--chat-round-line-linear]"),
					name: c.snippet,
					sub: c.taskName,
					run: go(() => openTask(c.taskId)),
				})),
			});
		}
		if (has("notes"))
			groups.push({
				name: "Notes",
				items: results.notes.slice(0, lim).map((n) => ({
					id: `n-${n.id}`,
					lead: n.icon ? (
						<Text className="w-4 text-center text-sm">{n.icon}</Text>
					) : (
						icon("icon-[solar--document-text-linear]")
					),
					name: n.title || "Untitled",
					sub: n.snippet ?? undefined,
					run: go(site(`notes/${n.id}`)),
				})),
			});
		if (has("bookmarks"))
			groups.push({
				name: "Bookmarks",
				items: results.bookmarks.slice(0, lim).map((b) => ({
					id: `b-${b.id}`,
					lead: icon("icon-[solar--bookmark-linear]"),
					name: b.title,
					sub: b.site ?? b.url,
					run: go(() => router.push("/bookmarks")),
				})),
			});
		if (has("projects"))
			groups.push({
				name: "Projects",
				items: results.projects.slice(0, lim).map((p) => ({
					id: `p-${p.id}`,
					lead: (
						<View
							className="mx-1 size-2 rounded-full"
							style={{ backgroundColor: projectColor(p.color) }}
						/>
					),
					name: p.title,
					run: go(() =>
						router.push({ pathname: "/p/[id]", params: { id: p.id } }),
					),
				})),
			});
		if (has("people"))
			groups.push({
				name: "People",
				items: results.people.slice(0, lim).map((m) => ({
					id: `m-${m.id}`,
					lead: <Av name={m.name} image={m.image} size={18} />,
					name: m.name,
					sub: m.email,
					run: go(() =>
						router.push({ pathname: "/members/[id]", params: { id: m.id } }),
					),
				})),
			});
	}
	const shown = groups.filter((g) => g.items.length);

	return (
		<View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
			<View className="flex-row items-center gap-2 px-3 pt-2 pb-2">
				<View className="h-11 flex-1 flex-row items-center gap-2 rounded-xl border border-border bg-field px-3">
					<Icon name="solar:magnifer-linear" size={17} color={q.text3} />
					<TextInput
						accessibilityLabel="Search"
						autoFocus
						value={text}
						onChangeText={setText}
						placeholder="Search tasks, projects, people…"
						placeholderTextColor={q.text3}
						returnKeyType="search"
						autoCorrect={false}
						className="flex-1 font-normal text-[15px] text-foreground"
						style={noOutline}
					/>
					{!!text && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Clear"
							onPress={() => setText("")}
							hitSlop={8}
						>
							<Icon name="solar:close-circle-bold" size={17} color={q.text3} />
						</Pressable>
					)}
				</View>
				<Pressable
					accessibilityRole="button"
					onPress={() => router.back()}
					className="h-11 justify-center px-1.5"
				>
					<Text className="font-medium text-[15px]" style={{ color: q.text2 }}>
						Cancel
					</Text>
				</Pressable>
			</View>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				style={{ flexGrow: 0, flexShrink: 0 }}
				contentContainerClassName="gap-1.5 px-3 pb-2"
				keyboardShouldPersistTaps="handled"
			>
				{SCOPES.map(([k, name, ic]) => {
					const on = scope === k;
					return (
						<Pressable
							key={k}
							accessibilityRole="tab"
							accessibilityState={{ selected: on }}
							onPress={() => setScope(k)}
							className="h-8 flex-row items-center gap-1.5 rounded-full border px-3"
							style={{
								borderColor: on ? q.borderStrong : "transparent",
								backgroundColor: on ? q.surface2 : undefined,
							}}
						>
							<Icon name={iconOf(ic)} size={13} color={on ? fg : q.text3} />
							<Text
								className="font-medium text-sm"
								style={{ color: on ? fg : q.text2 }}
							>
								{name}
							</Text>
						</Pressable>
					);
				})}
			</ScrollView>
			<ScrollView
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
				contentContainerClassName="pb-8"
			>
				{shown.map((g) => (
					<View key={g.name} className="pt-2">
						<Text
							className="px-4 pt-2 pb-1 font-medium text-xs"
							style={{ color: q.text3 }}
						>
							{g.name}
						</Text>
						{g.items.map((it) => (
							<Pressable
								key={it.id}
								accessibilityRole="button"
								onPress={it.run}
								className="min-h-11 flex-row items-center gap-3 px-4 py-2 active:opacity-60"
							>
								<View className="w-5 items-center">{it.lead}</View>
								<View className="min-w-0 flex-1">
									<Text
										numberOfLines={1}
										className="font-normal text-[15px] text-foreground"
									>
										<Hl text={it.name} q={query} />
									</Text>
									{!!it.sub && (
										<Text
											numberOfLines={1}
											className="font-normal text-sm"
											style={{ color: q.text3 }}
										>
											{it.sub}
										</Text>
									)}
								</View>
							</Pressable>
						))}
					</View>
				))}
				{!!query && (server || res.error) && results && !shown.length && (
					<View className="px-4 pt-10">
						<Empty
							icon="hugeicons:search-remove"
							title="No results found"
							hint="Try a different keyword, or search All."
						/>
					</View>
				)}
				{!!query && !server && res.error && (
					<Text
						className="px-4 pt-4 font-normal text-sm"
						style={{ color: q.text2 }}
					>
						Zadaci can't be reached, so these are only the tasks, projects and
						people on this phone. Notes, bookmarks and comments show when you're
						back online.
					</Text>
				)}
			</ScrollView>
		</View>
	);
}
