import type {
	ProjectDetail,
	SettingsMember,
	SettingsTeam,
} from "@zadaci/shared/graphql/operations";

/** PLACEHOLDER (fork D): "Project settings" (project-modal.tsx editing), as a bottom sheet. */
export function ProjectEditSheet(_: {
	slug: string;
	project: ProjectDetail;
	members: SettingsMember[];
	teams: SettingsTeam[];
	onClose: () => void;
}) {
	return null;
}

/** PLACEHOLDER (fork D): sharing a project (share-modal.tsx), as a bottom sheet. */
export function ShareSheet(_: {
	slug: string;
	project: ProjectDetail;
	members: SettingsMember[];
	onClose: () => void;
}) {
	return null;
}
