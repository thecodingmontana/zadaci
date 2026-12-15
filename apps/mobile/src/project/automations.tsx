import { Button, Spinner, useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	PROJECT_AUTOMATIONS,
	SET_PROJECT_AUTOMATIONS,
} from "@zadaci/shared/graphql/operations";
import {
	ACTIONS,
	type Action,
	type Automation,
	automationProblem,
	MAX_AUTOMATIONS,
	NOTIFY_GROUPS,
	TRIGGERS,
	type Trigger,
} from "@zadaci/shared/lib/automations";
import { PRIORITIES, TASK_STATUSES } from "@zadaci/shared/lib/tasks";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useLabels } from "@/lib/labels";
import { useQuery } from "@/lib/query";
import { SkeletonRows } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import { PickPill, useQ } from "@/workspace/task-bits";

// A project's automations, as the website's window (components/projects/automations-modal.tsx):
// "when a task moves to Done, notify the lead".

type Option = { id: string; name: string };
type Rule = Omit<Automation, "id"> & { id?: string };

export function AutomationsSheet({
	slug,
	projectId,
	onClose,
}: {
	slug: string;
	projectId: string;
	onClose: () => void;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const vars = { slug, projectId };
	const query = useQuery(PROJECT_AUTOMATIONS, vars);
	const saved = query.data?.workspace?.project?.automations;
	const members = query.data?.workspace?.members ?? [];
	const labels = useLabels();
	const [rules, setRules] = useState<Rule[] | null>(null);
	const [busy, setBusy] = useState(false);
	// edit a copy of what's saved (from the phone at once, then the server)
	useEffect(() => {
		if (saved && !rules) setRules(saved as Rule[]);
	}, [saved, rules]);

	const statuses: readonly Option[] = TASK_STATUSES;
	const triggerOptions = (t: Trigger): readonly Option[] =>
		t === "status" ? statuses : labels;
	const actionOptions = (a: Action): readonly Option[] =>
		a === "notify"
			? [...NOTIFY_GROUPS.map(([id, name]) => ({ id, name })), ...members]
			: a === "assign"
				? members
				: a === "label"
					? labels
					: a === "priority"
						? PRIORITIES
						: statuses;
	const setRule = (i: number, patch: Partial<Rule>) =>
		setRules(
			(rs) => rs?.map((r, j) => (j === i ? { ...r, ...patch } : r)) ?? rs,
		);
	const problems = (rules ?? []).map((r) =>
		automationProblem(
			{ id: "", ...r },
			labels.map((l) => l.id),
			members.map((m) => m.id),
		),
	);

	const save = async () => {
		if (!rules || problems.some(Boolean)) return;
		setBusy(true);
		try {
			await query.change(
				() =>
					graphql(SET_PROJECT_AUTOMATIONS, {
						...vars,
						automations: rules.map(
							({ id, trigger, triggerValue, action, actionValue }) => ({
								id,
								trigger,
								triggerValue,
								action,
								actionValue,
							}),
						),
					}),
				(draft) => {
					if (draft.workspace?.project)
						draft.workspace.project.automations = rules.map((r, i) => ({
							...r,
							id: r.id ?? `new-${i}`,
						}));
				},
			);
			toast.success("Automations saved");
			onClose();
		} catch (e) {
			toast.error("Couldn't save the automations", {
				desc: (e as Error).message,
			});
		} finally {
			setBusy(false);
		}
	};

	const pick = (
		label: string,
		value: string,
		options: readonly Option[],
		onPick: (v: string) => void,
	) => (
		<PickPill
			label={label}
			width={260}
			pill={
				<>
					<Text
						numberOfLines={1}
						className="font-normal text-[13px] text-foreground"
					>
						{options.find((o) => o.id === value)?.name ?? "Pick…"}
					</Text>
					<Icon name="solar:alt-arrow-down-linear" size={12} color={q.text2} />
				</>
			}
			items={options.map((o) => ({
				id: o.id,
				name: o.name,
				on: o.id === value,
			}))}
			onPick={onPick}
		/>
	);
	const word = (t: string) => (
		<Text className="font-normal text-[13px]" style={{ color: q.text3 }}>
			{t}
		</Text>
	);

	return (
		<Modal transparent animationType="none" onRequestClose={onClose}>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<Sheet
					title="Automations"
					busy={busy}
					onClose={onClose}
					footer={
						<Button
							size="md"
							onPress={() => void save()}
							isDisabled={busy || !rules || problems.some(Boolean)}
						>
							{busy ? (
								<Spinner color={onAccent} />
							) : (
								<Button.Label>Save</Button.Label>
							)}
						</Button>
					}
				>
					<ScrollView contentContainerClassName="gap-3 px-4 pb-4">
						<Text
							className="font-normal text-sm leading-5"
							style={{ color: q.text3 }}
						>
							When a task changes, do the next step for you. Rules don't set
							each other off.
						</Text>
						{!rules ? (
							<SkeletonRows rows={2} />
						) : rules.length ? (
							rules.map((r, i) => (
								<View
									key={r.id ?? `new-${i}`}
									className="gap-2 rounded-xl border border-border p-3"
								>
									<View className="flex-row flex-wrap items-center gap-2">
										{word("When a task")}
										{pick(
											"When",
											r.trigger,
											TRIGGERS.map(([id, name]) => ({ id, name })),
											(t) =>
												setRule(i, {
													trigger: t as Trigger,
													triggerValue:
														triggerOptions(t as Trigger).at(-1)?.id ?? "",
												}),
										)}
										{pick(
											r.trigger === "status" ? "Status" : "Label",
											r.triggerValue,
											triggerOptions(r.trigger),
											(v) => setRule(i, { triggerValue: v }),
										)}
									</View>
									<View className="flex-row flex-wrap items-center gap-2">
										{word("then")}
										{pick(
											"Then",
											r.action,
											ACTIONS.map(([id, name]) => ({ id, name })),
											(a) =>
												setRule(i, {
													action: a as Action,
													actionValue: actionOptions(a as Action)[0]?.id ?? "",
												}),
										)}
										{pick(
											"Value",
											r.actionValue,
											actionOptions(r.action),
											(v) => setRule(i, { actionValue: v }),
										)}
										<View className="flex-1" />
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Remove automation"
											hitSlop={8}
											onPress={() =>
												setRules((rs) => rs?.filter((_, j) => j !== i) ?? rs)
											}
										>
											<Icon
												name="solar:trash-bin-minimalistic-linear"
												size={16}
												color={q.text2}
											/>
										</Pressable>
									</View>
									{problems[i] && word(problems[i])}
								</View>
							))
						) : (
							word(
								"No automations yet. For example: when a task moves to Done, notify the project lead.",
							)
						)}
						{rules && rules.length < MAX_AUTOMATIONS && (
							<Pressable
								accessibilityRole="button"
								onPress={() =>
									setRules((rs) => [
										...(rs ?? []),
										{
											trigger: "status",
											triggerValue: "completed",
											action: "notify",
											actionValue: "lead",
										},
									])
								}
								className="min-h-11 flex-row items-center gap-2"
							>
								<Icon
									name="solar:add-circle-linear"
									size={16}
									color={q.text2}
								/>
								<Text
									className="font-medium text-sm"
									style={{ color: q.text2 }}
								>
									Add automation
								</Text>
							</Pressable>
						)}
					</ScrollView>
				</Sheet>
			</GestureHandlerRootView>
		</Modal>
	);
}
