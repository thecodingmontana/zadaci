import { useThemeColor } from "heroui-native";
import { type ReactNode, useEffect, useState } from "react";
import {
	Modal,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { PRIORITIES, TASK_STATUSES } from "@zadaci/shared/lib/tasks";
import {
	AGE_BUCKETS,
	DEFAULT_VIEW,
	DUE_BUCKETS,
	type Filter,
	type FilterField,
	type GroupBy,
	type SortField,
	type ViewState,
} from "@zadaci/shared/lib/view-engine";
import { useLabels } from "@/lib/labels";
import { Icon, type IconName } from "@/icons";
import * as SecureStore from "@/lib/storage";
import { projectColor } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import {
	Av,
	labelColor,
	oneLine,
	PickPill,
	PrIcon,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import { useTaskView } from "./context";

// The task view toolbar, as the website's (components/tasks/toolbar.tsx): search, Filter, Sort and
// Group in a row that scrolls sideways on a phone, then the active filters as chips.

// the phone's store only takes letters, digits, ".", "-" and "_" in a key
const storeKey = (key: string) => `zadaci.view.${key.replace(/[^\w.-]/g, "_")}`;

/** Per-view filters, sort and grouping, remembered on this phone (the website keeps them per browser). */
export function useViewState(key: string, initial?: Partial<ViewState>) {
	const [view, setView] = useState<ViewState>({ ...DEFAULT_VIEW, ...initial });
	useEffect(() => {
		let live = true;
		SecureStore.getItemAsync(storeKey(key))
			.then((saved) => {
				if (live && saved)
					setView({ ...DEFAULT_VIEW, ...initial, ...JSON.parse(saved) });
			})
			.catch(() => {});
		return () => {
			live = false;
		};
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- reload only when the view key changes
	}, [key]);
	const update = (patch: Partial<ViewState>) =>
		setView((v) => {
			const next = { ...v, ...patch };
			void SecureStore.setItemAsync(storeKey(key), JSON.stringify(next)).catch(
				() => {},
			);
			return next;
		});
	return [view, update] as const;
}

const SORTS: [SortField, string][] = [
	["manual", "Manual"],
	["priority", "Priority"],
	["due", "Due date"],
	["start", "Start date"],
	["title", "Title"],
	["status", "Status"],
	["assignee", "Assignee"],
	["created", "Created"],
	["updated", "Last updated"],
];
const SORT_NAME = Object.fromEntries([
	...SORTS,
	["estimate", "Estimate"],
	["project", "Project"],
]) as Record<SortField, string>;
const GROUPS: [GroupBy, string, IconName][] = [
	["status", "Status", "solar:record-circle-linear"],
	["priority", "Priority", "solar:chart-2-linear"],
	["assignee", "Assignee", "solar:user-linear"],
	["project", "Project", "solar:folder-linear"],
	["due", "Due date", "solar:calendar-linear"],
	["none", "No grouping", "hugeicons:minus-sign"],
];

const FIELD_META: Record<FilterField, { name: string; icon: IconName }> = {
	status: { name: "Status", icon: "solar:record-circle-linear" },
	assignee: { name: "Assignee", icon: "solar:user-linear" },
	priority: { name: "Priority", icon: "solar:chart-2-linear" },
	due: { name: "Due date", icon: "solar:calendar-linear" },
	project: { name: "Project", icon: "solar:folder-linear" },
	labels: { name: "Labels", icon: "solar:tag-linear" },
	created: { name: "Created date", icon: "solar:calendar-add-linear" },
	updated: { name: "Updated date", icon: "solar:history-linear" },
};

type Option = { id: string; name: string; icon?: ReactNode };

/** Options for a filter field. */
function useFieldOptions(): (f: FilterField) => Option[] {
	const { members, projects } = useTaskView();
	const q = useQ();
	const labels = useLabels();
	const dot = (c: string) => (
		<View className="size-2 rounded-full" style={{ backgroundColor: c }} />
	);
	return (f) => {
		if (f === "status")
			return TASK_STATUSES.map((s) => ({
				id: s.id,
				name: s.name,
				icon: <StatusIcon status={s.id} />,
			}));
		if (f === "priority")
			return PRIORITIES.map((p) => ({
				id: p.id,
				name: p.name,
				icon: <PrIcon p={p.id} />,
			}));
		if (f === "assignee")
			return [
				{
					id: "none",
					name: "Unassigned",
					icon: <Av name="" empty size={18} />,
				},
				...members.map((m) => ({
					id: m.id,
					name: m.isMe ? `${m.name} (you)` : m.name,
					icon: <Av name={m.name} image={m.image} size={18} />,
				})),
			];
		if (f === "project")
			return projects.map((p) => ({
				id: p.id,
				name: p.title,
				icon: dot(projectColor(p.color)),
			}));
		if (f === "labels")
			return labels.map((l) => ({
				id: l.id,
				name: l.name,
				icon: dot(labelColor(q, l.c)),
			}));
		if (f === "due")
			return DUE_BUCKETS.map((b) => ({ id: b.id, name: b.name }));
		return AGE_BUCKETS.map((b) => ({ id: b.id, name: b.name }));
	};
}

const describe = (opts: Option[], f: Filter) => {
	const names = f.v.map((id) => opts.find((o) => o.id === id)?.name ?? id);
	return names.length
		? names.length > 2
			? `${names.length} selected`
			: names.join(", ")
		: "any";
};

const toggled = (values: string[], id: string) =>
	values.includes(id) ? values.filter((v) => v !== id) : [...values, id];

const ghost = "h-9 flex-row items-center gap-1.5 rounded-lg px-2";

export function ViewToolbar({
	view,
	setView,
	fields,
	group = true,
	right,
	extra,
}: {
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	/** filter fields this view offers (project views drop "project") */
	fields: FilterField[];
	group?: boolean;
	right?: ReactNode;
	extra?: ReactNode;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const [building, setBuilding] = useState(false);
	const label = (text: string, on?: boolean) => (
		<Text
			className="font-medium text-sm"
			style={{ color: on ? accent : q.text2 }}
		>
			{text}
		</Text>
	);
	return (
		<View className="border-b border-border">
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				keyboardShouldPersistTaps="handled"
				contentContainerClassName="items-center gap-1 px-3 py-2"
			>
				<View className="h-9 w-44 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-2.5">
					<Icon name="solar:magnifer-linear" size={13} color={q.text3} />
					<TextInput
						accessibilityLabel="Search tasks"
						placeholder="Search tasks"
						placeholderTextColor={q.text3}
						value={view.q}
						onChangeText={(v) => setView({ q: v })}
						style={oneLine}
						className="h-full flex-1 font-normal text-sm text-foreground"
					/>
				</View>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`Filter${view.filters.length ? `, ${view.filters.length} on` : ""}`}
					onPress={() => setBuilding(true)}
					className={ghost}
					style={
						view.filters.length ? { backgroundColor: `${accent}14` } : undefined
					}
				>
					<Icon
						name="hugeicons:filter"
						size={14}
						color={view.filters.length ? accent : q.text2}
					/>
					{label("Filter", !!view.filters.length)}
					{!!view.filters.length && (
						<View
							className="rounded-md px-1.5"
							style={{ backgroundColor: `${accent}22` }}
						>
							<Text className="font-semibold text-xs text-accent">
								{view.filters.length}
							</Text>
						</View>
					)}
				</Pressable>
				<PickPill
					label="Sort"
					width={240}
					heading="Sort by"
					className={ghost}
					pill={
						<>
							<Icon
								name="solar:sort-vertical-linear"
								size={14}
								color={q.text2}
							/>
							{label(`Sort: ${SORT_NAME[view.sort.f]}`)}
						</>
					}
					items={[
						...SORTS.map(([k, n]) => ({
							id: k,
							name: n,
							on: view.sort.f === k,
						})),
						{
							id: "dir:1",
							name: "Ascending",
							icon: (
								<Icon name="solar:arrow-up-linear" size={13} color={q.text2} />
							),
							on: view.sort.dir === 1,
							separator: true,
						},
						{
							id: "dir:-1",
							name: "Descending",
							icon: (
								<Icon
									name="solar:arrow-down-linear"
									size={13}
									color={q.text2}
								/>
							),
							on: view.sort.dir === -1,
						},
					]}
					onPick={(id) =>
						id.startsWith("dir:")
							? setView({
									sort: { ...view.sort, dir: Number(id.slice(4)) as 1 | -1 },
								})
							: setView({ sort: { ...view.sort, f: id as SortField } })
					}
				/>
				{group && (
					<PickPill
						label="Group"
						width={220}
						heading="Group by"
						className={ghost}
						pill={
							<>
								<Icon
									name="solar:layers-minimalistic-linear"
									size={14}
									color={q.text2}
								/>
								{label(
									`Group: ${GROUPS.find(([k]) => k === view.group)?.[1].replace("No grouping", "None")}`,
								)}
							</>
						}
						items={GROUPS.map(([k, n, icon]) => ({
							id: k,
							name: n,
							icon: <Icon name={icon} size={14} color={q.text2} />,
							on: view.group === k,
						}))}
						onPick={(id) => setView({ group: id as GroupBy })}
					/>
				)}
				{extra}
				{right && <View className="ml-1">{right}</View>}
			</ScrollView>
			<FilterChips
				view={view}
				setView={setView}
				onAdd={() => setBuilding(true)}
			/>
			{building && (
				<FilterSheet
					view={view}
					setView={setView}
					fields={fields}
					onClose={() => setBuilding(false)}
				/>
			)}
		</View>
	);
}

/** The active filters under the toolbar: tap one to change its values, ✕ to drop it. */
function FilterChips({
	view,
	setView,
	onAdd,
}: {
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	onAdd: () => void;
}) {
	const optionsOf = useFieldOptions();
	const q = useQ();
	if (!view.filters.length) return null;
	return (
		<ScrollView
			horizontal
			showsHorizontalScrollIndicator={false}
			contentContainerClassName="items-center gap-1.5 px-3 pb-2"
		>
			<Icon name="hugeicons:filter" size={13} color={q.text3} />
			{view.filters.map((f, i) => (
				// oxlint-disable-next-line react/no-array-index-key -- filters are positional rows
				<View key={i} className="flex-row items-center gap-1.5">
					{i > 0 && (
						<Text className="font-normal text-xs" style={{ color: q.text3 }}>
							and
						</Text>
					)}
					<View className="h-7 flex-row items-center rounded-md border border-border bg-surface pr-1">
						<PickPill
							label={`${FIELD_META[f.f].name} filter`}
							width={240}
							multi
							heading={`${FIELD_META[f.f].name} ${f.op === "not" ? "is not" : "is"}`}
							className="h-7 flex-row items-center gap-1.5 pl-2 pr-1"
							pill={
								<>
									<Icon name={FIELD_META[f.f].icon} size={12} color={q.text2} />
									<Text
										numberOfLines={1}
										className="font-normal text-xs text-foreground"
									>
										<Text className="font-semibold">
											{FIELD_META[f.f].name}
										</Text>{" "}
										{f.op === "not" ? "is not" : "is"}{" "}
										<Text style={{ color: q.text2 }}>
											{describe(optionsOf(f.f), f)}
										</Text>
									</Text>
								</>
							}
							items={optionsOf(f.f).map((o) => ({
								...o,
								on: f.v.includes(o.id),
							}))}
							onPick={(id) =>
								setView({
									filters: view.filters.map((x, j) =>
										j === i ? { ...x, v: toggled(x.v, id) } : x,
									),
								})
							}
						/>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Remove filter"
							hitSlop={6}
							onPress={() =>
								setView({ filters: view.filters.filter((_, j) => j !== i) })
							}
						>
							<Icon
								name="solar:close-circle-linear"
								size={13}
								color={q.text3}
							/>
						</Pressable>
					</View>
				</View>
			))}
			<Pressable
				accessibilityRole="button"
				onPress={onAdd}
				className="h-7 flex-row items-center gap-1 px-1.5"
			>
				<Icon name="hugeicons:plus-sign" size={12} color={q.text2} />
				<Text className="font-medium text-xs" style={{ color: q.text2 }}>
					Add
				</Text>
			</Pressable>
			<Pressable
				accessibilityRole="button"
				onPress={() => setView({ filters: [] })}
				className="h-7 justify-center px-1.5"
			>
				<Text className="font-medium text-xs" style={{ color: q.text2 }}>
					Clear all
				</Text>
			</Pressable>
		</ScrollView>
	);
}

/** "Where Status is …, and Assignee is …": the website's filter builder, in a bottom sheet. */
function FilterSheet({
	view,
	setView,
	fields,
	onClose,
}: {
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	fields: FilterField[];
	onClose: () => void;
}) {
	const optionsOf = useFieldOptions();
	const q = useQ();
	const accent = useThemeColor("accent");
	const [editing, setEditing] = useState<number | null>(null);
	const setRow = (i: number, patch: Partial<Filter>) =>
		setView({
			filters: view.filters.map((f, j) => (j === i ? { ...f, ...patch } : f)),
		});
	const select = (text: string) => (
		<>
			<Text numberOfLines={1} className="font-normal text-sm text-foreground">
				{text}
			</Text>
			<Icon name="solar:alt-arrow-down-linear" size={12} color={q.text2} />
		</>
	);
	const selectClass =
		"h-8 flex-row items-center gap-1.5 rounded-lg border border-border bg-field px-2";
	return (
		<Modal transparent visible animationType="none" onRequestClose={onClose}>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<Sheet
					title="Filter by"
					onClose={onClose}
					footer={
						<View className="flex-row gap-2">
							{!!view.filters.length && (
								<Pressable
									accessibilityRole="button"
									onPress={() => {
										setView({ filters: [] });
										setEditing(null);
									}}
									className="h-10 flex-1 items-center justify-center rounded-lg border border-border"
								>
									<Text className="font-medium text-sm text-foreground">
										Clear all
									</Text>
								</Pressable>
							)}
							<Pressable
								accessibilityRole="button"
								onPress={onClose}
								className="h-10 flex-1 items-center justify-center rounded-lg bg-accent"
							>
								<Text className="font-medium text-sm text-white">Done</Text>
							</Pressable>
						</View>
					}
				>
					<ScrollView
						contentContainerClassName="gap-3 px-4 pb-3"
						keyboardShouldPersistTaps="handled"
					>
						{view.filters.length ? (
							view.filters.map((f, i) => (
								// oxlint-disable-next-line react/no-array-index-key -- filters are positional rows
								<View key={i} className="gap-2">
									<View className="flex-row items-center gap-1.5">
										<Text
											className="w-11 font-normal text-sm"
											style={{ color: q.text3 }}
										>
											{i ? "and" : "Where"}
										</Text>
										<PickPill
											label="Field"
											width={220}
											className={selectClass}
											pill={select(FIELD_META[f.f].name)}
											items={fields.map((k) => ({
												id: k,
												name: FIELD_META[k].name,
												icon: (
													<Icon
														name={FIELD_META[k].icon}
														size={14}
														color={q.text2}
													/>
												),
												on: k === f.f,
											}))}
											onPick={(k) => {
												setRow(i, { f: k as FilterField, v: [] });
												setEditing(i);
											}}
										/>
										<PickPill
											label="Operator"
											width={160}
											className={selectClass}
											pill={select(f.op === "not" ? "is not" : "is")}
											items={[
												{ id: "is", name: "is", on: f.op === "is" },
												{ id: "not", name: "is not", on: f.op === "not" },
											]}
											onPick={(op) => setRow(i, { op: op as Filter["op"] })}
										/>
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Remove filter"
											onPress={() => {
												setView({
													filters: view.filters.filter((_, j) => j !== i),
												});
												setEditing(null);
											}}
											className="ml-auto size-8 items-center justify-center"
										>
											<Icon
												name="solar:trash-bin-minimalistic-linear"
												size={15}
												color={q.text2}
											/>
										</Pressable>
									</View>
									<Pressable
										accessibilityRole="button"
										accessibilityState={{ expanded: editing === i }}
										onPress={() => setEditing(editing === i ? null : i)}
										className="ml-12 h-9 flex-row items-center gap-2 rounded-lg border border-border bg-field px-2.5"
									>
										<Text
											numberOfLines={1}
											className="flex-1 font-normal text-sm text-foreground"
											style={f.v.length ? undefined : { color: q.text3 }}
										>
											{f.v.length ? describe(optionsOf(f.f), f) : "Select…"}
										</Text>
										<Icon
											name="solar:alt-arrow-down-linear"
											size={12}
											color={q.text2}
										/>
									</Pressable>
									{editing === i && (
										<View className="ml-12 rounded-lg border border-border p-1">
											{optionsOf(f.f).map((o) => {
												const on = f.v.includes(o.id);
												return (
													<Pressable
														key={o.id}
														accessibilityRole="checkbox"
														accessibilityState={{ checked: on }}
														onPress={() => setRow(i, { v: toggled(f.v, o.id) })}
														className="min-h-9 flex-row items-center gap-2.5 rounded-md px-2"
													>
														<View
															className="size-4 items-center justify-center rounded border"
															style={{
																borderColor: on ? accent : q.borderStrong,
																backgroundColor: on ? accent : undefined,
															}}
														>
															{on && (
																<Icon name="tick" size={11} color="#fff" />
															)}
														</View>
														{o.icon}
														<Text className="flex-1 font-normal text-sm text-foreground">
															{o.name}
														</Text>
													</Pressable>
												);
											})}
										</View>
									)}
								</View>
							))
						) : (
							<Text
								className="font-normal text-sm leading-5"
								style={{ color: q.text2 }}
							>
								No filters applied. Combine filters to narrow the task list,
								e.g. Status is In Progress and Assignee is Sarah.
							</Text>
						)}
						<View className="gap-2 border-t border-border pt-3">
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								Add filter:
							</Text>
							<View className="flex-row flex-wrap gap-1.5">
								{fields.map((k) => (
									<Pressable
										key={k}
										accessibilityRole="button"
										onPress={() => {
											setView({
												filters: [...view.filters, { f: k, op: "is", v: [] }],
											});
											setEditing(view.filters.length);
										}}
										className="h-7 flex-row items-center gap-1 rounded-md border border-border px-2"
									>
										<Icon name={FIELD_META[k].icon} size={11} color={q.text2} />
										<Text className="font-medium text-xs text-foreground">
											{FIELD_META[k].name}
										</Text>
									</Pressable>
								))}
							</View>
						</View>
					</ScrollView>
				</Sheet>
			</GestureHandlerRootView>
		</Modal>
	);
}

export const ALL_FIELDS: FilterField[] = [
	"status",
	"assignee",
	"priority",
	"due",
	"project",
	"labels",
	"created",
	"updated",
];
export const PROJECT_FIELDS: FilterField[] = ALL_FIELDS.filter(
	(f) => f !== "project",
);
