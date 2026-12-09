import { router, useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import {
	CHAT_PINS,
	type ChatChannel,
} from "@zadaci/shared/graphql/chat-operations";
import { titleOf } from "@zadaci/shared/lib/chat";
import { ago } from "@zadaci/shared/lib/time";
import { chatData } from "@/chat/data";
import { Body } from "@/chat/parts";
import { Icon, type IconName } from "@/icons";
import { useQuery } from "@/lib/query";
import { useOwner, useRows } from "@/lib/use-data";
import { useWorkspace } from "@/lib/workspaces";
import { openTask } from "@/tasks/context";
import { Seg } from "@/tasks/workspace-tasks";
import { useTasksData } from "@/workspace/data";
import { Group } from "@/workspace/list";
import { SkeletonRows } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { Av, useQ } from "@/workspace/task-bits";

// A conversation's details, as the website's (components/chat/chat-details.tsx): who made it,
// who can see it, its topic and people (Info), and its pinned messages (Pins).

const TABS = [
	["info", "Info"],
	["pins", "Pins"],
] as const;

const access = (c: ChatChannel) =>
	c.teamId
		? "The team"
		: c.kind === "dm"
			? c.people.length === 1
				? "Only you"
				: c.people.length === 2
					? "You two"
					: "The people in it"
			: c.private
				? "Members only"
				: "Everyone";

export default function ChatDetails() {
	const { id, tab: first } = useLocalSearchParams<{
		id: string;
		tab?: "info" | "pins";
	}>();
	const slug = useWorkspace();
	const owner = useOwner();
	const [tab, setTab] = useState<"info" | "pins">(first ?? "info");
	const chats = owner && slug ? chatData(owner, slug) : null;
	const channel = useRows(chats?.channels).rows?.find((c) => c.id === id);
	const everyone = useTasksData(slug).data?.workspace?.members;
	const me = everyone?.find((p) => p.isMe);
	return (
		<Page title="Details" back>
			<PageHead
				title={channel ? titleOf(channel, me?.id) : "Details"}
				sub={channel?.kind === "dm" ? "Direct message" : "Channel"}
			/>
			<Seg value={tab} options={TABS} onPick={setTab} />
			{!channel ? (
				<SkeletonRows rows={4} />
			) : tab === "info" ? (
				<Info
					channel={channel}
					people={
						channel.private || channel.teamId || channel.kind === "dm"
							? channel.people
							: (everyone ?? [])
					}
					meId={me?.id}
				/>
			) : (
				<Pins
					slug={slug}
					channelId={channel.id}
					names={new Map(everyone?.map((p) => [p.id, p.name]))}
				/>
			)}
		</Page>
	);
}

function Line({
	icon,
	label,
	children,
	onPress,
}: {
	icon: IconName;
	label: string;
	children: ReactNode;
	onPress?: () => void;
}) {
	const q = useQ();
	return (
		<Pressable
			disabled={!onPress}
			accessibilityRole={onPress ? "button" : undefined}
			onPress={onPress}
			className="flex-row items-center gap-3 border-t border-border px-4 py-3"
		>
			<Icon name={icon} size={16} color={q.text3} />
			<Text className="w-20 text-[13px]" style={{ color: q.text2 }}>
				{label}
			</Text>
			<View className="min-w-0 flex-1 flex-row items-center justify-end gap-2">
				{children}
			</View>
		</Pressable>
	);
}

function Info({
	channel: c,
	people,
	meId,
}: {
	channel: ChatChannel;
	people: { id: string; name: string; image: string | null }[];
	meId: string | undefined;
}) {
	const q = useQ();
	const link = c.link;
	const value = (s: string) => (
		<Text numberOfLines={1} className="text-[14px] text-foreground">
			{s}
		</Text>
	);
	return (
		<>
			<Group title="Main info">
				<Line icon="solar:user-linear" label="Creator">
					{c.creator && <Av name={c.creator.name} image={c.creator.image} />}
					{value(c.creator?.name ?? "Zadaci")}
				</Line>
				<Line icon="solar:calendar-linear" label="Created">
					{value(
						new Date(c.createdAt).toLocaleDateString([], {
							day: "numeric",
							month: "long",
							year: "numeric",
						}),
					)}
				</Line>
				<Line
					icon={
						c.private
							? "solar:lock-keyhole-minimalistic-linear"
							: "solar:hashtag-linear"
					}
					label="Access"
				>
					{value(access(c))}
				</Line>
				{link && (
					<Line
						icon={
							link.kind === "task"
								? "solar:checklist-minimalistic-linear"
								: "solar:folder-linear"
						}
						label={link.kind === "task" ? "Task" : "Project"}
						onPress={() =>
							link.kind === "task"
								? openTask(link.id)
								: router.push({ pathname: "/p/[id]", params: { id: link.id } })
						}
					>
						{value(link.title)}
						<Icon
							name="solar:alt-arrow-right-linear"
							size={14}
							color={q.text3}
						/>
					</Line>
				)}
			</Group>
			{c.topic && (
				<Group title="Topic">
					<Text className="border-t border-border px-4 py-3 text-[14px] leading-5 text-foreground">
						{c.topic}
					</Text>
				</Group>
			)}
			<Group title={`People · ${people.length}`}>
				{people.map((p) => (
					<Pressable
						key={p.id}
						accessibilityRole="button"
						accessibilityLabel={`${p.name}'s profile`}
						onPress={() =>
							router.push({ pathname: "/members/[id]", params: { id: p.id } })
						}
						className="flex-row items-center gap-3 border-t border-border px-4 py-2.5"
					>
						<Av name={p.name} image={p.image} />
						<Text
							numberOfLines={1}
							className="flex-1 text-[14px] text-foreground"
						>
							{p.name}
							{p.id === meId && <Text style={{ color: q.text3 }}> (You)</Text>}
						</Text>
						<Icon
							name="solar:alt-arrow-right-linear"
							size={14}
							color={q.text3}
						/>
					</Pressable>
				))}
			</Group>
		</>
	);
}

function Pins({
	slug,
	channelId,
	names,
}: {
	slug: string | null;
	channelId: string;
	names: Map<string, string>;
}) {
	const q = useQ();
	const pins = useQuery(CHAT_PINS, slug ? { slug, channelId } : null).data
		?.chatPins;
	if (!pins) return <SkeletonRows rows={3} avatar />;
	if (!pins.length)
		return (
			<Text className="px-1 text-[14px] leading-5" style={{ color: q.text3 }}>
				Nothing pinned yet. Pin a message from its menu to keep it here.
			</Text>
		);
	return (
		<View className="gap-2">
			{pins.map((m) => (
				<Pressable
					key={m.id}
					accessibilityRole="button"
					onPress={() =>
						router.push({
							pathname: "/chat/[id]",
							params: m.parentId
								? { id: channelId, thread: m.parentId }
								: { id: channelId },
						})
					}
					className="gap-1.5 rounded-2xl border border-border bg-surface p-3.5"
				>
					<View className="flex-row items-center gap-2">
						<Av
							name={m.author?.name ?? "Deleted user"}
							image={m.author?.image}
						/>
						<Text className="flex-1 font-semibold text-[14px] text-foreground">
							{m.author?.name ?? "Deleted user"}
						</Text>
						<Text className="text-[12px]" style={{ color: q.text3 }}>
							{ago(m.createdAt)}
						</Text>
					</View>
					{m.body ? (
						<Text className="text-[14px] leading-5 text-foreground">
							<Body m={m} names={names} />
						</Text>
					) : (
						m.attachments.map((a) => (
							<Pressable
								key={a.url}
								accessibilityRole="link"
								onPress={() => void Linking.openURL(a.url)}
								className="flex-row items-center gap-2"
							>
								<Icon name="solar:file-linear" size={15} color={q.text2} />
								<Text numberOfLines={1} className="text-[14px] text-foreground">
									{a.name}
								</Text>
							</Pressable>
						))
					)}
				</Pressable>
			))}
		</View>
	);
}
