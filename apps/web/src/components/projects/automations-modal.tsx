import { useMutation, useQuery } from "@apollo/client/react";
import { type FormEvent, useEffect, useState } from "react";
import { Modal } from "#/components/q/modal";
import { Sk } from "#/components/tasks/skeletons";
import { useLabels } from "#/lib/labels";
import { toast } from "#/lib/toast";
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
import { cn } from "@zadaci/shared/lib/utils";

type Option = { id: string; name: string };
type Rule = Omit<Automation, "id"> & { id?: string };

/** A project's automations (ZAD-158): "when a task moves to Done, notify the lead". */
export function AutomationsModal({
	slug,
	projectId,
	open,
	onOpenChange,
}: {
	slug: string;
	projectId: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const vars = { slug, projectId };
	const { data } = useQuery(PROJECT_AUTOMATIONS, {
		variables: vars,
		skip: !open,
		fetchPolicy: "cache-and-network",
	});
	const saved = data?.workspace?.project?.automations;
	const members = data?.workspace?.members ?? [];
	const labels = useLabels();
	const [rules, setRules] = useState<Rule[] | null>(null);
	const [save, { loading: busy }] = useMutation(SET_PROJECT_AUTOMATIONS);
	// each time it opens, edit a fresh copy of what's saved
	useEffect(() => {
		if (!open) setRules(null);
		else if (saved && !rules) setRules(saved as Rule[]);
	}, [open, saved, rules]);

	const statuses: readonly Option[] = TASK_STATUSES;
	const people: readonly Option[] = members;
	const triggerOptions = (t: Trigger) => (t === "status" ? statuses : labels);
	const actionOptions = (a: Action): readonly Option[] =>
		a === "notify"
			? [...NOTIFY_GROUPS.map(([id, name]) => ({ id, name })), ...people]
			: a === "assign"
				? people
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

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		if (!rules || problems.some(Boolean)) return;
		await toast
			.promise(
				save({
					variables: {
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
					},
				}),
				{
					loading: "Saving automations…",
					success: "Automations saved",
					error: "Couldn't save the automations",
				},
			)
			.then(() => onOpenChange(false))
			.catch(() => {});
	};

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title="Automations"
			sub="When a task changes, do the next step for you. Rules don't set each other off."
			size="lg"
			busy={busy}
			footer={
				<>
					<span className="sp" />
					<button
						type="button"
						className="btn btn-secondary"
						onClick={() => onOpenChange(false)}
					>
						Cancel
					</button>
					<button
						type="submit"
						form="automations-form"
						className={cn("btn btn-primary", busy && "is-loading")}
						disabled={busy || !rules || problems.some(Boolean)}
					>
						Save
					</button>
				</>
			}
		>
			<form id="automations-form" className="modal-b" onSubmit={submit}>
				{!rules ? (
					<div className="fb-rows">
						{[0, 1].map((n) => (
							<Sk key={n} w="100%" h={30} r={8} />
						))}
					</div>
				) : rules.length ? (
					<div className="fb-rows">
						{rules.map((r, i) => (
							<div key={r.id ?? `new-${i}`}>
								<div className="frow" style={{ flexWrap: "wrap" }}>
									<span className="conj">When</span>
									<Choice
										label="When"
										value={r.trigger}
										options={TRIGGERS.map(([id, name]) => ({ id, name }))}
										onChange={(t) =>
											setRule(i, {
												trigger: t as Trigger,
												triggerValue:
													triggerOptions(t as Trigger).at(-1)?.id ?? "",
											})
										}
									/>
									<Choice
										label={r.trigger === "status" ? "Status" : "Label"}
										value={r.triggerValue}
										options={triggerOptions(r.trigger)}
										onChange={(v) => setRule(i, { triggerValue: v })}
									/>
									<span className="conj">then</span>
									<Choice
										label="Then"
										value={r.action}
										options={ACTIONS.map(([id, name]) => ({ id, name }))}
										onChange={(a) =>
											setRule(i, {
												action: a as Action,
												actionValue: actionOptions(a as Action)[0]?.id ?? "",
											})
										}
									/>
									<Choice
										label="Value"
										value={r.actionValue}
										options={actionOptions(r.action)}
										onChange={(v) => setRule(i, { actionValue: v })}
									/>
									<button
										type="button"
										className="ibtn ibtn-xs"
										aria-label="Remove automation"
										onClick={() =>
											setRules((rs) => rs?.filter((_, j) => j !== i) ?? rs)
										}
									>
										<span
											className="icon-[solar--trash-bin-minimalistic-linear] size-[13px]"
											aria-hidden="true"
										/>
									</button>
								</div>
								{problems[i] && (
									<p className="faint" style={{ fontSize: 12, marginLeft: 50 }}>
										{problems[i]}
									</p>
								)}
							</div>
						))}
					</div>
				) : (
					<p className="fb-empty">
						No automations yet. For example: when a task moves to Done, notify
						the project lead.
					</p>
				)}
				{rules && rules.length < MAX_AUTOMATIONS && (
					<div>
						<button
							type="button"
							className="btn btn-sm btn-ghost"
							onClick={() =>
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
						>
							<span
								className="icon-[solar--add-circle-linear] size-3.5"
								aria-hidden="true"
							/>
							Add automation
						</button>
					</div>
				)}
			</form>
		</Modal>
	);
}

function Choice({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: string;
	options: readonly Option[];
	onChange: (value: string) => void;
}) {
	return (
		<select
			className="select"
			aria-label={label}
			value={value}
			onChange={(e) => onChange(e.target.value)}
		>
			{/* a saved value that's gone (a removed label or member) still shows, as a choice to fix */}
			{!options.some((o) => o.id === value) && (
				<option value={value}>Pick…</option>
			)}
			{options.map((o) => (
				<option key={o.id} value={o.id}>
					{o.name}
				</option>
			))}
		</select>
	);
}
