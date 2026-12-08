import { Button, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { MEMBER_STATS, SETTINGS } from "@zadaci/shared/graphql/operations";
import { can } from "@zadaci/shared/lib/permissions";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { TeamCards } from "@/settings/workspace-group";
import { AvStack, TeamSheet } from "@/teams/parts";
import { SkeletonCards } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";

// The website's Teams page (routes/_authed/w/$slug/teams.index.tsx): every team as a card.

export default function Teams() {
	const slug = useWorkspace();
	const onAccent = useThemeColor("accent-foreground");
	const vars = slug ? { slug } : null;
	const st = useQuery(SETTINGS, vars);
	const ms = useQuery(MEMBER_STATS, vars);
	const [creating, setCreating] = useState(false);
	const ws = st.data?.workspace;
	const stats = ms.data?.workspace?.memberStats ?? [];
	const canAdmin = !!ws && can(ws.role, "manageTeams", ws.settings);

	return (
		<Page
			title="Teams"
			back
			refreshing={st.refreshing || ms.refreshing}
			onRefresh={() => void Promise.all([st.refresh(), ms.refresh()])}
		>
			<PageHead
				title="Teams"
				sub="Groups of people who work on projects together."
			>
				{canAdmin && !!ws?.teams.length && (
					<View className="flex-row">
						<Button size="sm" onPress={() => setCreating(true)}>
							<Icon name="hugeicons:plus-sign" size={14} color={onAccent} />
							<Button.Label>New team</Button.Label>
						</Button>
					</View>
				)}
			</PageHead>
			{ws ? (
				<TeamCards
					teams={ws.teams}
					canCreate={canAdmin}
					onCreate={() => setCreating(true)}
					avatars={(teamId) => (
						<AvStack
							people={ws.members.filter((m) =>
								stats
									.find((s) => s.memberId === m.id)
									?.teamIds.includes(teamId),
							)}
						/>
					)}
				/>
			) : st.error ? (
				<Text className="font-normal text-sm text-danger">{st.error}</Text>
			) : (
				<SkeletonCards />
			)}
			{creating && ws && slug && (
				<TeamSheet
					slug={slug}
					workspace={ws}
					stats={stats}
					onClose={() => setCreating(false)}
				/>
			)}
		</Page>
	);
}
