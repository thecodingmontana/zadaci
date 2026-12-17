import { useThemeColor } from "heroui-native";
import { type ComponentRef, type ReactNode, useRef, useState } from "react";
import {
	Image,
	Modal,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	useWindowDimensions,
	View,
} from "react-native";
import Svg, { Circle, Path, Rect, SvgUri } from "react-native-svg";
import { useUniwind } from "uniwind";
import { avatarColor } from "@zadaci/shared/lib/preferences";
import { priority } from "@zadaci/shared/lib/tasks";
import { Icon, type IconName } from "@/icons";
import { useNow } from "@/lib/now";
import { frameColors } from "@zadaci/shared/lib/xp";
import { FrameRing, ringWidth } from "./frame";

// a text box draws its own border; the browser's focus ring (web preview only) would double it
export const noOutline =
	Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : {};

/** A one-line field in a short box: Android's own padding would push its text off the middle. */
export const oneLine = {
	...noOutline,
	paddingVertical: 0,
	includeFontPadding: false,
	textAlignVertical: "center",
} as const;

// The website's task pieces (q/status-icon.tsx, tasks/bits.tsx, q/av.tsx, tasks/pick.tsx) drawn
// the same way in the app, with the website's colours (ui.css --q-*).

const Q = {
	light: {
		text2: "#57544e",
		text3: "#6b6760",
		borderStrong: "#dad7d0",
		surface2: "#f6f5f2",
		divider: "#f0eeea",
		backlog: "#a29e96",
		todo: "#7c7870",
		progress: "#c88a14",
		review: "#7652c2",
		done: "#2e8456",
		red: "#b23c30",
		violet: "#7652c2",
		blue: "#3570c4",
		teal: "#1e8580",
		amber: "#8f5e0e",
		rose: "#bc4270",
		green: "#25754b",
		orange: "#c0612b",
		gray: "#8a867f",
	},
	dark: {
		text2: "#b5b2ab",
		text3: "#9a968f",
		borderStrong: "#3a3936",
		surface2: "#252524",
		divider: "#252523",
		backlog: "#6f6c66",
		todo: "#a6a39c",
		progress: "#d8a443",
		review: "#a98deb",
		done: "#5cba86",
		red: "#e57d70",
		violet: "#a98deb",
		blue: "#72a5ea",
		teal: "#58c0b6",
		amber: "#d8a443",
		rose: "#e68aab",
		green: "#5cba86",
		orange: "#e08a57",
		gray: "#6f6c66",
	},
};
export function useQ() {
	const { theme } = useUniwind();
	return Q[theme === "dark" ? "dark" : "light"];
}

/** A label's colour (its `c`): the website names them as var(--q-…). */
export const labelColor = (q: ReturnType<typeof useQ>, c = "") =>
	q[c.slice("var(--q-".length, -1) as keyof typeof q] ?? q.gray;

const KIND: Record<
	string,
	"backlog" | "todo" | "progress" | "review" | "done"
> = {
	idea: "backlog",
	abandoned: "backlog",
	todo: "todo",
	in_progress: "progress",
	in_review: "review",
	completed: "done",
};

/** A task status's colour, as StatusIcon draws it. */
export const statusColor = (q: ReturnType<typeof useQ>, status: string) =>
	q[KIND[status] ?? "todo"];

/** Dashed ring, ring, half, three-quarter, filled check. */
export function StatusIcon({
	status,
	size = 14,
}: {
	status: string;
	size?: number;
}) {
	const q = useQ();
	const surface = useThemeColor("surface");
	const kind = KIND[status] ?? "todo";
	const c = q[kind];
	return (
		<Svg width={size} height={size} viewBox="0 0 14 14">
			{kind === "done" ? (
				<>
					<Circle cx="7" cy="7" r="6.2" fill={c} />
					<Path
						d="M4.4 7.2 6.2 9 9.7 5.3"
						fill="none"
						stroke={surface}
						strokeWidth="1.6"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</>
			) : (
				<>
					<Circle
						cx="7"
						cy="7"
						r="5.4"
						fill="none"
						stroke={c}
						strokeWidth="1.5"
						strokeDasharray={kind === "backlog" ? "1.9 2.1" : undefined}
					/>
					{kind === "progress" && (
						<Path d="M7 3.4A3.6 3.6 0 0 1 7 10.6Z" fill={c} />
					)}
					{kind === "review" && (
						<Path d="M7 3.4A3.6 3.6 0 1 1 3.4 7L7 7Z" fill={c} />
					)}
				</>
			)}
		</Svg>
	);
}

/** Urgent's red "!", bars for high, medium and low, dashes for none. */
export function PrIcon({ p, size = 14 }: { p: string; size?: number }) {
	const q = useQ();
	if (p === "urgent")
		return (
			<Svg width={size} height={size} viewBox="0 0 14 14">
				<Rect x="1" y="1" width="12" height="12" rx="3" fill={q.red} />
				<Path
					d="M7 3.8v4"
					stroke="#fff"
					strokeWidth="1.7"
					strokeLinecap="round"
				/>
				<Circle cx="7" cy="10.1" r=".95" fill="#fff" />
			</Svg>
		);
	if (!p || p === "none")
		return (
			<Svg width={size} height={size} viewBox="0 0 14 14">
				<Path
					d="M2.5 7h2M6 7h2M9.5 7h2"
					stroke={q.text3}
					strokeWidth="1.5"
					strokeLinecap="round"
				/>
			</Svg>
		);
	const w = priority(p).w;
	const bar = (x: number, h: number, on: boolean) => (
		<Rect
			x={x}
			y={12 - h}
			width="2.6"
			height={h}
			rx="1"
			fill={on ? q.text2 : q.borderStrong}
		/>
	);
	return (
		<Svg width={size} height={size} viewBox="0 0 14 14">
			{bar(1.8, 4.5, w >= 1)}
			{bar(5.7, 7.5, w >= 2)}
			{bar(9.6, 10.5, w >= 3)}
		</Svg>
	);
}

/** A person: picture, or initials in their colour on a soft tint of it (the website's .av). */
export function Av({
	name,
	image,
	size = 20,
	empty,
	frame,
}: {
	name: string;
	image?: string | null;
	size?: number;
	/** the "Unassigned" circle */
	empty?: boolean;
	/** a coin-shop frame (lib/xp SHOP_LOOKS) */
	frame?: string | null;
}) {
	const q = useQ();
	const ring = frameColors(frame);
	if (ring)
		return (
			<FrameRing colors={ring} size={size}>
				<Av name={name} image={image} size={size - 2 * (ringWidth(size) + 1)} />
			</FrameRing>
		);
	if (empty)
		return (
			<View
				style={{
					width: size,
					height: size,
					borderRadius: size / 2,
					backgroundColor: q.surface2,
				}}
			/>
		);
	if (image)
		return /\/svg(\?|$)/.test(image) ? (
			// generated avatars are SVG, which Image can't draw
			<View
				style={{
					width: size,
					height: size,
					borderRadius: size / 2,
					overflow: "hidden",
				}}
			>
				<SvgUri uri={image} width={size} height={size} />
			</View>
		) : (
			<Image
				source={{ uri: image }}
				style={{ width: size, height: size, borderRadius: size / 2 }}
			/>
		);
	const c = avatarColor(name);
	const initials = name
		.split(/\s+/)
		.filter(Boolean)
		.map((w) => w[0])
		.join("")
		.slice(0, 2)
		.toUpperCase();
	return (
		<View
			className="items-center justify-center"
			style={{
				width: size,
				height: size,
				borderRadius: size / 2,
				backgroundColor: `${c}2b`,
			}}
		>
			<Text
				style={{
					color: c,
					fontSize: size * 0.4,
					fontFamily: "Bricolage-SemiBold",
				}}
			>
				{initials}
			</Text>
		</View>
	);
}

/** Text inside a Pill. */
export function PillText({
	children,
	empty,
}: {
	children: ReactNode;
	empty?: boolean;
}) {
	return (
		<Text
			numberOfLines={1}
			className={`font-normal text-sm ${empty ? "text-muted" : "text-foreground"}`}
		>
			{children}
		</Text>
	);
}

export type PickItem = {
	id: string;
	name: string;
	icon?: ReactNode;
	on?: boolean;
	kbd?: string;
	/** a line above it, as the website's MenuSeparator */
	separator?: boolean;
	disabled?: boolean;
};

/**
 * A pill that opens the website's popover under it: a card of options (an optional filter box on
 * top), a tick on the chosen ones. `multi` keeps it open for ticking several.
 */
export function PickPill({
	label,
	pill,
	className = "h-8 flex-row items-center gap-1.5 rounded-lg border border-border px-2",
	heading,
	items,
	onPick,
	search,
	multi,
	width = 240,
	content,
	onCreate,
	onSearch,
}: {
	label: string;
	pill: ReactNode;
	/** the trigger's look; a bordered pill unless given */
	className?: string;
	/** a small caps label over the list, as the website's MenuLabel */
	heading?: string;
	items?: PickItem[];
	onPick?: (id: string) => void;
	search?: string;
	multi?: boolean;
	width?: number;
	/** something other than a list (the calendar); gets a way to close */
	content?: (close: () => void) => ReactNode;
	/** a "New …" row under the list, making one from what was typed (the website's New label) */
	onCreate?: { label: string; make: (name: string) => void };
	/** the typed filter, for a list the server searches (Invloo's contacts) */
	onSearch?: (q: string) => void;
}) {
	const anchor = useRef<ComponentRef<typeof Pressable>>(null);
	const [at, setAt] = useState<{ x: number; y: number; h: number } | null>(
		null,
	);
	const [q, setQ] = useState("");
	// the card's own height, once drawn, decides whether it fits under the pill
	const [cardH, setCardH] = useState(0);
	const { width: screenW, height: screenH } = useWindowDimensions();
	const accent = useThemeColor("accent");
	const qc = useQ();
	const close = () => {
		setAt(null);
		setQ("");
		onSearch?.("");
		setCardH(0);
	};
	// a server-searched list comes back already matching
	const list = onSearch
		? (items ?? [])
		: (items ?? []).filter(
				(it) => !q || it.name.toLowerCase().includes(q.toLowerCase()),
			);
	const typed = q.trim();
	const canCreate =
		!!onCreate &&
		!(items ?? []).some((it) => it.name.toLowerCase() === typed.toLowerCase());
	const create = () => {
		onCreate?.make(typed);
		setQ("");
		if (!multi) close();
	};
	const w = Math.min(width, screenW - 16);
	const left = at ? Math.max(8, Math.min(at.x, screenW - w - 8)) : 0;
	// under the pill, or above it when the screen ends first (the website's collision flip)
	const below = at ? at.y + at.h + 4 : 0;
	const fitsBelow = below + cardH <= screenH - 8;
	return (
		<>
			<Pressable
				ref={anchor}
				accessibilityRole="button"
				accessibilityLabel={label}
				onPress={() =>
					anchor.current?.measureInWindow((x, y, _w, h) => setAt({ x, y, h }))
				}
				className={className}
				style={at ? { backgroundColor: qc.surface2 } : undefined}
			>
				{pill}
			</Pressable>
			<Modal
				transparent
				visible={!!at}
				onRequestClose={close}
				animationType="fade"
			>
				<Pressable
					className="flex-1"
					onPress={close}
					accessibilityLabel="Close"
				/>
				{at && (
					<View
						className="absolute overflow-hidden rounded-xl bg-surface p-1"
						onLayout={(e) => setCardH(e.nativeEvent.layout.height)}
						style={{
							opacity: cardH ? 1 : 0,
							left,
							width: w,
							maxHeight: Math.min(420, screenH * 0.7),
							...(fitsBelow
								? { top: below }
								: { top: Math.max(8, at.y - cardH - 4) }),
							elevation: 12,
							shadowColor: "#000",
							shadowOpacity: 0.16,
							shadowRadius: 16,
							shadowOffset: { width: 0, height: 8 },
						}}
					>
						{content ? (
							// taller than the card (many labels): it scrolls inside it, never spills past it
							<ScrollView
								style={{ flexGrow: 0, flexShrink: 1 }}
								keyboardShouldPersistTaps="handled"
							>
								{content(close)}
							</ScrollView>
						) : (
							<>
								{search && (
									<View
										className="-m-1 mb-1 border-b p-2"
										style={{ borderColor: qc.divider }}
									>
										<TextInput
											placeholder={search}
											placeholderTextColor={qc.text3}
											value={q}
											onChangeText={(t) => {
												setQ(t);
												onSearch?.(t.trim());
											}}
											autoFocus
											style={noOutline}
											className="px-1 font-normal text-base text-foreground"
											onSubmitEditing={() => {
												const first = list[0];
												if (first) {
													onPick?.(first.id);
													if (!multi) close();
												} else if (canCreate && typed) create();
											}}
										/>
									</View>
								)}
								{heading && (
									<Text className="px-2 pt-1.5 pb-1 font-semibold text-xs uppercase tracking-[0.8px] text-muted">
										{heading}
									</Text>
								)}
								<ScrollView keyboardShouldPersistTaps="handled">
									{list.length ? (
										list.map((it) => (
											<View key={it.id}>
												{it.separator && (
													<View
														className="-mx-1 my-1 h-px"
														style={{ backgroundColor: qc.divider }}
													/>
												)}
												<Pressable
													accessibilityRole={multi ? "checkbox" : "radio"}
													accessibilityState={{
														checked: !!it.on,
														disabled: it.disabled,
													}}
													disabled={it.disabled}
													style={it.disabled ? { opacity: 0.4 } : undefined}
													onPress={() => {
														onPick?.(it.id);
														if (!multi) close();
													}}
													className="min-h-9 flex-row items-center gap-2.5 rounded-lg px-2 py-1.5"
												>
													{it.icon}
													<Text
														numberOfLines={1}
														className="min-w-0 flex-1 font-normal text-base text-foreground"
													>
														{it.name}
													</Text>
													{it.kbd && (
														<View
															className="min-w-5 items-center rounded border px-1"
															style={{ borderColor: qc.borderStrong }}
														>
															<Text className="font-normal text-xs text-muted">
																{it.kbd}
															</Text>
														</View>
													)}
													{it.on && (
														<Icon name="tick" size={15} color={accent} />
													)}
												</Pressable>
											</View>
										))
									) : onCreate ? null : (
										<Text className="px-2 py-2 font-normal text-sm text-muted">
											No matches
										</Text>
									)}
									{canCreate && (
										<Pressable
											accessibilityRole="button"
											disabled={!typed}
											onPress={create}
											style={typed ? undefined : { opacity: 0.5 }}
											className="min-h-9 flex-row items-center gap-2.5 rounded-lg px-2 py-1.5"
										>
											<Icon name="plus" size={14} color={qc.text2} />
											<Text
												numberOfLines={1}
												className="min-w-0 flex-1 font-normal text-base text-foreground"
											>
												{typed
													? `${onCreate.label} "${typed}"`
													: onCreate.label}
											</Text>
										</Pressable>
									)}
								</ScrollView>
							</>
						)}
					</View>
				)}
			</Modal>
		</>
	);
}

/** A pill's icon from the app's set, in the website's muted pill colour. */
export function PillIcon({ name }: { name: IconName }) {
	const q = useQ();
	return <Icon name={name} size={13} color={q.text2} />;
}

const iso = (d: Date) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => {
	const x = new Date(d);
	x.setDate(x.getDate() + n);
	return x;
};
/** Monday of the week `d` is in. */
const weekStart = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

/** The website's date popover: quick picks (and Clear), then the month, weeks from Monday. */
export function DateContent({
	value,
	onPick,
	close,
}: {
	value: string | null;
	onPick: (day: string | null) => void;
	close: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const muted = useThemeColor("muted");
	const foreground = useThemeColor("foreground");
	const today = useNow();
	const [month, setMonth] = useState(() => {
		const d = value ? new Date(`${value}T00:00:00`) : new Date();
		return new Date(d.getFullYear(), d.getMonth(), 1);
	});
	const pick = (day: string | null) => {
		close();
		onPick(day);
	};
	const quick: [string, Date][] = [
		["Today", today],
		["Tomorrow", addDays(today, 1)],
		["Next week", addDays(weekStart(today), 7)],
		["In 2 weeks", addDays(today, 14)],
	];
	const first = weekStart(month);
	const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
	const badge = (name: string, onPress: () => void, color?: string) => (
		<Pressable
			key={name}
			accessibilityRole="button"
			onPress={onPress}
			className="h-6 justify-center rounded-md px-2"
			style={{ backgroundColor: q.surface2 }}
		>
			<Text className="font-medium text-xs" style={{ color: color ?? q.text2 }}>
				{name}
			</Text>
		</Pressable>
	);
	return (
		<View>
			<View className="flex-row flex-wrap gap-1 p-1">
				{quick.map(([name, d]) => badge(name, () => pick(iso(d))))}
				{value && badge("Clear", () => pick(null), q.red)}
			</View>
			<View
				className="-mx-1 my-1 h-px"
				style={{ backgroundColor: q.divider }}
			/>
			<View className="px-1.5 pt-1.5 pb-0.5">
				<View className="mb-1.5 flex-row items-center">
					<Text className="flex-1 pl-1 font-semibold text-sm text-foreground">
						{month.toLocaleDateString("en-US", {
							month: "long",
							year: "numeric",
						})}
					</Text>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Previous month"
						onPress={() =>
							setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
						}
						className="size-7 items-center justify-center"
					>
						<Icon name="chevronLeft" size={14} color={muted} />
					</Pressable>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Next month"
						onPress={() =>
							setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
						}
						className="size-7 items-center justify-center"
					>
						<Icon name="solar:alt-arrow-right-linear" size={14} color={muted} />
					</Pressable>
				</View>
				<View className="flex-row flex-wrap">
					{cells.slice(0, 7).map((d) => (
						<Text
							key={`h${iso(d)}`}
							className="py-0.5 text-center font-normal text-xs text-muted"
							style={{ width: `${100 / 7}%` }}
						>
							{d.toLocaleDateString("en-US", { weekday: "short" }).slice(0, 2)}
						</Text>
					))}
					{cells.map((d) => {
						const day = iso(d);
						const on = day === value;
						const isToday = day === iso(today);
						const out = d.getMonth() !== month.getMonth();
						return (
							<Pressable
								key={day}
								accessibilityRole="button"
								accessibilityLabel={d.toLocaleDateString("en-US", {
									weekday: "long",
									month: "long",
									day: "numeric",
								})}
								accessibilityState={{ selected: on }}
								onPress={() => pick(day)}
								className="h-8 items-center justify-center rounded-md"
								style={{
									width: `${100 / 7}%`,
									backgroundColor: on ? accent : undefined,
									borderWidth: isToday && !on ? 1 : 0,
									borderColor: `${accent}66`,
								}}
							>
								<Text
									className="font-normal text-sm"
									style={{
										color: on
											? "#fff"
											: isToday
												? accent
												: out
													? q.text3
													: foreground,
									}}
								>
									{d.getDate()}
								</Text>
							</Pressable>
						);
					})}
				</View>
			</View>
		</View>
	);
}
