import { ScrollView, Text, View } from "react-native";
import { ACTIVITY } from "@zadaci/shared/graphql/operations";
import { useState } from "react";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { ActivityFeed } from "@/project/activity";
import { Seg } from "@/tasks/workspace-tasks";
import { Page, PageHead } from "@/workspace/shell";
import { PickPill, useQ } from "@/workspace/task-bits";

// The workspace feed, as the website's (routes/_authed/w/$slug/activity.tsx): what changed, by
// day, narrowed to a kind of change or one person.

const FILTERS = [
	["all", "All"],
	["status", "Status changes"],
	["comments", "Comments"],
	["projects", "Projects"],
] as const;
type Filter = (typeof FILTERS)[number][0];

export default function Activity() {
	const slug = useWorkspace();
	const q = useQ();
	const [filter, setFilter] = useState<Filter>("all");
	const [who, setWho] = useState<string | null>(null);
	const feed = useQuery(
		ACTIVITY,
		slug ? { slug, filter, actorId: who ?? undefined } : null,
	);
	const members = feed.data?.workspace?.members ?? [];
	const person = members.find((m) => m.userId === who);
	return (
		<Page
			title="Activity"
			back
			refreshing={feed.refreshing}
			onRefresh={feed.refresh}
		>
			<PageHead
				title="Activity"
				sub="Everything that's changed across the workspace."
			/>
			<View className="gap-2">
				<ScrollView horizontal showsHorizontalScrollIndicator={false}>
					<Seg value={filter} options={FILTERS} onPick={setFilter} />
				</ScrollView>
				<PickPill
					label="Filter by person"
					className="h-8 flex-row items-center gap-1.5 self-start rounded-lg border border-border px-2.5"
					pill={
						<>
							<Text className="font-medium text-sm text-foreground">
								{person?.name ?? "Everyone"}
							</Text>
							<Icon
								name="solar:alt-arrow-down-linear"
								size={12}
								color={q.text3}
							/>
						</>
					}
					items={[
						{ id: "all", name: "Everyone", on: !who },
						...members.map((m) => ({
							id: m.userId,
							name: m.name,
							on: m.userId === who,
						})),
					]}
					onPick={(id) => setWho(id === "all" ? null : id)}
				/>
			</View>
			{feed.error && !feed.data ? (
				<Text className="font-normal text-sm text-danger">{feed.error}</Text>
			) : (
				<View>
					<ActivityFeed
						activity={feed.data?.workspace?.activity}
						hint="Changes to tasks and projects will appear here."
					/>
				</View>
			)}
		</Page>
	);
}
