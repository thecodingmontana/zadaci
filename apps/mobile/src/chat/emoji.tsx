import { useThemeColor } from "heroui-native";
import { useMemo, useRef, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { Icon } from "@/icons";
import { Sheet } from "@/workspace/sheet";
import { noOutline, useQ } from "@/workspace/task-bits";

// The website's emoji picker (components/q/emoji-picker-impl.tsx, Frimousse): search, categories
// and skin tones. The emoji list ships with the app (emojibase-data, the list Frimousse fetches),
// so it opens offline too.

type Raw = {
	unicode: string;
	label: string;
	group?: number;
	order?: number;
	tags?: string[];
	skins?: { hexcode: string; unicode: string }[];
};
type Emoji = { e: string; label: string; find: string; skins?: Raw["skins"] };
type Group = { label: string; icon: string; items: Emoji[] };

const COLS = 8;
const HEAD = 34;
const ROW = 44;
const TONES = ["✋", "✋🏻", "✋🏼", "✋🏽", "✋🏾", "✋🏿"];
const TONE_HEX = ["", "1F3FB", "1F3FC", "1F3FD", "1F3FE", "1F3FF"];
// remembered while the app is open, as the website's picker does per page
let savedTone = 0;

let groups: Group[] | undefined;
/** Built the first time a picker opens. Group 2 is the skin-tone swatches, not emoji. */
function allGroups() {
	if (groups) return groups;
	const data: Raw[] = require("emojibase-data/en/compact.json");
	const names: { order: number; message: string }[] =
		require("emojibase-data/en/messages.json").groups;
	groups = names
		.filter((g) => g.order !== 2)
		.map((g) => {
			const items = data
				.filter((d) => d.group === g.order)
				.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
				.map((d) => ({
					e: d.unicode,
					label: d.label,
					find: [d.label, ...(d.tags ?? [])].join(" ").toLowerCase(),
					skins: d.skins,
				}));
			const label = g.message.charAt(0).toUpperCase() + g.message.slice(1);
			return { label, icon: items[0]?.e ?? "", items };
		});
	return groups;
}

/** The emoji in a skin tone; one made of several people only when they all share it. */
function inTone(x: Emoji, tone: number) {
	if (!tone || !x.skins) return x.e;
	const hex = TONE_HEX[tone];
	const one = x.skins.find((s) =>
		s.hexcode
			.split("-")
			.filter((h) => h.startsWith("1F3F"))
			.every((h) => h === hex),
	);
	return one?.unicode ?? x.e;
}

type Line =
	| { kind: "head"; key: string; label: string }
	| { kind: "row"; key: string; items: Emoji[] };

function lines(gs: Group[]) {
	const out: Line[] = [];
	const starts: number[] = [];
	for (const g of gs) {
		if (!g.items.length) continue;
		starts.push(out.length);
		if (g.label)
			out.push({ kind: "head", key: `h-${g.label}`, label: g.label });
		for (let i = 0; i < g.items.length; i += COLS)
			out.push({
				kind: "row",
				key: `${g.label}-${i}`,
				items: g.items.slice(i, i + COLS),
			});
	}
	return { out, starts };
}

/** A sheet to pick one emoji. */
export function EmojiPicker({
	onPick,
	onClose,
	onRemove,
}: {
	onPick: (emoji: string) => void;
	onClose: () => void;
	/** a page's icon: also offers Remove icon */
	onRemove?: () => void;
}) {
	const q = useQ();
	const pressedBg = useThemeColor("surface-secondary");
	const [search, setSearch] = useState("");
	const [tone, setTone] = useState(savedTone);
	const list = useRef<FlatList<Line>>(null);
	const all = allGroups();
	const term = search.trim().toLowerCase();
	const { out, starts } = useMemo(
		() =>
			lines(
				term
					? [
							{
								label: "",
								icon: "",
								items: all.flatMap((g) =>
									g.items.filter((x) => x.find.includes(term)),
								),
							},
						]
					: all,
			),
		[all, term],
	);
	// offsets for jumping to a category without measuring
	const offsets = useMemo(() => {
		const at: number[] = [];
		let y = 0;
		for (const l of out) {
			at.push(y);
			y += l.kind === "head" ? HEAD : ROW;
		}
		return at;
	}, [out]);

	return (
		<Sheet
			title="Emoji"
			onClose={onClose}
			footer={
				<View className="flex-row items-center justify-between">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Change skin tone"
						onPress={() => {
							savedTone = (tone + 1) % TONES.length;
							setTone(savedTone);
						}}
						className="h-9 flex-row items-center gap-2 self-start"
					>
						<Text className="text-xl text-foreground">{TONES[tone]}</Text>
						<Text className="font-normal text-sm" style={{ color: q.text2 }}>
							Skin tone
						</Text>
					</Pressable>
					{onRemove && (
						<Pressable
							accessibilityRole="button"
							onPress={onRemove}
							className="h-9 justify-center"
						>
							<Text className="font-medium text-sm" style={{ color: q.text2 }}>
								Remove icon
							</Text>
						</Pressable>
					)}
				</View>
			}
		>
			<View className="px-4 pb-2">
				<View className="h-10 flex-row items-center gap-2 rounded-xl border border-border bg-field px-3">
					<Icon name="solar:magnifer-linear" size={16} color={q.text3} />
					<TextInput
						accessibilityLabel="Search emoji"
						placeholder="Search emoji"
						placeholderTextColor={q.text3}
						value={search}
						onChangeText={setSearch}
						autoCorrect={false}
						style={noOutline}
						className="flex-1 font-normal text-[15px] text-foreground"
					/>
				</View>
			</View>
			{!term && (
				<View className="flex-row justify-between px-3 pb-1">
					{all.map((g, i) => (
						<Pressable
							key={g.label}
							accessibilityRole="button"
							accessibilityLabel={g.label}
							onPress={() =>
								list.current?.scrollToOffset({
									offset: offsets[starts[i]] ?? 0,
									animated: false,
								})
							}
							className="size-9 items-center justify-center rounded-lg"
						>
							<Text className="text-lg text-foreground">{g.icon}</Text>
						</Pressable>
					))}
				</View>
			)}
			<FlatList
				ref={list}
				style={{ height: 340 }}
				data={out}
				keyExtractor={(l) => l.key}
				keyboardShouldPersistTaps="handled"
				initialNumToRender={14}
				getItemLayout={(_, i) => ({
					length: out[i]?.kind === "head" ? HEAD : ROW,
					offset: offsets[i] ?? 0,
					index: i,
				})}
				ListEmptyComponent={
					<Text
						className="px-4 py-6 text-center font-normal text-sm"
						style={{ color: q.text2 }}
					>
						No emoji found
					</Text>
				}
				renderItem={({ item: l }) =>
					l.kind === "head" ? (
						<Text
							className="px-4 pt-3 font-medium text-xs"
							style={{ height: HEAD, color: q.text2 }}
						>
							{l.label}
						</Text>
					) : (
						<View className="flex-row px-2" style={{ height: ROW }}>
							{l.items.map((x) => (
								<Pressable
									key={x.e}
									accessibilityRole="button"
									accessibilityLabel={x.label}
									onPress={() => onPick(inTone(x, tone))}
									className="flex-1 items-center justify-center rounded-lg"
									style={({ pressed }) =>
										pressed ? { backgroundColor: pressedBg } : undefined
									}
								>
									{/* a fixed size: with a large phone font the glyph outgrew its cell and was cut */}
									<Text
										allowFontScaling={false}
										className="text-foreground"
										style={{ fontSize: 24, lineHeight: 32 }}
									>
										{inTone(x, tone)}
									</Text>
								</Pressable>
							))}
							{Array.from({ length: COLS - l.items.length }, (_, i) => (
								<View key={`pad-${i}`} className="flex-1" />
							))}
						</View>
					)
				}
			/>
		</Sheet>
	);
}
