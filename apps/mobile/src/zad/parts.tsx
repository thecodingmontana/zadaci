import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
	SEARCH,
	SHELL,
	type SearchResults,
} from "@zadaci/shared/graphql/operations";
import {
	type Item,
	itemsOf,
	splitMentions,
	stepLabel,
	type ToolCall,
	uniqueItems,
} from "@zadaci/shared/lib/ai/zad";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import { openTask } from "@/tasks/context";
import { projectColor } from "@/workspace/parts";
import { StatusIcon, useQ } from "@/workspace/task-bits";

// How Zad's work shows in the app's chat, as the website's assistant-parts.tsx: the "Thinking"
// card with each step and what it found, the items an answer touched, @mentions as chips, and
// the @ picker. What each of those means is shared (@zadaci/shared/lib/ai/zad).

/** Opens an item: a task or project in the app. */
export function openItem(slug: string, item: Item) {
	if (item.kind === "task") openTask(item.id);
	else if (item.kind === "project")
		router.push({ pathname: "/p/[id]", params: { id: item.id } });
	else router.push({ pathname: "/notes/[id]", params: { id: item.id } });
}

function ItemIcon({ item }: { item: Item }) {
	const q = useQ();
	if (item.kind === "task")
		return <StatusIcon status={item.status ?? "todo"} size={12} />;
	if (item.kind === "project")
		return (
			<View
				className="size-2 rounded-full"
				style={{ backgroundColor: projectColor(item.sub) }}
			/>
		);
	return <Icon name="solar:document-text-linear" size={12} color={q.text2} />;
}

function Chip({ item, onOpen }: { item: Item; onOpen: (i: Item) => void }) {
	return (
		<Pressable
			accessibilityRole="button"
			onPress={() => onOpen(item)}
			className="max-w-[220px] flex-row items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-0.5"
		>
			<ItemIcon item={item} />
			<Text
				numberOfLines={1}
				className="shrink font-normal text-xs text-foreground"
			>
				{item.label}
			</Text>
		</Pressable>
	);
}

const CHIPS = 4;

/** The work behind an answer: each step, the current one marked while it runs, then the total. */
export function ThinkingCard({
	calls,
	live,
	startedAt,
	seconds,
	onOpen,
}: {
	calls: ToolCall[];
	live: boolean;
	startedAt?: number;
	seconds?: number;
	onOpen: (item: Item) => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const fg = useThemeColor("foreground");
	const [open, setOpen] = useState(true);
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!live) return;
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [live]);
	const elapsed = live
		? Math.max(1, Math.round((now - (startedAt ?? now)) / 1000))
		: seconds;
	return (
		<View className="overflow-hidden rounded-xl border border-border bg-surface">
			<Pressable
				accessibilityRole="button"
				accessibilityState={{ expanded: open }}
				onPress={() => setOpen(!open)}
				className="flex-row items-center gap-2 px-3 py-2"
			>
				<Icon name="solar:widget-2-linear" size={14} color={q.text2} />
				<Text
					className="font-medium text-sm"
					style={{ color: live ? q.text3 : fg }}
				>
					{live ? "Thinking" : elapsed ? `Worked for ${elapsed}s` : "Worked"}
				</Text>
				{live && (
					<Text className="font-normal text-sm" style={{ color: q.text3 }}>
						{elapsed}s
					</Text>
				)}
				<View className="flex-1" />
				<View style={{ transform: [{ rotate: open ? "0deg" : "-90deg" }] }}>
					<Icon name="solar:alt-arrow-down-linear" size={14} color={q.text3} />
				</View>
			</Pressable>
			{open && (
				<View
					className="gap-2 px-3 pt-2 pb-2.5"
					style={{ borderTopWidth: 1, borderTopColor: q.divider }}
				>
					{calls.map((call, i) => {
						const running = live && i === calls.length - 1 && !call.output;
						const items = itemsOf(call);
						return (
							// steps only ever append, so their place is their key
							// oxlint-disable-next-line react/no-array-index-key
							<View key={i} className="flex-row gap-2">
								<View
									className="mt-[7px] size-[5px] rounded-full"
									style={{ backgroundColor: running ? accent : q.borderStrong }}
								/>
								<View className="flex-1 gap-1.5">
									<Text
										className="font-normal text-sm"
										style={{ color: running ? q.text3 : q.text2 }}
									>
										{stepLabel(call, !running)}
									</Text>
									{items.length > 0 && (
										<View className="flex-row flex-wrap items-center gap-1.5">
											{items.slice(0, CHIPS).map((item) => (
												<Chip
													key={`${item.kind}-${item.id}`}
													item={item}
													onOpen={onOpen}
												/>
											))}
											{items.length > CHIPS && (
												<Text
													className="font-normal text-xs"
													style={{ color: q.text3 }}
												>
													+{items.length - CHIPS} more
												</Text>
											)}
										</View>
									)}
								</View>
							</View>
						);
					})}
					{!live && (
						<View className="flex-row items-center gap-1.5">
							<Icon name="solar:check-circle-bold" size={14} color={accent} />
							<Text className="font-medium text-sm text-foreground">
								Finished thinking
							</Text>
						</View>
					)}
				</View>
			)}
		</View>
	);
}

/** The tasks, projects and notes an answer is about, as rows you can open. */
export function ItemList({
	items,
	onOpen,
}: {
	items: Item[];
	onOpen: (item: Item) => void;
}) {
	const q = useQ();
	const unique = uniqueItems(items);
	if (!unique.length) return null;
	return (
		<View className="rounded-xl border border-border p-1">
			{unique.slice(0, 8).map((item) => (
				<Pressable
					key={`${item.kind}-${item.id}`}
					accessibilityRole="button"
					onPress={() => onOpen(item)}
					className="min-h-9 flex-row items-center gap-2 rounded-lg px-2 py-1.5 active:opacity-60"
				>
					<ItemIcon item={item} />
					<Text
						numberOfLines={1}
						className="flex-1 font-normal text-sm text-foreground"
					>
						{item.label}
					</Text>
					{item.kind === "task" && item.sub && (
						<Text
							numberOfLines={1}
							className="max-w-[40%] font-normal text-xs"
							style={{ color: q.text3 }}
						>
							{item.sub}
						</Text>
					)}
					<Icon name="solar:alt-arrow-right-linear" size={12} color={q.text3} />
				</Pressable>
			))}
			{unique.length > 8 && (
				<Text
					className="px-2 py-1 font-normal text-xs"
					style={{ color: q.text3 }}
				>
					and {unique.length - 8} more
				</Text>
			)}
		</View>
	);
}

/** One line with **bold** and `code`. */
function inline(text: string, key: string, codeBg: string) {
	return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((bit, i) =>
		bit.startsWith("**") && bit.endsWith("**") ? (
			// oxlint-disable-next-line react/no-array-index-key -- pieces of one line
			<Text key={`${key}-${i}`} className="font-semibold">
				{bit.slice(2, -2)}
			</Text>
		) : bit.startsWith("`") && bit.endsWith("`") ? (
			// oxlint-disable-next-line react/no-array-index-key -- pieces of one line
			<Text key={`${key}-${i}`} style={{ backgroundColor: codeBg }}>
				{bit.slice(1, -1)}
			</Text>
		) : (
			bit
		),
	);
}

/** A message's text: light markdown, bullet lists, and @mentions as chips you can open. */
export function MessageText({
	text,
	onOpen,
}: {
	text: string;
	onOpen: (item: Item) => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const blocks: ReactNode[] = [];
	let line: ReactNode[] = [];
	let n = 0;
	const flush = (bullet: boolean) => {
		const key = `l${n++}`;
		blocks.push(
			<View key={key} className="flex-row items-start">
				{bullet && (
					<Text
						className="w-3.5 font-normal text-[15px] leading-6"
						style={{ color: q.text3 }}
					>
						•
					</Text>
				)}
				{/* shrink, not flex-1: in your own message's bubble (sized to its text) flex-1 had no
				    width to grow into and the text drew zero wide */}
				<Text className="min-w-0 shrink font-normal text-[15px] leading-6 text-foreground">
					{line}
				</Text>
			</View>,
		);
		line = [];
	};
	// mention chips sit inside the line they're in; a new line starts a new row
	let bullet = false;
	for (const piece of splitMentions(text)) {
		if ("item" in piece) {
			line.push(
				<Text
					key={`m${n}-${line.length}`}
					onPress={() => onOpen(piece.item)}
					className="font-medium"
					style={{
						color:
							piece.item.kind === "project" && piece.item.sub
								? projectColor(piece.item.sub)
								: accent,
					}}
				>
					@{piece.item.label}
				</Text>,
			);
			continue;
		}
		const rows = piece.text.split("\n");
		rows.forEach((row, i) => {
			if (i > 0) flush(bullet);
			const b = i > 0 || !line.length ? /^\s*[-*•] (.*)$/.exec(row) : null;
			if (i > 0 || !line.length) bullet = !!b;
			if (b || row)
				line.push(
					<Fragment key={`t${n}-${line.length}`}>
						{inline(b ? b[1] : row, `t${n}-${line.length}`, q.surface2)}
					</Fragment>,
				);
		});
	}
	flush(bullet);
	return <View className="gap-0.5">{blocks}</View>;
}

/** Finds a task, project or note to mention, from the workspace search (as the website's). */
export function MentionPicker({
	slug,
	q: typed,
	onPick,
}: {
	slug: string;
	q: string;
	onPick: (item: Item) => void;
}) {
	const q = useQ();
	const [debounced, setDebounced] = useState(typed.trim());
	useEffect(() => {
		const id = setTimeout(() => setDebounced(typed.trim()), 150);
		return () => clearTimeout(id);
	}, [typed]);
	const res = useQuery(SEARCH, debounced ? { slug, q: debounced } : null);
	// the last answer stays up while the next search runs
	const [last, setLast] = useState<{ q: string; search: SearchResults }>();
	if (res.data && last?.q !== debounced)
		setLast({ q: debounced, search: res.data.search });
	// projects are already loaded, so they match at once, before the server answers
	const shell = useQuery(SHELL, { slug }).data?.workspace?.projects ?? [];
	const ql = typed.trim().toLowerCase();
	const local = shell
		.filter((p) => !ql || p.title.toLowerCase().includes(ql))
		.slice(0, 4);
	const s = debounced ? (res.data?.search ?? last?.search) : undefined;
	const projects = [
		...local,
		...(s?.projects ?? []).filter((p) => !local.some((l) => l.id === p.id)),
	].slice(0, 4);
	const items: Item[] = [
		...projects.map((p) => ({
			kind: "project" as const,
			id: p.id,
			label: p.title,
			sub: p.color ?? undefined,
		})),
		...(s?.tasks ?? []).slice(0, 6).map((t) => ({
			kind: "task" as const,
			id: t.id,
			label: t.name,
			status: t.status,
			sub: t.projectTitle,
		})),
		...(s?.notes ?? []).slice(0, 4).map((n) => ({
			kind: "note" as const,
			id: n.id,
			label: n.title || "Untitled",
		})),
	];
	return (
		<View className="max-h-64 rounded-xl border border-border bg-surface p-1">
			<Text
				className="px-2 py-1.5 font-normal text-xs"
				style={{ color: q.text3 }}
			>
				{items.length
					? "Mention a project, task or note"
					: ql && !s
						? "Searching…"
						: ql
							? "Nothing matches"
							: "Type to find a project, task or note"}
			</Text>
			{items.map((item) => (
				<Pressable
					key={`${item.kind}-${item.id}`}
					accessibilityRole="button"
					onPress={() => onPick(item)}
					className="min-h-9 flex-row items-center gap-2 rounded-lg px-2 py-1.5 active:opacity-60"
				>
					<ItemIcon item={item} />
					<Text
						numberOfLines={1}
						className="flex-1 font-normal text-sm text-foreground"
					>
						{item.label}
					</Text>
					{item.kind === "task" && item.sub && (
						<Text
							numberOfLines={1}
							className="max-w-[40%] font-normal text-xs"
							style={{ color: q.text3 }}
						>
							{item.sub}
						</Text>
					)}
				</Pressable>
			))}
		</View>
	);
}
