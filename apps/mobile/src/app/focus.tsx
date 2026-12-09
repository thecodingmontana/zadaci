import { Button, useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { isClosed } from "@zadaci/shared/lib/tasks";
import { fmtClock, fmtDuration } from "@zadaci/shared/lib/time";
import { Icon } from "@/icons";
import { type Lengths, useFocus } from "@/lib/focus";
import { useWorkspace } from "@/lib/workspaces";
import { Ring } from "@/focus/ring";
import { SkeletonRows } from "@/workspace/parts";
import { Page } from "@/workspace/shell";
import { useQ } from "@/workspace/task-bits";
import { useTasks } from "@/workspace/tasks";

// Focus: the website's focus widget as a screen. The task on the clock, the clock in a ring, Stop
// and Pause (or Start / Resume) and Skip, then your tasks in To do / Completed: tap one to put
// it on the clock, its play button starts it, the circle ticks it off.

const midnight = () => {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d.toISOString();
};

export default function Focus() {
	const slug = useWorkspace();
	const f = useFocus(slug);
	const t = useTasks(slug);
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const muted = useThemeColor("muted");
	const fg = useThemeColor("foreground");
	const [tab, setTab] = useState<"todo" | "done">("todo");
	const [settings, setSettings] = useState(false);
	const [picked, setPicked] = useState<{ id: string; name: string } | null>(
		null,
	);

	const since = midnight();
	const mine = t.tasks.filter(
		(x) => !x.parentId && x.assigneeIds.includes(t.meId),
	);
	const todo = mine.filter((x) => !isClosed(x.status));
	// just ticked here: done today, before the server has said when
	const finished = mine.filter(
		(x) =>
			x.status === "completed" && (!x.completedAt || x.completedAt >= since),
	);
	const all = todo.length + finished.length;
	useEffect(() => {
		if (!picked && todo[0]) setPicked({ id: todo[0].id, name: todo[0].name });
	}, [picked, todo]);

	const tint = f.phase === "break" ? q.blue : accent;
	const task = f.task ?? (f.phase ? null : picked);

	const row = (x: TaskItem) => {
		const done = x.status === "completed";
		const on = x.id === (f.task?.id ?? picked?.id);
		return (
			<View
				key={x.id}
				className="flex-row items-center gap-3 rounded-xl border px-3.5 py-3"
				style={{
					borderColor: on ? accent : q.borderStrong,
					backgroundColor: on ? `${accent}14` : undefined,
				}}
			>
				<Pressable
					accessibilityRole="checkbox"
					accessibilityState={{ checked: done, disabled: !t.canEdit(x) }}
					accessibilityLabel={done ? `Reopen ${x.name}` : `Complete ${x.name}`}
					disabled={!t.canEdit(x)}
					onPress={() => t.toggle(x)}
					hitSlop={8}
					className="size-5 items-center justify-center rounded-full border-[1.5px]"
					style={{
						borderColor: done ? q.done : q.borderStrong,
						backgroundColor: done ? q.done : undefined,
					}}
				>
					{done && <Icon name="tick" size={11} color="#fff" />}
				</Pressable>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`Put ${x.name} on the clock`}
					disabled={done}
					onPress={() => setPicked({ id: x.id, name: x.name })}
					className="min-w-0 flex-1"
				>
					<Text
						numberOfLines={2}
						className={`font-normal text-[15px] leading-5 ${done ? "text-muted line-through" : "text-foreground"}`}
					>
						{x.name}
					</Text>
				</Pressable>
				{!done && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={`Start ${x.name}`}
						disabled={f.busy}
						onPress={() => f.play({ id: x.id, name: x.name })}
						hitSlop={6}
						className="size-8 items-center justify-center rounded-full border-[1.5px]"
						style={{ borderColor: accent }}
					>
						<Icon name="solar:play-bold" size={13} color={accent} />
					</Pressable>
				)}
			</View>
		);
	};

	return (
		<Page title="Focus" back>
			<View className="gap-5 pb-6">
				{/* the kind, or what's on the clock; the lengths */}
				<View className="flex-row items-center gap-2">
					{f.phase ? (
						<View
							className="flex-row items-center gap-2 rounded-full px-3 py-1.5"
							style={{ backgroundColor: `${tint}1f` }}
						>
							<View
								className="size-2 rounded-full"
								style={{ backgroundColor: tint, opacity: f.isPaused ? 0.5 : 1 }}
							/>
							<Text
								className="font-semibold text-[13px]"
								style={{ color: tint }}
							>
								{f.isPaused ? `${f.label} · paused` : f.label}
							</Text>
						</View>
					) : (
						<View
							className="flex-row rounded-lg p-0.5"
							style={{ backgroundColor: q.surface2 }}
						>
							{(["focus", "stopwatch"] as const).map((m) => (
								<Pressable
									key={m}
									accessibilityRole="button"
									accessibilityState={{ selected: f.mode === m }}
									onPress={() => f.setMode(m)}
									className={`rounded-md px-3 py-1.5 ${f.mode === m ? "bg-background" : ""}`}
								>
									<Text
										className="font-medium text-[13px]"
										style={{ color: f.mode === m ? fg : q.text2 }}
									>
										{m === "focus" ? `Focus ${f.lengths.focus}m` : "Stopwatch"}
									</Text>
								</Pressable>
							))}
						</View>
					)}
					<View className="flex-1" />
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Session lengths"
						accessibilityState={{ expanded: settings }}
						onPress={() => setSettings((s) => !s)}
						className="size-9 items-center justify-center rounded-lg"
						style={settings ? { backgroundColor: q.surface2 } : undefined}
					>
						<Icon name="solar:tuning-2-linear" size={19} color={q.text2} />
					</Pressable>
				</View>

				{settings && (
					<LengthsPanel lengths={f.lengths} onChange={f.setLengths} />
				)}

				{/* the task on the clock */}
				<View
					className="flex-row items-center gap-3 rounded-xl px-4 py-3"
					style={{ backgroundColor: q.surface2 }}
				>
					<Text
						numberOfLines={1}
						className="min-w-0 flex-1 font-medium text-[15px]"
						style={{ color: task ? fg : q.text3 }}
					>
						{task?.name ??
							(f.phase === "break" ? "Rest a little" : "Pick a task below")}
					</Text>
					{f.phase !== "stopwatch" && f.mode === "focus" && (
						<Text
							className="font-normal text-[13px]"
							style={{ color: q.text3 }}
						>
							{f.round + 1}/{f.lengths.every}
						</Text>
					)}
				</View>

				<View className="items-center">
					<Ring
						size={248}
						stroke={8}
						done={f.done}
						color={tint}
						track={q.surface2}
					>
						<Text
							accessibilityRole="timer"
							className="font-semibold text-[56px] text-foreground"
							style={{ fontVariant: ["tabular-nums"], letterSpacing: -1.5 }}
						>
							{fmtClock(f.seconds)}
						</Text>
					</Ring>
				</View>

				<View className="flex-row items-center gap-3">
					<View className="flex-1">
						<Button
							variant="secondary"
							isDisabled={!f.phase || f.busy}
							onPress={f.end}
						>
							<Button.Label>Stop</Button.Label>
						</Button>
					</View>
					<View className="flex-1">
						<Pressable
							accessibilityRole="button"
							disabled={f.busy || (!f.phase && !picked)}
							onPress={() =>
								f.phase && !f.isPaused
									? f.pause()
									: f.isPaused
										? f.play()
										: picked && f.play(picked)
							}
							className="h-11 flex-row items-center justify-center gap-2 rounded-xl"
							style={{
								backgroundColor: tint,
								opacity: f.busy || (!f.phase && !picked) ? 0.6 : 1,
							}}
						>
							<Icon
								name={
									f.phase && !f.isPaused
										? "solar:pause-bold"
										: "solar:play-bold"
								}
								size={16}
								color={onAccent}
							/>
							<Text
								className="font-semibold text-[15px]"
								style={{ color: onAccent }}
							>
								{f.phase && !f.isPaused
									? "Pause"
									: f.isPaused
										? "Resume"
										: "Start"}
							</Text>
						</Pressable>
					</View>
					{(f.phase === "focus" || f.phase === "break") && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={
								f.phase === "break" ? "Skip the break" : "Skip to the break"
							}
							disabled={f.busy}
							onPress={f.skip}
							className="size-11 items-center justify-center rounded-xl border"
							style={{ borderColor: q.borderStrong }}
						>
							<Icon name="solar:skip-next-linear" size={18} color={q.text2} />
						</Pressable>
					)}
				</View>

				<Text
					className="text-center font-normal text-[13px]"
					style={{ color: muted }}
				>
					{f.today.sessions
						? `Focused ${fmtDuration(f.today.seconds)} today · ${f.today.sessions} ${f.today.sessions === 1 ? "session" : "sessions"}`
						: f.today.seconds
							? `Focused ${fmtDuration(f.today.seconds)} today`
							: "No focus sessions yet today"}
				</Text>

				{/* today's tasks */}
				<View className="gap-3">
					<View className="flex-row items-center gap-3">
						<Text className="font-semibold text-[17px] text-foreground">
							Tasks
						</Text>
						{all > 0 && (
							<View
								className="h-1 flex-1 overflow-hidden rounded-full"
								style={{ backgroundColor: q.surface2 }}
							>
								<View
									className="h-full rounded-full"
									style={{
										width: `${(finished.length / all) * 100}%`,
										backgroundColor: q.done,
									}}
								/>
							</View>
						)}
						<Text
							className="font-normal text-[13px]"
							style={{ color: q.text3 }}
						>
							{t.ws ? `${finished.length} of ${all}` : ""}
						</Text>
					</View>
					<View
						className="flex-row rounded-xl p-1"
						style={{ backgroundColor: q.surface2 }}
					>
						{(
							[
								["todo", `To do · ${todo.length}`],
								["done", `Completed · ${finished.length}`],
							] as const
						).map(([id, label]) => (
							<Pressable
								key={id}
								accessibilityRole="tab"
								accessibilityState={{ selected: tab === id }}
								onPress={() => setTab(id)}
								className="flex-1 items-center rounded-lg py-2"
								style={tab === id ? { backgroundColor: accent } : undefined}
							>
								<Text
									className="font-medium text-[13px]"
									style={{ color: tab === id ? onAccent : q.text2 }}
								>
									{label}
								</Text>
							</Pressable>
						))}
					</View>
					{!t.ws ? (
						<SkeletonRows rows={4} />
					) : (tab === "todo" ? todo : finished).length ? (
						<View className="gap-2">
							{(tab === "todo" ? todo : finished).map(row)}
						</View>
					) : (
						<Text
							className="py-4 text-center font-normal text-sm"
							style={{ color: q.text3 }}
						>
							{tab === "todo"
								? "No open tasks assigned to you"
								: "Nothing finished yet today"}
						</Text>
					)}
				</View>
			</View>
		</Page>
	);
}

/** Session lengths, each a small stepper. */
function LengthsPanel({
	lengths,
	onChange,
}: {
	lengths: Lengths;
	onChange: (next: Lengths) => void;
}) {
	const q = useQ();
	return (
		<View className="gap-2">
			{(
				[
					["focus", "Focus", 5, 120, 5, "min"],
					["short", "Short break", 1, 30, 1, "min"],
					["long", "Long break", 5, 60, 5, "min"],
					["every", "Long break after", 2, 8, 1, "sessions"],
				] as const
			).map(([key, label, min, max, step, unit]) => (
				<View
					key={key}
					className="flex-row items-center rounded-xl py-1.5 pr-1.5 pl-4"
					style={{ backgroundColor: q.surface2 }}
				>
					<Text className="flex-1 font-normal text-[15px] text-foreground">
						{label}
					</Text>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={`Less ${label.toLowerCase()}`}
						disabled={lengths[key] <= min}
						onPress={() =>
							onChange({
								...lengths,
								[key]: Math.max(min, lengths[key] - step),
							})
						}
						className="size-9 items-center justify-center"
						style={{ opacity: lengths[key] <= min ? 0.4 : 1 }}
					>
						<Icon name="solar:minus-linear" size={16} color={q.text2} />
					</Pressable>
					<Text
						className="w-20 text-center font-semibold text-[15px] text-foreground"
						style={{ fontVariant: ["tabular-nums"] }}
					>
						{lengths[key]}
						<Text
							className="font-normal text-[12px]"
							style={{ color: q.text3 }}
						>
							{" "}
							{unit}
						</Text>
					</Text>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={`More ${label.toLowerCase()}`}
						disabled={lengths[key] >= max}
						onPress={() =>
							onChange({
								...lengths,
								[key]: Math.min(max, lengths[key] + step),
							})
						}
						className="size-9 items-center justify-center"
						style={{ opacity: lengths[key] >= max ? 0.4 : 1 }}
					>
						<Icon name="solar:add-linear" size={16} color={q.text2} />
					</Pressable>
				</View>
			))}
		</View>
	);
}
