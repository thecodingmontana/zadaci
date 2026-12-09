import { useThemeColor } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { PCOLORS } from "@zadaci/shared/lib/onboarding";
import { PROJECT_ICONS } from "@zadaci/shared/lib/projects";
import { fmtDay } from "@zadaci/shared/lib/time";
import { Icon, iconOf } from "@/icons";
import { Swatches } from "@/settings/ui";
import { projectColor } from "@/workspace/parts";
import {
	DateContent,
	noOutline,
	PickPill,
	PillIcon,
	PillText,
	useQ,
} from "@/workspace/task-bits";

type Fields = {
	title: string;
	description: string;
	icon: string;
	color: string;
	dueDate: string;
};

export const fieldClass =
	"rounded-lg border border-border bg-field px-3 text-foreground";
export const fieldLabel = (text: string) => (
	<Text className="font-medium text-sm text-foreground">{text}</Text>
);

/**
 * A project's fields, shared by New project and Project settings (the website's one project
 * modal): name, description, icon, colour, team, lead and target date. Team and lead come as
 * pickers, since each screen offers them differently.
 */
export function ProjectFields({
	form,
	set,
	err,
	setErr,
	icons = PROJECT_ICONS,
	autoFocus,
	team,
	lead,
}: {
	form: Fields;
	set: <K extends keyof Fields>(k: K, v: Fields[K]) => void;
	err: string;
	setErr: (e: string) => void;
	icons?: readonly (readonly [string, string])[];
	autoFocus?: boolean;
	team: ReactNode;
	lead: ReactNode;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const danger = useThemeColor("danger");
	const [focus, setFocus] = useState(false);
	const field = fieldClass;
	const label = fieldLabel;
	return (
		<>
			<View className="flex-row items-start gap-2.5">
				<View
					className="mt-[26px] size-10 items-center justify-center rounded-xl"
					style={{ backgroundColor: `${projectColor(form.color)}22` }}
				>
					<Icon
						name={iconOf(form.icon)}
						size={18}
						color={projectColor(form.color)}
					/>
				</View>
				<View className="min-w-0 flex-1 gap-1.5">
					{label("Project name")}
					<TextInput
						accessibilityLabel="Project name"
						placeholder="e.g. Website Redesign"
						placeholderTextColor={q.text3}
						value={form.title}
						onChangeText={(v) => {
							set("title", v);
							if (err && v.trim()) setErr("");
						}}
						maxLength={255}
						autoFocus={autoFocus}
						onFocus={() => setFocus(true)}
						onBlur={() => setFocus(false)}
						className={`${field} h-11 font-normal text-[14px]`}
						style={{
							...noOutline,
							...((err || focus) && {
								borderColor: err ? danger : accent,
							}),
						}}
					/>
					{!!err && (
						<View
							className="flex-row items-center gap-1"
							accessibilityLiveRegion="polite"
						>
							<Icon
								name="solar:danger-circle-linear"
								size={12}
								color={danger}
							/>
							<Text className="font-normal text-xs text-danger">{err}</Text>
						</View>
					)}
				</View>
			</View>

			<View className="gap-1.5">
				{label("Description")}
				<TextInput
					accessibilityLabel="Description"
					placeholder="What is this project about?"
					placeholderTextColor={q.text3}
					value={form.description}
					onChangeText={(v) => set("description", v)}
					maxLength={5000}
					multiline
					textAlignVertical="top"
					style={noOutline}
					className={`${field} min-h-[64px] py-2.5 font-normal text-sm`}
				/>
			</View>

			<View className="gap-1.5">
				{label("Icon")}
				<View className="flex-row flex-wrap gap-1.5">
					{icons.map(([icon, name]) => {
						const on = form.icon === icon;
						return (
							<Pressable
								key={icon}
								accessibilityRole="radio"
								accessibilityState={{ selected: on }}
								accessibilityLabel={name}
								onPress={() => set("icon", icon)}
								className="size-9 items-center justify-center rounded-lg border"
								style={{
									borderColor: on ? accent : q.borderStrong,
									backgroundColor: on ? `${accent}1a` : undefined,
								}}
							>
								<Icon
									name={iconOf(icon)}
									size={15}
									color={on ? accent : q.text2}
								/>
							</Pressable>
						);
					})}
				</View>
			</View>

			<View className="gap-1.5">
				{label("Color")}
				<Swatches
					label="Project color"
					colors={Object.entries(PCOLORS)}
					value={form.color}
					onPick={(c) => set("color", c)}
					size={22}
					checkmark
				/>
			</View>

			<View className="gap-1.5">
				{label("Team")}
				{team}
			</View>

			<View className="gap-1.5">
				{label("Lead")}
				{lead}
			</View>

			<View className="gap-1.5">
				{label("Target date")}
				<PickPill
					label="Target date"
					width={276}
					className="h-11 flex-row items-center gap-2 rounded-lg border border-border bg-field px-3"
					pill={
						<>
							<PillIcon name="solar:calendar-linear" />
							<PillText empty={!form.dueDate}>
								{form.dueDate ? fmtDay(form.dueDate, true) : "No date"}
							</PillText>
						</>
					}
					content={(close) => (
						<DateContent
							value={form.dueDate}
							onPick={(d) => set("dueDate", d ?? "")}
							close={close}
						/>
					)}
				/>
			</View>
		</>
	);
}
