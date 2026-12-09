import { router } from "expo-router";
import { Button } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
	type ChatChannel,
	OPEN_CHAT_DM,
} from "@zadaci/shared/graphql/chat-operations";
import type { SettingsMember } from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { titleOf } from "@zadaci/shared/lib/chat";
import { ChannelRow } from "@/chat/parts";
import { chatData } from "@/chat/data";
import { NewChannelSheet } from "@/chat/new-channel";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { useOwner, useReload, useRows } from "@/lib/use-data";
import { useWorkspace } from "@/lib/workspaces";
import { Empty, SkeletonRows } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { Sheet } from "@/workspace/sheet";
import { Av, useQ } from "@/workspace/task-bits";
import { useTasksData } from "@/workspace/data";

// The website's chat sidebar (components/chat/chat-nav.tsx) as the page: Pinned, Favourites,
// Channels, Teams and Direct messages (everyone in the workspace, you first).

const openChannel = (id: string) =>
	router.push({ pathname: "/chat/[id]", params: { id } });

export default function Chat() {
	const slug = useWorkspace();
	const owner = useOwner();
	const q = useQ();
	const c = owner && slug ? chatData(owner, slug) : null;
	const { rows: channels, failed } = useRows(c?.channels);
	const r = useReload(c);
	const people = useTasksData(slug).data?.workspace?.members;
	const me = people?.find((p) => p.isMe);
	const [menu, setMenu] = useState<ChatChannel | null>(null);
	const [opening, setOpening] = useState<string | null>(null);
	const [starting, setStarting] = useState(false);

	const all = channels ?? [];
	const title = (x: ChatChannel) => titleOf(x, me?.id);
	const byName = (a: ChatChannel, b: ChatChannel) =>
		title(a).localeCompare(title(b));
	const pinned = all
		.filter((x) => x.pinnedAt)
		.sort((a, b) => (b.pinnedAt ?? "").localeCompare(a.pinnedAt ?? ""));
	const favorites = all.filter((x) => x.favorite).sort(byName);
	const general = all.filter((x) => x.general);
	const open = all
		.filter((x) => x.kind === "channel" && !x.teamId && !x.general)
		.sort(byName);
	const teams = all.filter((x) => x.teamId).sort(byName);
	const dms = all.filter((x) => x.kind === "dm");
	const groupDms = dms.filter((x) => x.people.length > 2);
	// you first, then everyone else by name
	const everyone = [...(people ?? [])].sort(
		(a, b) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name),
	);
	/** The DM with exactly these people (you included), if it exists. */
	const dmWith = (ids: string[]) => {
		const want = [...new Set(ids)].sort().join(",");
		return dms.find(
			(x) =>
				x.people
					.map((p) => p.id)
					.sort()
					.join(",") === want,
		);
	};

	// a conversation the server just made: into the list at once (a new one waits for its id), then
	// open it
	async function show(x: ChatChannel) {
		await c?.channels.utils.writeUpsert(x).catch(() => c.reload());
		openChannel(x.id);
	}

	// someone you have no DM with yet: it starts on the first tap
	async function talkTo(p: SettingsMember) {
		if (!slug || !me) return;
		const existing = dmWith(p.isMe ? [me.id] : [me.id, p.id]);
		if (existing) return openChannel(existing.id);
		setOpening(p.id);
		try {
			const { openChatDm } = await graphql(OPEN_CHAT_DM, {
				slug,
				memberIds: p.isMe ? [] : [p.id],
			});
			await show(openChatDm);
		} catch (e) {
			toast.error("Couldn't open the conversation", {
				desc: (e as Error).message,
			});
		}
		setOpening(null);
	}

	const section = (label: string, rows: ReactNode, action?: ReactNode) => (
		<View>
			<View className="flex-row items-center justify-between px-4 pt-4 pb-1">
				<Text
					className="font-semibold text-xs uppercase"
					style={{ color: q.text3, letterSpacing: 0.6 }}
				>
					{label}
				</Text>
				{action}
			</View>
			{rows}
		</View>
	);
	const row = (x: ChatChannel) => (
		<ChannelRow
			key={x.id}
			c={x}
			title={title(x)}
			meId={me?.id}
			onPress={() => openChannel(x.id)}
			onLongPress={() => setMenu(x)}
		/>
	);

	return (
		<>
			<Page title="Chat" flush refreshing={r.refreshing} onRefresh={r.refresh}>
				<View className="px-4 pt-5">
					<PageHead
						title="Chat"
						sub="Channels and direct messages with your team."
					/>
				</View>
				{!channels || !people ? (
					failed ? (
						<Empty
							icon="solar:chat-round-dots-linear"
							title="Couldn't load your conversations"
							hint="Check your connection and pull to refresh."
						/>
					) : (
						<View className="px-4 pt-4">
							<SkeletonRows rows={8} avatar />
						</View>
					)
				) : (
					<>
						{pinned.length > 0 && section("Pinned", pinned.map(row))}
						{favorites.length > 0 && section("Favourites", favorites.map(row))}
						{section(
							"Channels",
							[...general, ...open].map(row),
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="New channel"
								hitSlop={8}
								onPress={() => setStarting(true)}
							>
								<Icon
									name="solar:add-circle-linear"
									size={18}
									color={q.text2}
								/>
							</Pressable>,
						)}
						{teams.length > 0 && section("Teams", teams.map(row))}
						{section(
							"Direct messages",
							<>
								{everyone.map((p) => {
									const dm = me && dmWith(p.isMe ? [me.id] : [me.id, p.id]);
									return dm ? (
										<ChannelRow
											key={p.id}
											c={dm}
											title={p.isMe ? `${p.name} (You)` : p.name}
											meId={me?.id}
											onPress={() => openChannel(dm.id)}
											onLongPress={() => setMenu(dm)}
										/>
									) : (
										<Pressable
											key={p.id}
											accessibilityRole="button"
											accessibilityLabel={`Message ${p.name}`}
											onPress={() => void talkTo(p)}
											disabled={opening === p.id}
											className="min-h-12 flex-row items-center gap-3 px-4 py-2.5"
											style={{ opacity: opening === p.id ? 0.5 : 1 }}
										>
											<View className="w-6 items-center">
												<Av name={p.name} image={p.image} size={22} />
											</View>
											<Text
												numberOfLines={1}
												className="flex-1 font-normal text-[15px]"
												style={{ color: q.text2 }}
											>
												{p.isMe ? `${p.name} (You)` : p.name}
											</Text>
										</Pressable>
									);
								})}
								{groupDms.sort(byName).map(row)}
							</>,
						)}
						{!all.length && (
							<View className="items-center px-6 pt-6">
								<Button variant="outline" onPress={() => setStarting(true)}>
									<Button.Label>Start a channel</Button.Label>
								</Button>
							</View>
						)}
					</>
				)}
			</Page>
			{starting && slug && (
				<NewChannelSheet
					slug={slug}
					people={everyone.filter((p) => !p.isMe)}
					onClose={() => setStarting(false)}
					onCreated={(x) => {
						setStarting(false);
						void show(x);
					}}
				/>
			)}
			{menu && c && (
				<View style={StyleSheet.absoluteFill}>
					<ChannelMenu
						x={menu}
						title={title(menu)}
						onClose={() => setMenu(null)}
						change={(patch) => {
							const tx = c.channels.update(menu.id, (d) =>
								Object.assign(d, patch),
							);
							tx.when("settled").catch((e?: Error) =>
								toast.error("Couldn't update the conversation", {
									desc: e?.message,
								}),
							);
						}}
					/>
				</View>
			)}
		</>
	);
}

/** A conversation's long-press menu: star it, pin it, push for every message, mark it read. */
function ChannelMenu({
	x,
	title,
	onClose,
	change,
}: {
	x: ChatChannel;
	title: string;
	onClose: () => void;
	change: (patch: Partial<ChatChannel>) => void;
}) {
	const q = useQ();
	const items: { icon: IconName; label: string; run: () => void }[] = [
		{
			icon: x.favorite ? "solar:star-bold" : "solar:star-linear",
			label: x.favorite ? "Remove from favourites" : "Add to favourites",
			run: () => change({ favorite: !x.favorite }),
		},
		{
			icon: "solar:pin-linear",
			label: x.pinnedAt ? "Unpin" : "Pin to top",
			run: () =>
				change({ pinnedAt: x.pinnedAt ? null : new Date().toISOString() }),
		},
		// a DM always pushes; a channel only for mentions, unless you ask for everything
		...(x.kind !== "dm"
			? [
					{
						icon: (x.notifyAll
							? "solar:bell-off-linear"
							: "solar:bell-linear") as IconName,
						label: x.notifyAll
							? "Only notify me for mentions"
							: "Notify me about all messages",
						run: () => change({ notifyAll: !x.notifyAll }),
					},
				]
			: []),
		...(x.unread
			? [
					{
						icon: "solar:check-read-linear" as IconName,
						label: "Mark as read",
						run: () => change({ unread: 0 }),
					},
				]
			: []),
	];
	return (
		<Sheet title={title} onClose={onClose}>
			<View className="px-4 pb-2">
				{items.map((it) => (
					<Pressable
						key={it.label}
						accessibilityRole="button"
						onPress={() => {
							onClose();
							it.run();
						}}
						className="min-h-12 flex-row items-center gap-3"
					>
						<Icon name={it.icon} size={18} color={q.text2} />
						<Text className="font-normal text-base text-foreground">
							{it.label}
						</Text>
					</Pressable>
				))}
			</View>
		</Sheet>
	);
}
