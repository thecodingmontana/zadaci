import {
	Column,
	Row,
	Spacer,
	Text,
	TextButton,
} from "@expo/ui/jetpack-compose";
import {
	background,
	cornerRadius,
	fillMaxSize,
	fillMaxWidth,
	paddingAll,
} from "@expo/ui/jetpack-compose/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

// The Android home-screen widget "Today": the running timer, then today's and overdue tasks
// assigned to you. Tapping one opens it in the app (an "open:" target, patches/expo-widgets).
// The app sends what it shows with updateSnapshot (widgets/use-today-widget.android.ts).

export type TodayProps = {
	timer: { title: string; line: string } | null;
	tasks: { id: string; name: string; note: string; late: boolean }[];
	more: number;
	signedIn: boolean;
	/** the app's accent: light, then dark */
	accent: readonly [string, string];
};

const Today = (props: TodayProps, environment: WidgetEnvironment) => {
	"widget";
	// everything the widget uses lives in here: the widget runtime only gets this function
	const dark = environment.colorScheme === "dark";
	const bg = dark ? "#1c1b19" : "#ffffff";
	const fg = dark ? "#f4f2ee" : "#1a1917";
	const muted = dark ? "#9a968f" : "#6b6760";
	const accent = props.accent?.[dark ? 1 : 0] ?? "#ea5a32";
	const red = dark ? "#f0776a" : "#c8402f";
	// the "open:" target is read by the Android widget (not in @expo/ui's types yet)
	const open = (url: string) => ({ target: `open:${url}` }) as object;
	return (
		<Column
			modifiers={[
				fillMaxSize(),
				background(bg),
				cornerRadius(20),
				paddingAll(14),
			]}
		>
			<Row modifiers={[fillMaxWidth()]}>
				<Text color={fg} style={{ fontSize: 15, fontWeight: "700" }}>
					Today
				</Text>
				<Spacer modifiers={[fillMaxWidth()]} />
			</Row>
			{props.timer && (
				<TextButton {...open("zadaci://focus")}>
					<Text
						color={accent}
						style={{ fontSize: 13, fontWeight: "600" }}
						maxLines={1}
					>
						{`${props.timer.title} · ${props.timer.line}`}
					</Text>
				</TextButton>
			)}
			{!props.signedIn ? (
				<TextButton {...open("zadaci://")}>
					<Text color={muted} style={{ fontSize: 13 }}>
						Open Zadaci to sign in
					</Text>
				</TextButton>
			) : props.tasks.length === 0 ? (
				<Text color={muted} style={{ fontSize: 13 }}>
					Nothing due today
				</Text>
			) : (
				props.tasks.map((t) => (
					<TextButton key={t.id} {...open(`zadaci://task/${t.id}`)}>
						<Column>
							<Text color={fg} style={{ fontSize: 14 }} maxLines={1}>
								{t.name}
							</Text>
							<Text
								color={t.late ? red : muted}
								style={{ fontSize: 12 }}
								maxLines={1}
							>
								{t.note}
							</Text>
						</Column>
					</TextButton>
				))
			)}
			{props.more > 0 && (
				<TextButton {...open("zadaci://my-tasks")}>
					<Text
						color={muted}
						style={{ fontSize: 12 }}
					>{`+${props.more} more`}</Text>
				</TextButton>
			)}
		</Column>
	);
};

export default createWidget<TodayProps>("Today", Today, {
	timer: null,
	tasks: [],
	more: 0,
	accent: ["#ea5a32", "#f9845f"],
	signedIn: false,
});
