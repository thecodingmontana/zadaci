import { useLocalSearchParams } from "expo-router";
import { Text } from "react-native";
import { SETTINGS } from "@zadaci/shared/graphql/operations";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import {
	AppearanceSection,
	DateTimeSection,
	LanguageSection,
	WorkspaceSection,
} from "@/settings/general";
import {
	NotificationsSection,
	PreferencesSection,
	ProfileSection,
	ShortcutsSection,
} from "@/settings/personal";
import { AiSection } from "@/settings/ai";
import {
	BookmarksSection,
	CollectionsSection,
	NotesSection,
} from "@/settings/content";
import { SECTIONS } from "@/settings/sections";
import {
	PasskeysSection,
	SessionsSection,
	TwoFactorSection,
} from "@/settings/security";
import {
	MembersSection,
	PermissionsSection,
	ProjectsSection,
	TeamsSection,
} from "@/settings/workspace-group";
import { SettingsHeader, SettingsPage } from "@/settings/ui";
import { SkeletonCards } from "@/workspace/parts";

/** One settings section, its content as on the website. */
export default function SettingsSection() {
	const { sec } = useLocalSearchParams<{ sec: string }>();
	const slug = useWorkspace();
	const q = useQuery(SETTINGS, slug ? { slug } : null);
	const title = SECTIONS.find((s) => s.sec === sec)?.label ?? "Settings";
	const workspace = q.data?.workspace;
	// your own account's security: nothing from the workspace to wait for
	if (sec === "passkeys" || sec === "sessions" || sec === "2fa")
		return (
			<SettingsPage
				title={title}
				refreshing={q.refreshing}
				onRefresh={q.refresh}
			>
				{sec === "passkeys" && <PasskeysSection title={title} />}
				{sec === "sessions" && <SessionsSection title={title} />}
				{sec === "2fa" && <TwoFactorSection title={title} />}
			</SettingsPage>
		);
	if (sec === "ai")
		return (
			<SettingsPage
				title={title}
				refreshing={q.refreshing}
				onRefresh={q.refresh}
			>
				<AiSection title={title} />
			</SettingsPage>
		);
	if (sec === "shortcuts")
		return (
			<SettingsPage
				title={title}
				refreshing={q.refreshing}
				onRefresh={q.refresh}
			>
				<ShortcutsSection title={title} />
			</SettingsPage>
		);
	if (sec === "appearance")
		return (
			<SettingsPage
				title={title}
				refreshing={q.refreshing}
				onRefresh={q.refresh}
			>
				<AppearanceSection
					title={title}
					slug={workspace?.settings.xp ? slug : null}
					memberId={workspace?.members.find((m) => m.isMe)?.id ?? null}
				/>
			</SettingsPage>
		);
	if (!q.data || !workspace || !slug)
		return (
			<SettingsPage
				title={title}
				refreshing={q.refreshing}
				onRefresh={q.refresh}
			>
				{q.error ? (
					<Text className="font-normal text-sm text-danger">{q.error}</Text>
				) : (
					<>
						<SettingsHeader title={title} />
						<SkeletonCards count={2} />
					</>
				)}
			</SettingsPage>
		);
	const props = { slug, me: q.data.me, workspace, title, reload: q.reload };
	return (
		<SettingsPage title={title} refreshing={q.refreshing} onRefresh={q.refresh}>
			{sec === "workspace" && <WorkspaceSection {...props} />}
			{sec === "language" && <LanguageSection {...props} />}
			{sec === "datetime" && <DateTimeSection {...props} />}
			{sec.startsWith("notif-") && (
				<NotificationsSection {...props} sec={sec} />
			)}
			{sec === "profile" && <ProfileSection {...props} />}
			{sec === "members" && <MembersSection {...props} />}
			{sec === "teams" && <TeamsSection {...props} />}
			{sec === "projects" && <ProjectsSection {...props} />}
			{sec === "permissions" && <PermissionsSection {...props} />}
			{sec === "notes" && <NotesSection {...props} />}
			{sec === "bookmarks" && <BookmarksSection {...props} />}
			{sec === "collections" && <CollectionsSection {...props} />}
			{sec === "preferences" && <PreferencesSection {...props} />}
		</SettingsPage>
	);
}
