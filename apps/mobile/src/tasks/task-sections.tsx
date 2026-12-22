import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Button, Spinner } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Image, Pressable, Text, TextInput, View } from "react-native";
import {
	CREATE_TASK,
	REMOVE_ATTACHMENT,
} from "@zadaci/shared/graphql/operations";
import { FILE_TYPES, fileKind, fmtSize } from "@zadaci/shared/lib/files";
import { descriptionHtml } from "@zadaci/shared/lib/tasks";
import { daysUntil, relDay } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { ImageViewer } from "@/image-viewer";
import { Icon, iconOf } from "@/icons";
import { graphql } from "@/lib/api";
import { Av, noOutline, useQ } from "@/workspace/task-bits";
import type { TaskCtx } from "./task-fields";
import { attachToTask } from "@/lib/upload";
import { useOwner } from "@/lib/use-data";

/**
 * A description's simple HTML as plain text for the app's editor: paragraphs become blank lines,
 * list items "• " lines.
 */
export function descriptionText(html: string | null) {
	if (!html) return "";
	return html
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<li[^>]*>/gi, "• ")
		.replace(/<\/(p|div|h4)>/gi, "\n\n")
		.replace(/<\/(li|ul|ol)>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, "&")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

/** A section heading, as the drawer's `.dsec-h`: a title, a count, and actions on the right. */
export function SectionHead({
	title,
	count,
	children,
}: {
	title: string;
	count?: string | number;
	children?: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="mt-6 mb-2 flex-row items-center gap-2">
			<Text className="font-semibold text-sm text-foreground">{title}</Text>
			{count !== undefined && (
				<Text className="font-normal text-xs" style={{ color: q.text3 }}>
					{count}
				</Text>
			)}
			<View className="flex-1" />
			{children}
		</View>
	);
}

/** The title, editable in place; saved when you leave it. */
export function TitleEdit({ t, editable, save }: TaskCtx) {
	const [title, setTitle] = useState(t.name);
	// a new name from the server replaces what's in the box
	const [name, setName] = useState(t.name);
	if (t.name !== name) {
		setName(t.name);
		setTitle(t.name);
	}
	const done = () => {
		const next = title.trim();
		if (next && next !== t.name) void save(t, { title: next });
		else setTitle(t.name);
	};
	return (
		<TextInput
			accessibilityLabel="Task title"
			value={title}
			editable={editable}
			multiline
			submitBehavior="blurAndSubmit"
			onChangeText={(v) => setTitle(v.replace(/\n/g, ""))}
			onBlur={done}
			style={{ ...noOutline, paddingVertical: 0 }}
			className="font-semibold text-xl text-foreground"
		/>
	);
}

/**
 * The description: plain text here, saved as the drawer's simple HTML when you leave it.
 * shortcut: bold, italics and lists written on the website show as plain text, and saving an edit
 * here keeps paragraphs and **marks** only; a rich editor would keep the rest.
 */
export function Description({ t, editable, save }: TaskCtx) {
	const q = useQ();
	const original = descriptionText(t.description);
	const [text, setText] = useState(original);
	// a new description from the server replaces what's in the box
	const [shown, setShown] = useState(original);
	if (original !== shown) {
		setShown(original);
		setText(original);
	}
	return (
		<View>
			<SectionHead title="Description" />
			{editable ? (
				<TextInput
					accessibilityLabel="Description"
					placeholder="Add a description…"
					placeholderTextColor={q.text3}
					value={text}
					onChangeText={setText}
					multiline
					textAlignVertical="top"
					onBlur={() => {
						const next = text.trim();
						if (next === original) return;
						void save(t, { description: next ? descriptionHtml(next) : null });
					}}
					style={noOutline}
					className="min-h-[72px] rounded-lg border border-border bg-field px-3 py-2.5 font-normal text-sm leading-5 text-foreground"
				/>
			) : (
				<Text className="font-normal text-sm leading-5 text-foreground">
					{original || "No description."}
				</Text>
			)}
		</View>
	);
}

/** Subtasks: ticked off in place, each opening its own page; a box to add one. */
export function Subtasks({
	slug,
	t,
	editable,
	members,
	save,
	change,
}: TaskCtx) {
	const q = useQ();
	const [title, setTitle] = useState("");
	const done = t.subtasks.filter((s) => s.status === "completed").length;
	const pct = t.subtasks.length
		? Math.round((done / t.subtasks.length) * 100)
		: 0;
	async function add() {
		const name = title.trim();
		if (!name) return;
		setTitle("");
		const now = new Date().toISOString();
		try {
			await change(
				() =>
					graphql(CREATE_TASK, {
						slug,
						input: {
							projectId: t.projectId,
							parentId: t.id,
							title: name,
							status: "todo",
						},
					}),
				(d) => {
					d.subtasks.push({
						id: `new-${Date.now()}`,
						key: "",
						number: 0,
						name,
						status: "todo",
						priority: "none",
						projectId: d.projectId,
						parentId: d.id,
						assigneeId: null,
						assigneeIds: [],
						dueDate: null,
						startDate: null,
						labels: [],
						estimate: null,
						recur: null,
						sortOrder: d.subtasks.length,
						completedAt: null,
						archivedAt: null,
						createdAt: now,
						updatedAt: now,
						isFavorite: false,
						subtaskCount: 0,
						subtaskDone: 0,
						commentCount: 0,
						attachmentCount: 0,
						dependsOn: [],
					});
					d.subtaskCount += 1;
				},
			);
		} catch (error) {
			setTitle(name);
			toast.error("Couldn't add the task", { desc: (error as Error).message });
		}
	}
	return (
		<View>
			<SectionHead title="Subtasks" count={`${done}/${t.subtasks.length}`}>
				{t.subtasks.length > 0 && (
					<View
						className="h-1.5 w-[90px] overflow-hidden rounded-full"
						style={{ backgroundColor: q.surface2 }}
					>
						<View
							className="h-full rounded-full bg-accent"
							style={{
								width: `${pct}%`,
								...(done === t.subtasks.length && { backgroundColor: q.green }),
							}}
						/>
					</View>
				)}
			</SectionHead>
			{t.subtasks.map((s) => {
				const sDone = s.status === "completed";
				const m = members.find((x) => x.id === s.assigneeId);
				return (
					<View
						key={s.id}
						className="min-h-10 flex-row items-center gap-2.5 border-b border-border"
					>
						<Pressable
							accessibilityRole="checkbox"
							accessibilityState={{ checked: sDone, disabled: !editable }}
							accessibilityLabel={`${sDone ? "Reopen" : "Complete"} subtask ${s.name}`}
							disabled={!editable}
							onPress={() => save(s, { status: sDone ? "todo" : "completed" })}
							hitSlop={8}
							className="size-[18px] items-center justify-center rounded-[5px] border"
							style={{
								borderColor: sDone ? q.done : q.borderStrong,
								...(sDone && { backgroundColor: q.done }),
							}}
						>
							{sDone && <Icon name="tick" size={11} color="#fff" />}
						</Pressable>
						<Pressable
							className="min-w-0 flex-1 py-2.5"
							// a subtask opens as a task of its own, with a way back
							onPress={() =>
								router.push({ pathname: "/task/[id]", params: { id: s.id } })
							}
						>
							<Text
								numberOfLines={1}
								className={`font-normal text-sm ${sDone ? "text-muted line-through" : "text-foreground"}`}
							>
								{s.name}
							</Text>
						</Pressable>
						{s.dueDate && (
							<View className="flex-row items-center gap-1">
								<Icon
									name="solar:calendar-linear"
									size={12}
									color={!sDone && daysUntil(s.dueDate) < 0 ? q.red : q.text3}
								/>
								<Text
									className="font-normal text-xs"
									style={{
										color: !sDone && daysUntil(s.dueDate) < 0 ? q.red : q.text3,
									}}
								>
									{relDay(s.dueDate)}
								</Text>
							</View>
						)}
						{m && <Av name={m.name} image={m.image} size={18} />}
						<Icon
							name="solar:alt-arrow-right-linear"
							size={14}
							color={q.text3}
						/>
					</View>
				);
			})}
			{editable && (
				<View className="min-h-10 flex-row items-center gap-2.5">
					<Icon name="hugeicons:plus-sign" size={15} color={q.text3} />
					<TextInput
						accessibilityLabel="Add subtask"
						placeholder="Add subtask"
						placeholderTextColor={q.text3}
						value={title}
						onChangeText={setTitle}
						onSubmitEditing={add}
						submitBehavior="submit"
						returnKeyType="done"
						style={noOutline}
						className="flex-1 py-2.5 font-normal text-sm text-foreground"
					/>
				</View>
			)}
		</View>
	);
}

/** Files on the task: images shown, others by kind; upload from the phone, remove, open. */
export function Attachments({ slug, t, editable, reload, change }: TaskCtx) {
	const q = useQ();
	const owner = useOwner();
	const [uploading, setUploading] = useState<string[]>([]);
	const [viewing, setViewing] = useState<{ url: string; name: string } | null>(
		null,
	);

	async function pick() {
		const picked = await DocumentPicker.getDocumentAsync({
			multiple: true,
			copyToCacheDirectory: true,
		});
		if (picked.canceled) return;
		setUploading(picked.assets.map((a) => a.name));
		for (const file of picked.assets)
			await attachToTask(owner, slug, t.id, file)
				.then((sent) => {
					if (sent === "queued")
						toast.success(`${file.name} will upload once you're online`);
				})
				.catch((e: Error) =>
					toast.error(`Couldn't upload ${file.name}`, { desc: e.message }),
				);
		await reload();
		setUploading([]);
	}

	const remove = (id: string, name: string) =>
		void toast
			.promise(
				change(
					() => graphql(REMOVE_ATTACHMENT, { slug, id }),
					(d) => {
						d.attachments = d.attachments.filter((a) => a.id !== id);
					},
				),
				{
					loading: `Removing ${name}…`,
					success: `Removed ${name}`,
					error: "Couldn't remove the file",
				},
			)
			.catch(() => {});

	return (
		<View>
			<SectionHead title="Attachments" count={t.attachments.length}>
				{editable && (
					<Button
						size="sm"
						variant="ghost"
						onPress={pick}
						isDisabled={uploading.length > 0}
					>
						<Icon name="solar:upload-linear" size={13} color={q.text2} />
						<Button.Label>Upload</Button.Label>
					</Button>
				)}
			</SectionHead>
			{uploading.map((name) => (
				<View
					key={name}
					className="mb-1.5 flex-row items-center gap-2.5 rounded-xl border border-border p-2.5"
				>
					<Spinner size="sm" />
					<Text
						numberOfLines={1}
						className="flex-1 font-normal text-sm text-foreground"
					>
						{name}
					</Text>
				</View>
			))}
			{t.attachments.length ? (
				<View className="gap-2">
					{t.attachments.map((f) => {
						const k = FILE_TYPES[fileKind(f.name)];
						const image =
							f.mime?.startsWith("image/") ?? fileKind(f.name) === "img";
						return (
							<Pressable
								key={f.id}
								accessibilityRole={image ? "imagebutton" : "link"}
								accessibilityLabel={`Open ${f.name}`}
								onPress={() =>
									image
										? setViewing({ url: f.url, name: f.name })
										: void WebBrowser.openBrowserAsync(f.url)
								}
								className="overflow-hidden rounded-xl border border-border bg-surface"
							>
								{image && (
									<Image
										source={{ uri: f.url }}
										accessibilityIgnoresInvertColors
										resizeMode="cover"
										style={{
											width: "100%",
											height: 160,
											backgroundColor: q.surface2,
										}}
									/>
								)}
								<View className="flex-row items-center gap-2.5 p-2.5">
									{!image && (
										<View
											className="size-8 items-center justify-center rounded-lg"
											style={{ backgroundColor: `${k.c}22` }}
										>
											<Icon name={iconOf(k.icon)} size={15} color={k.c} />
										</View>
									)}
									<View className="min-w-0 flex-1">
										<Text
											numberOfLines={1}
											className="font-medium text-sm text-foreground"
										>
											{f.name}
										</Text>
										<Text
											className="font-normal text-xs"
											style={{ color: q.text3 }}
										>
											{k.name} · {fmtSize(f.size)}
										</Text>
									</View>
									{editable && (
										<Pressable
											accessibilityRole="button"
											accessibilityLabel={`Remove ${f.name}`}
											onPress={() => remove(f.id, f.name)}
											hitSlop={8}
										>
											<Icon
												name="solar:close-circle-linear"
												size={16}
												color={q.text3}
											/>
										</Pressable>
									)}
								</View>
							</Pressable>
						);
					})}
				</View>
			) : (
				!uploading.length &&
				editable && (
					<Pressable
						accessibilityRole="button"
						onPress={pick}
						className="flex-row items-center justify-center gap-2 rounded-xl border border-dashed p-3"
						style={{ borderColor: q.borderStrong }}
					>
						<Icon name="solar:paperclip-linear" size={15} color={q.text3} />
						<Text className="font-normal text-sm" style={{ color: q.text3 }}>
							Tap to attach files
						</Text>
					</Pressable>
				)
			)}
			<ImageViewer
				url={viewing?.url ?? null}
				name={viewing?.name ?? ""}
				onClose={() => setViewing(null)}
			/>
		</View>
	);
}

const PR_STATE: Record<string, [string, "green" | "violet" | "red"]> = {
	open: ["Open", "green"],
	merged: ["Merged", "violet"],
	closed: ["Closed", "red"],
};

/** Pull requests on GitHub that mention this task. */
export function PullRequests({ t }: Pick<TaskCtx, "t">) {
	const q = useQ();
	if (!t.githubPrs?.length) return null;
	return (
		<View>
			<SectionHead title="Pull requests" />
			{t.githubPrs.map((p) => {
				const [label, tone] = PR_STATE[p.state] ?? ["Open", "green"];
				return (
					<Pressable
						key={`${p.repo}#${p.number}`}
						accessibilityRole="link"
						onPress={() => void WebBrowser.openBrowserAsync(p.url)}
						className="flex-row items-center gap-2 py-1.5"
					>
						<Icon name="solar:code-file-linear" size={15} color={q.text2} />
						<Text
							numberOfLines={1}
							className="flex-1 font-normal text-sm text-foreground"
						>
							{p.title}
						</Text>
						<Text className="font-normal text-xs" style={{ color: q.text3 }}>
							#{p.number}
						</Text>
						<Text className="font-medium text-xs" style={{ color: q[tone] }}>
							{label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

/** Invoices in Invloo made from this task's time (Invloo notes them over MCP). */
export function Invoices({ t }: Pick<TaskCtx, "t">) {
	const q = useQ();
	if (!t.invoiceLinks?.length) return null;
	return (
		<View>
			<SectionHead title="Invoices" />
			{t.invoiceLinks.map((i) => (
				<Pressable
					key={i.url}
					accessibilityRole="link"
					onPress={() => void WebBrowser.openBrowserAsync(i.url)}
					className="flex-row items-center gap-2 py-1.5"
				>
					<Icon name="solar:bill-list-linear" size={15} color={q.text2} />
					<Text
						numberOfLines={1}
						className="flex-1 font-normal text-sm text-foreground"
					>
						Invoiced: {i.number}
					</Text>
					<Text
						className="font-normal text-xs capitalize"
						style={{ color: q.text3 }}
					>
						{i.status}
					</Text>
				</Pressable>
			))}
		</View>
	);
}
