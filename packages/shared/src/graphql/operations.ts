import type { TypedDocumentNode } from "@apollo/client";
import { gql } from "@apollo/client";

export type WorkspaceSummary = {
	id: string;
	name: string;
	slug: string;
	imageUrl: string | null;
	color?: string | null;
	defaultView: string;
	role: string;
	/** your own membership (Shell query only) */
	memberId?: string | null;
	/** permission toggles (Shell and Settings queries only) */
	settings?: {
		permCreate: boolean;
		permGuests: boolean;
		permOverrides?: Record<string, string[]>;
		/** streaks on Home (playful Zadaci) */
		streaks?: boolean;
		/** badges on member pages (playful Zadaci) */
		badges?: boolean;
		/** XP and levels on member pages (playful Zadaci) */
		xp?: boolean;
	};
};

export const WORKSPACES: TypedDocumentNode<{ workspaces: WorkspaceSummary[] }> =
	gql`
		query Workspaces {
			workspaces {
				id
				name
				slug
				imageUrl
				defaultView
				role
			}
		}
	`;

export const WORKSPACE: TypedDocumentNode<
	{
		workspace:
			| (WorkspaceSummary & {
					inviteCode: string;
			  })
			| null;
	},
	{ slug: string }
> = gql`
	query Workspace($slug: String!) {
		workspace(slug: $slug) {
			id
			name
			slug
			imageUrl
			defaultView
			role
			inviteCode
		}
	}
`;

export const SLUG_AVAILABLE: TypedDocumentNode<
	{ slugAvailable: boolean },
	{ slug: string }
> = gql`
	query SlugAvailable($slug: String!) {
		slugAvailable(slug: $slug)
	}
`;

export type OnboardingInput = {
	useCases: string[];
	name: string;
	slug: string;
	defaultView: string;
	teamSize: string;
	projectName: string;
	templateId: string;
	invites: string[];
};

export const COMPLETE_ONBOARDING: TypedDocumentNode<
	{ completeOnboarding: WorkspaceSummary & { inviteCode: string } },
	{ input: OnboardingInput }
> = gql`
	mutation CompleteOnboarding($input: OnboardingInput!) {
		completeOnboarding(input: $input) {
			id
			name
			slug
			imageUrl
			defaultView
			role
			inviteCode
		}
	}
`;

export const JOIN_WORKSPACE: TypedDocumentNode<
	{ joinWorkspace: WorkspaceSummary },
	{ code: string }
> = gql`
	mutation JoinWorkspace($code: String!) {
		joinWorkspace(code: $code) {
			id
			name
			slug
			imageUrl
			defaultView
			role
		}
	}
`;

export type InvitePreview = {
	workspace: string;
	imageUrl: string | null;
	color: string | null;
	members: number;
	inviter: string | null;
	role: string;
	email: string | null;
	forYou: boolean;
	joinedSlug: string | null;
};

export const INVITE_PREVIEW: TypedDocumentNode<
	{ invitePreview: InvitePreview | null },
	{ code: string }
> = gql`
	query InvitePreview($code: String!) {
		invitePreview(code: $code) {
			workspace
			imageUrl
			color
			members
			inviter
			role
			email
			forYou
			joinedSlug
		}
	}
`;

export const DECLINE_INVITE: TypedDocumentNode<
	{ declineInvite: boolean },
	{ code: string }
> = gql`
	mutation DeclineInvite($code: String!) {
		declineInvite(code: $code)
	}
`;

export type ShellProject = {
	id: string;
	title: string;
	icon: string | null;
	color: string | null;
	status: string;
	isFavorite: boolean;
	access: string;
	/** the viewer's right: view, comment, edit or full */
	myAccess: import("../lib/permissions").ProjectRight | null;
	/** owner/name of the linked GitHub repo */
	githubRepo?: string | null;
	/** offered in New project */
	isTemplate?: boolean;
};
export type ShellTeam = {
	id: string;
	name: string;
	color: string | null;
	icon?: string | null;
};

export const SHELL: TypedDocumentNode<
	{
		workspaces: WorkspaceSummary[];
		workspace:
			| (WorkspaceSummary & { projects: ShellProject[]; teams: ShellTeam[] })
			| null;
	},
	{ slug: string }
> = gql`
	query Shell($slug: String!) {
		workspaces {
			id
			name
			slug
			imageUrl
			color
			defaultView
			role
		}
		workspace(slug: $slug) {
			id
			name
			slug
			imageUrl
			color
			defaultView
			role
			memberId
			settings
			projects {
				id
				title
				icon
				color
				status
				isFavorite
				access
				myAccess
				isTemplate
				githubRepo
			}
			teams {
				id
				name
				color
				icon
			}
		}
	}
`;

export type SearchResults = {
	tasks: {
		id: string;
		name: string;
		status: string;
		projectId: string;
		projectTitle: string;
	}[];
	projects: { id: string; title: string; color: string | null }[];
	people: { id: string; name: string; email: string; image: string | null }[];
	notes: {
		id: string;
		title: string;
		icon: string | null;
		snippet: string | null;
	}[];
	bookmarks: { id: string; title: string; url: string; site: string | null }[];
	comments: {
		id: string;
		snippet: string;
		taskId: string;
		taskName: string;
		projectId: string;
	}[];
};

export const SEARCH: TypedDocumentNode<
	{ search: SearchResults },
	{ slug: string; q: string }
> = gql`
	query Search($slug: String!, $q: String!) {
		search(slug: $slug, q: $q) {
			tasks {
				id
				name
				status
				projectId
				projectTitle
			}
			projects {
				id
				title
				color
			}
			people {
				id
				name
				email
				image
			}
			notes {
				id
				title
				icon
				snippet
			}
			bookmarks {
				id
				title
				url
				site
			}
			comments {
				id
				snippet
				taskId
				taskName
				projectId
			}
		}
	}
`;

export type SettingsMember = {
	id: string;
	userId: string;
	role: string;
	name: string;
	email: string;
	image: string | null;
	isMe: boolean;
	title: string | null;
	tz: string | null;
	frame: string | null;
};
export type SettingsTeam = {
	id: string;
	name: string;
	color: string | null;
	icon: string | null;
	description: string | null;
	memberCount: number;
	projectCount: number;
};
export type SettingsData = {
	me: {
		id: string;
		name: string;
		email: string;
		image: string | null;
		preferences: import("../lib/preferences").ResolvedPreferences;
	};
	workspace:
		| (WorkspaceSummary & {
				color: string | null;
				inviteCode: string;
				settings: {
					permCreate: boolean;
					permGuests: boolean;
					permPublic: boolean;
					showDoneBoard: boolean;
					streaks: boolean;
					badges: boolean;
					xp: boolean;
					quest: number;
					capacity?: number;
					permOverrides?: Record<string, string[]>;
				};
				projectCount: number;
				archivedProjects: {
					id: string;
					title: string;
					icon: string | null;
					color: string | null;
				}[];
				members: SettingsMember[];
				invites: {
					id: string;
					email: string;
					role: string;
					teamId: string | null;
				}[];
				teams: SettingsTeam[];
		  })
		| null;
};

export const SETTINGS: TypedDocumentNode<SettingsData, { slug: string }> = gql`
	query Settings($slug: String!) {
		me {
			id
			name
			email
			image
			preferences
		}
		workspace(slug: $slug) {
			id
			name
			slug
			imageUrl
			defaultView
			role
			color
			inviteCode
			settings
			projectCount
			archivedProjects {
				id
				title
				icon
				color
			}
			members {
				id
				userId
				role
				name
				email
				image
				isMe
				title
				tz
				frame
			}
			invites {
				id
				email
				role
				teamId
			}
			teams {
				id
				name
				color
				icon
				description
				memberCount
				projectCount
			}
		}
	}
`;

export const PUSH_PUBLIC_KEY: TypedDocumentNode<
	{ pushPublicKey: string | null },
	Record<string, never>
> = gql`
	query PushPublicKey {
		pushPublicKey
	}
`;

export const SUBSCRIBE_PUSH: TypedDocumentNode<
	{ subscribePush: boolean },
	{ endpoint: string; p256dh: string; auth: string }
> = gql`
	mutation SubscribePush($endpoint: String!, $p256dh: String!, $auth: String!) {
		subscribePush(endpoint: $endpoint, p256dh: $p256dh, auth: $auth)
	}
`;

export const UNSUBSCRIBE_PUSH: TypedDocumentNode<
	{ unsubscribePush: boolean },
	{ endpoint: string }
> = gql`
	mutation UnsubscribePush($endpoint: String!) {
		unsubscribePush(endpoint: $endpoint)
	}
`;

export const TEST_PUSH: TypedDocumentNode<
	{ testPush: number },
	Record<string, never>
> = gql`
	mutation TestPush {
		testPush
	}
`;

export const REGISTER_APP_PUSH: TypedDocumentNode<
	{ registerAppPush: boolean },
	{ token: string }
> = gql`
	mutation RegisterAppPush($token: String!) {
		registerAppPush(token: $token)
	}
`;

export const UNREGISTER_APP_PUSH: TypedDocumentNode<
	{ unregisterAppPush: boolean },
	{ token: string }
> = gql`
	mutation UnregisterAppPush($token: String!) {
		unregisterAppPush(token: $token)
	}
`;

/** The workspace's labels: the built-ins, then its own. */
export const LABELS_QUERY: TypedDocumentNode<
	{ workspace: { id: string; labels: import("../lib/tasks").Label[] } | null },
	{ slug: string }
> = gql`
	query Labels($slug: String!) {
		workspace(slug: $slug) {
			id
			labels {
				id
				name
				c
			}
		}
	}
`;

export const CREATE_LABEL: TypedDocumentNode<
	{ createLabel: import("../lib/tasks").Label },
	{ slug: string; name: string }
> = gql`
	mutation CreateLabel($slug: String!, $name: String!) {
		createLabel(slug: $slug, name: $name) {
			id
			name
			c
		}
	}
`;

/** The account's saved theme and accent (in its preferences), for every device to follow. */
export const APPEARANCE: TypedDocumentNode<
	{
		me: { id: string; preferences: { theme?: string; accent?: string } } | null;
	},
	Record<string, never>
> = gql`
	query Appearance {
		me {
			id
			preferences
		}
	}
`;

export const UPDATE_PREFERENCES: TypedDocumentNode<
	{ updatePreferences: unknown },
	{ patch: unknown }
> = gql`
	mutation UpdatePreferences($patch: JSON!) {
		updatePreferences(patch: $patch)
	}
`;

export const UPDATE_WORKSPACE: TypedDocumentNode<
	{ updateWorkspace: { id: string; slug: string } },
	{ slug: string; input: Record<string, unknown> }
> = gql`
	mutation UpdateWorkspace($slug: String!, $input: WorkspaceInput!) {
		updateWorkspace(slug: $slug, input: $input) {
			id
			slug
		}
	}
`;

export const DELETE_WORKSPACE: TypedDocumentNode<
	{ deleteWorkspace: boolean },
	{ slug: string }
> = gql`
	mutation DeleteWorkspace($slug: String!) {
		deleteWorkspace(slug: $slug)
	}
`;

export const SET_WORKSPACE_IMAGE: TypedDocumentNode<
	{ setWorkspaceImage: { id: string } },
	{ slug: string; imageUrl: string | null }
> = gql`
	mutation SetWorkspaceImage($slug: String!, $imageUrl: String) {
		setWorkspaceImage(slug: $slug, imageUrl: $imageUrl) {
			id
		}
	}
`;

export const INVITE_MEMBERS: TypedDocumentNode<
	{ inviteMembers: { id: string; email: string }[] },
	{ slug: string; emails: string[]; role: string; teamId?: string | null }
> = gql`
	mutation InviteMembers(
		$slug: String!
		$emails: [String!]!
		$role: String!
		$teamId: ID
	) {
		inviteMembers(slug: $slug, emails: $emails, role: $role, teamId: $teamId) {
			id
			email
		}
	}
`;

export const REVOKE_INVITE: TypedDocumentNode<
	{ revokeInvite: boolean },
	{ slug: string; id: string }
> = gql`
	mutation RevokeInvite($slug: String!, $id: ID!) {
		revokeInvite(slug: $slug, id: $id)
	}
`;

export const UPDATE_MEMBER_ROLE: TypedDocumentNode<
	{ updateMemberRole: { id: string; role: string } },
	{ slug: string; memberId: string; role: string }
> = gql`
	mutation UpdateMemberRole($slug: String!, $memberId: ID!, $role: String!) {
		updateMemberRole(slug: $slug, memberId: $memberId, role: $role) {
			id
			role
		}
	}
`;

export const REMOVE_MEMBER: TypedDocumentNode<
	{ removeMember: boolean },
	{ slug: string; memberId: string }
> = gql`
	mutation RemoveMember($slug: String!, $memberId: ID!) {
		removeMember(slug: $slug, memberId: $memberId)
	}
`;

type ProjectVars = { slug: string; projectId: string };

export const TOGGLE_FAVORITE: TypedDocumentNode<
	{ toggleFavorite: boolean },
	ProjectVars
> = gql`
	mutation ToggleFavorite($slug: String!, $projectId: ID!) {
		toggleFavorite(slug: $slug, projectId: $projectId)
	}
`;

/** the viewer's address for emailing tasks into a project; null while email to task is off */
export const TASK_EMAIL: TypedDocumentNode<
	{
		workspace: {
			id: string;
			project: { id: string; taskEmail: string | null } | null;
		} | null;
	},
	ProjectVars
> = gql`
	query TaskEmail($slug: String!, $projectId: ID!) {
		workspace(slug: $slug) {
			id
			project(id: $projectId) {
				id
				taskEmail
			}
		}
	}
`;

/** the viewer's private calendar link (.ics) of their open tasks with due dates */
export const CALENDAR_FEED: TypedDocumentNode<
	{ workspace: { id: string; calendarFeed: string | null } | null },
	{ slug: string }
> = gql`
	query CalendarFeed($slug: String!) {
		workspace(slug: $slug) {
			id
			calendarFeed
		}
	}
`;

export const DUPLICATE_PROJECT: TypedDocumentNode<
	{ duplicateProject: { id: string; title: string } },
	ProjectVars & { title?: string }
> = gql`
	mutation DuplicateProject($slug: String!, $projectId: ID!, $title: String) {
		duplicateProject(slug: $slug, projectId: $projectId, title: $title) {
			id
			title
		}
	}
`;

/** the project's public intake form link, or null while it's off */
export const INTAKE_FORM: TypedDocumentNode<
	{
		workspace: {
			id: string;
			project: { id: string; intakeForm: string | null } | null;
		} | null;
	},
	ProjectVars
> = gql`
	query IntakeForm($slug: String!, $projectId: ID!) {
		workspace(slug: $slug) {
			id
			project(id: $projectId) {
				id
				intakeForm
			}
		}
	}
`;

export const SET_INTAKE_FORM: TypedDocumentNode<
	{ setIntakeForm: string | null },
	ProjectVars & { on: boolean }
> = gql`
	mutation SetIntakeForm($slug: String!, $projectId: ID!, $on: Boolean!) {
		setIntakeForm(slug: $slug, projectId: $projectId, on: $on)
	}
`;

export const SET_PROJECT_TEMPLATE: TypedDocumentNode<
	{ setProjectTemplate: { id: string; isTemplate: boolean } },
	ProjectVars & { template: boolean }
> = gql`
	mutation SetProjectTemplate(
		$slug: String!
		$projectId: ID!
		$template: Boolean!
	) {
		setProjectTemplate(
			slug: $slug
			projectId: $projectId
			template: $template
		) {
			id
			isTemplate
		}
	}
`;

export const MOVE_PROJECT: TypedDocumentNode<
	{ moveProject: boolean },
	ProjectVars & { direction: "up" | "down" }
> = gql`
	mutation MoveProject($slug: String!, $projectId: ID!, $direction: String!) {
		moveProject(slug: $slug, projectId: $projectId, direction: $direction)
	}
`;

export const ARCHIVE_PROJECT: TypedDocumentNode<
	{ archiveProject: { id: string } },
	ProjectVars & { archived: boolean }
> = gql`
	mutation ArchiveProject(
		$slug: String!
		$projectId: ID!
		$archived: Boolean!
	) {
		archiveProject(slug: $slug, projectId: $projectId, archived: $archived) {
			id
		}
	}
`;

export const DELETE_PROJECT: TypedDocumentNode<
	{ deleteProject: boolean },
	ProjectVars
> = gql`
	mutation DeleteProject($slug: String!, $projectId: ID!) {
		deleteProject(slug: $slug, projectId: $projectId)
	}
`;

export type ActivityItem = {
	id: string;
	kind: string;
	verb: string;
	target: string | null;
	extra: string | null;
	projectId: string | null;
	taskId: string | null;
	actor: { id: string; name: string; image: string | null } | null;
	via: string | null;
	createdAt: string;
};

export const ACTIVITY: TypedDocumentNode<
	{
		workspace: {
			id: string;
			activity: ActivityItem[];
			members: { id: string; userId: string; name: string }[];
		} | null;
	},
	{ slug: string; filter: string; actorId?: string; projectId?: string }
> = gql`
	query Activity(
		$slug: String!
		$filter: String!
		$actorId: ID
		$projectId: ID
	) {
		workspace(slug: $slug) {
			id
			activity(filter: $filter, actorId: $actorId, projectId: $projectId) {
				id
				kind
				verb
				target
				extra
				via
				projectId
				taskId
				actor {
					id
					name
					image
				}
				createdAt
			}
			members {
				id
				userId
				name
			}
		}
	}
`;

export type NotificationItem = {
	id: string;
	type: string;
	text: string;
	snippet: string | null;
	projectId: string | null;
	projectTitle: string | null;
	projectColor: string | null;
	taskId: string | null;
	taskTitle: string | null;
	chatChannelId: string | null;
	chatChannelName: string | null;
	chatMessageId: string | null;
	actor: { id: string; name: string; image: string | null } | null;
	read: boolean;
	createdAt: string;
};

export const NOTIFICATIONS: TypedDocumentNode<
	{
		workspace: {
			id: string;
			unreadNotifications: number;
			notifications: NotificationItem[];
		} | null;
	},
	{ slug: string; unread: boolean }
> = gql`
	query Notifications($slug: String!, $unread: Boolean!) {
		workspace(slug: $slug) {
			id
			unreadNotifications
			notifications(unread: $unread) {
				id
				type
				text
				snippet
				projectId
				projectTitle
				projectColor
				taskId
				taskTitle
				chatChannelId
				chatChannelName
				chatMessageId
				actor {
					id
					name
					image
				}
				read
				createdAt
			}
		}
	}
`;

export const NOTIFICATION_COUNTS: TypedDocumentNode<
	{
		workspace: {
			id: string;
			unreadNotifications: number;
			unreadInbox: number;
			myOpenTasks: number;
			archivedCount: number;
		} | null;
	},
	{ slug: string }
> = gql`
	query NotificationCounts($slug: String!) {
		workspace(slug: $slug) {
			id
			unreadNotifications
			unreadInbox
			myOpenTasks
			archivedCount
		}
	}
`;

export const SET_NOTIFICATION_READ: TypedDocumentNode<
	{ setNotificationRead: { id: string; read: boolean } },
	{ slug: string; id: string; read: boolean }
> = gql`
	mutation SetNotificationRead($slug: String!, $id: ID!, $read: Boolean!) {
		setNotificationRead(slug: $slug, id: $id, read: $read) {
			id
			read
		}
	}
`;

export const MARK_ALL_NOTIFICATIONS_READ: TypedDocumentNode<
	{ markAllNotificationsRead: number },
	{ slug: string }
> = gql`
	mutation MarkAllNotificationsRead($slug: String!) {
		markAllNotificationsRead(slug: $slug)
	}
`;

export const RESEND_INVITE: TypedDocumentNode<
	{ resendInvite: boolean },
	{ slug: string; id: string }
> = gql`
	mutation ResendInvite($slug: String!, $id: ID!) {
		resendInvite(slug: $slug, id: $id)
	}
`;

export type MemberStats = {
	memberId: string;
	teamIds: string[];
	activeProjects: number;
	openTasks: number;
	lastActiveAt: string | null;
};

export const MEMBER_STATS: TypedDocumentNode<
	{ workspace: { id: string; memberStats: MemberStats[] } | null },
	{ slug: string }
> = gql`
	query MemberStats($slug: String!) {
		workspace(slug: $slug) {
			id
			memberStats {
				memberId
				teamIds
				activeProjects
				openTasks
				lastActiveAt
			}
		}
	}
`;

export type TeamInput = {
	name: string;
	description: string;
	icon: string;
	color: string;
	memberIds: string[];
};

export const CREATE_TEAM: TypedDocumentNode<
	{ createTeam: { id: string; name: string } },
	{ slug: string; input: TeamInput }
> = gql`
	mutation CreateTeam($slug: String!, $input: TeamInput!) {
		createTeam(slug: $slug, input: $input) {
			id
			name
		}
	}
`;

export const UPDATE_TEAM: TypedDocumentNode<
	{ updateTeam: { id: string; name: string } },
	{ slug: string; id: string; input: TeamInput }
> = gql`
	mutation UpdateTeam($slug: String!, $id: ID!, $input: TeamInput!) {
		updateTeam(slug: $slug, id: $id, input: $input) {
			id
			name
		}
	}
`;

export const DELETE_TEAM: TypedDocumentNode<
	{ deleteTeam: boolean },
	{ slug: string; id: string }
> = gql`
	mutation DeleteTeam($slug: String!, $id: ID!) {
		deleteTeam(slug: $slug, id: $id)
	}
`;

export type ProfileTask = {
	id: string;
	name: string;
	status: string;
	priority: string;
	dueDate: string | null;
	projectId: string;
	projectTitle: string;
	projectColor: string | null;
};

export const MEMBER_PROFILE: TypedDocumentNode<
	{
		workspace: {
			id: string;
			memberProfile: {
				projects: {
					id: string;
					title: string;
					icon: string | null;
					color: string | null;
					status: string;
				}[];
				tasks: ProfileTask[];
			};
		} | null;
	},
	{ slug: string; memberId: string }
> = gql`
	query MemberProfile($slug: String!, $memberId: ID!) {
		workspace(slug: $slug) {
			id
			memberProfile(memberId: $memberId) {
				projects {
					id
					title
					icon
					color
					status
				}
				tasks {
					id
					name
					status
					priority
					dueDate
					projectId
					projectTitle
					projectColor
				}
			}
		}
	}
`;

export const WORKSPACE_PROJECTS: TypedDocumentNode<
	{
		workspace: {
			id: string;
			projects: {
				id: string;
				title: string;
				icon: string | null;
				color: string | null;
				status: string;
				teamId: string | null;
			}[];
		} | null;
	},
	{ slug: string }
> = gql`
	query WorkspaceProjects($slug: String!) {
		workspace(slug: $slug) {
			id
			projects {
				id
				title
				icon
				color
				status
				teamId
			}
		}
	}
`;

export type ProjectMember = {
	memberId: string;
	name: string;
	email: string;
	image: string | null;
	role: string;
	permission: import("../lib/permissions").ProjectRight;
	isLead: boolean;
	isMe: boolean;
};

export const PROJECT_SHARE: TypedDocumentNode<
	{
		workspace: {
			id: string;
			name: string;
			members: SettingsMember[];
			project: {
				id: string;
				title: string;
				access: string;
				myAccess: import("../lib/permissions").ProjectRight | null;
				members: ProjectMember[];
			} | null;
		} | null;
	},
	{ slug: string; projectId: string }
> = gql`
	query ProjectShare($slug: String!, $projectId: ID!) {
		workspace(slug: $slug) {
			id
			name
			members {
				id
				userId
				role
				name
				email
				image
				isMe
				title
				tz
			}
			project(id: $projectId) {
				id
				title
				access
				myAccess
				members {
					memberId
					name
					email
					image
					role
					permission
					isLead
					isMe
				}
			}
		}
	}
`;

export const SHARE_PROJECT: TypedDocumentNode<
	{ shareProject: boolean },
	{ slug: string; projectId: string; memberId: string; permission: string }
> = gql`
	mutation ShareProject(
		$slug: String!
		$projectId: ID!
		$memberId: ID!
		$permission: String!
	) {
		shareProject(
			slug: $slug
			projectId: $projectId
			memberId: $memberId
			permission: $permission
		)
	}
`;

export const UNSHARE_PROJECT: TypedDocumentNode<
	{ unshareProject: boolean },
	{ slug: string; projectId: string; memberId: string }
> = gql`
	mutation UnshareProject($slug: String!, $projectId: ID!, $memberId: ID!) {
		unshareProject(slug: $slug, projectId: $projectId, memberId: $memberId)
	}
`;

export const INVITE_TO_PROJECT: TypedDocumentNode<
	{ inviteToProject: boolean },
	{ slug: string; projectId: string; email: string; permission: string }
> = gql`
	mutation InviteToProject(
		$slug: String!
		$projectId: ID!
		$email: String!
		$permission: String!
	) {
		inviteToProject(
			slug: $slug
			projectId: $projectId
			email: $email
			permission: $permission
		)
	}
`;

export const SET_PROJECT_ACCESS: TypedDocumentNode<
	{ setProjectAccess: { id: string } },
	{ slug: string; projectId: string; access: string }
> = gql`
	mutation SetProjectAccess($slug: String!, $projectId: ID!, $access: String!) {
		setProjectAccess(slug: $slug, projectId: $projectId, access: $access) {
			id
		}
	}
`;

export type ProjectStats = {
	projectId: string;
	total: number;
	done: number;
	statusCounts: { status: string; count: number }[];
	memberIds: string[];
	lastActivityAt: string | null;
};

export type ProjectSummary = {
	id: string;
	/** offered in New project */
	isTemplate?: boolean;
	title: string;
	description: string | null;
	icon: string | null;
	color: string | null;
	status: string;
	key: string;
	isFavorite: boolean;
	access: string;
	myAccess: import("../lib/permissions").ProjectRight | null;
	leadId: string | null;
	teamId: string | null;
	startDate: string | null;
	dueDate: string | null;
};

const PROJECT_FIELDS = gql`
	fragment ProjectFields on Project {
		id
		title
		description
		icon
		color
		status
		key
		isFavorite
		access
		myAccess
		isTemplate
		leadId
		teamId
		startDate
		dueDate
	}
`;

const STATS_FIELDS = gql`
	fragment StatsFields on ProjectStats {
		projectId
		total
		done
		statusCounts {
			status
			count
		}
		memberIds
		lastActivityAt
	}
`;

/** Projects page: every visible project with its numbers, plus people and teams to show them. */
export const PROJECTS: TypedDocumentNode<
	{
		workspace: {
			id: string;
			role: string;
			settings: {
				permCreate: boolean;
				permGuests: boolean;
				capacity?: number;
				permOverrides?: Record<string, string[]>;
			};
			projects: ProjectSummary[];
			projectStats: ProjectStats[];
			members: SettingsMember[];
			teams: SettingsTeam[];
		} | null;
	},
	{ slug: string }
> = gql`
	${PROJECT_FIELDS}
	${STATS_FIELDS}
	query Projects($slug: String!) {
		workspace(slug: $slug) {
			id
			role
			settings
			projects {
				...ProjectFields
			}
			projectStats {
				...StatsFields
			}
			members {
				id
				userId
				role
				name
				email
				image
				isMe
				title
				tz
			}
			teams {
				id
				name
				color
				icon
				description
				memberCount
				projectCount
			}
		}
	}
`;

export type ProjectTask = {
	id: string;
	name: string;
	status: string;
	priority: string;
	dueDate: string | null;
};

export type SavedView = {
	id: string;
	name: string;
	type: "list" | "board" | "table";
	filters: import("../lib/view-engine").Filter[];
};

/** An invoice in Invloo made from this work (Invloo notes it over MCP). */
export type InvoiceLink = { number: string; url: string; status: string };

export type ProjectDetail = ProjectSummary & {
	githubRepo: string | null;
	invoiceLinks: InvoiceLink[];
	savedViews: SavedView[];
	milestones: { id: string; name: string; date: string }[];
	members: ProjectMember[];
	tasks: ProjectTask[];
};

/** One project page: the project, its numbers, and the people and teams it refers to. */
export const PROJECT_PAGE: TypedDocumentNode<
	{
		workspace: {
			id: string;
			role: string;
			project: ProjectDetail | null;
			projectStats: ProjectStats[];
			members: SettingsMember[];
			teams: SettingsTeam[];
		} | null;
	},
	{ slug: string; projectId: string }
> = gql`
	${PROJECT_FIELDS}
	${STATS_FIELDS}
	query ProjectPage($slug: String!, $projectId: ID!) {
		workspace(slug: $slug) {
			id
			role
			project(id: $projectId) {
				...ProjectFields
				githubRepo
				invoiceLinks {
					number
					url
					status
				}
				savedViews {
					id
					name
					type
					filters
				}
				milestones {
					id
					name
					date
				}
				members {
					memberId
					name
					email
					image
					role
					permission
					isLead
					isMe
				}
				tasks {
					id
					name
					status
					priority
					dueDate
				}
			}
			projectStats {
				...StatsFields
			}
			members {
				id
				userId
				role
				name
				email
				image
				isMe
				title
				tz
			}
			teams {
				id
				name
				color
				icon
				description
				memberCount
				projectCount
			}
		}
	}
`;

export type ProjectFormInput = {
	title: string;
	description?: string | null;
	icon: string;
	color: string;
	teamId?: string | null;
	leadId?: string | null;
	dueDate?: string | null;
	template?: string;
};

export const CREATE_PROJECT: TypedDocumentNode<
	{ createProject: { id: string; title: string } },
	{ slug: string; input: ProjectFormInput }
> = gql`
	mutation CreateProject($slug: String!, $input: ProjectInput!) {
		createProject(slug: $slug, input: $input) {
			id
			title
		}
	}
`;

export const UPDATE_PROJECT: TypedDocumentNode<
	{ updateProject: { id: string } },
	{
		slug: string;
		projectId: string;
		input: Partial<Omit<ProjectFormInput, "template">> & {
			status?: string;
			startDate?: string | null;
		};
	}
> = gql`
	mutation UpdateProject(
		$slug: String!
		$projectId: ID!
		$input: ProjectPatch!
	) {
		updateProject(slug: $slug, projectId: $projectId, input: $input) {
			id
		}
	}
`;

export const ADD_MILESTONE: TypedDocumentNode<
	{ addMilestone: { id: string } },
	{ slug: string; projectId: string; name: string; date: string }
> = gql`
	mutation AddMilestone(
		$slug: String!
		$projectId: ID!
		$name: String!
		$date: String!
	) {
		addMilestone(slug: $slug, projectId: $projectId, name: $name, date: $date) {
			id
		}
	}
`;

export const DELETE_MILESTONE: TypedDocumentNode<
	{ deleteMilestone: boolean },
	{ slug: string; projectId: string; id: string }
> = gql`
	mutation DeleteMilestone($slug: String!, $projectId: ID!, $id: ID!) {
		deleteMilestone(slug: $slug, projectId: $projectId, id: $id)
	}
`;

// ---- tasks ----

export type TaskItem = {
	id: string;
	key: string;
	number: number;
	name: string;
	status: string;
	priority: string;
	projectId: string;
	parentId: string | null;
	assigneeId: string | null;
	assigneeIds: string[];
	dueDate: string | null;
	startDate: string | null;
	labels: string[];
	estimate: string | null;
	recur: string | null;
	sortOrder: number;
	completedAt: string | null;
	archivedAt: string | null;
	createdAt: string;
	updatedAt: string;
	isFavorite: boolean;
	subtaskCount: number;
	subtaskDone: number;
	commentCount: number;
	attachmentCount: number;
	dependsOn: string[];
};

export const TASK_FIELDS = gql`
	fragment TaskFields on Task {
		id
		key
		number
		name
		status
		priority
		projectId
		parentId
		assigneeId
		assigneeIds
		dueDate
		startDate
		labels
		estimate
		recur
		sortOrder
		completedAt
		archivedAt
		createdAt
		updatedAt
		isFavorite
		subtaskCount
		subtaskDone
		commentCount
		attachmentCount
		dependsOn
	}
`;

/** Tasks for a view, plus the people and projects their rows refer to. */
export const TASKS: TypedDocumentNode<
	{
		workspace: {
			id: string;
			role: string;
			tasks: TaskItem[];
			members: SettingsMember[];
			projects: ProjectSummary[];
		} | null;
	},
	{ slug: string; projectId?: string | null; assigneeId?: string | null }
> = gql`
	${TASK_FIELDS}
	${PROJECT_FIELDS}
	query Tasks($slug: String!, $projectId: ID, $assigneeId: ID) {
		workspace(slug: $slug) {
			id
			role
			tasks(projectId: $projectId, assigneeId: $assigneeId) {
				...TaskFields
			}
			members {
				id
				userId
				role
				name
				email
				image
				isMe
				title
				tz
			}
			projects {
				...ProjectFields
			}
		}
	}
`;

export type TaskPatch = Partial<{
	title: string;
	description: string | null;
	status: string;
	priority: string;
	assigneeId: string | null;
	assigneeIds: string[];
	dueDate: string | null;
	startDate: string | null;
	labels: string[];
	estimate: string | null;
	recur: string | null;
	projectId: string;
	sortOrder: number;
}>;

export const CREATE_TASK: TypedDocumentNode<
	{ createTask: TaskItem },
	{
		slug: string;
		input: TaskPatch & {
			projectId: string;
			title: string;
			parentId?: string | null;
		};
	}
> = gql`
	${TASK_FIELDS}
	mutation CreateTask($slug: String!, $input: TaskInput!) {
		createTask(slug: $slug, input: $input) {
			...TaskFields
		}
	}
`;

export const UPDATE_TASK: TypedDocumentNode<
	{ updateTask: TaskItem },
	{ slug: string; id: string; patch: TaskPatch }
> = gql`
	${TASK_FIELDS}
	mutation UpdateTask($slug: String!, $id: ID!, $patch: TaskPatch!) {
		updateTask(slug: $slug, id: $id, patch: $patch) {
			...TaskFields
		}
	}
`;

export const BULK_UPDATE_TASKS: TypedDocumentNode<
	{ bulkUpdateTasks: number },
	{ slug: string; ids: string[]; patch: TaskPatch }
> = gql`
	mutation BulkUpdateTasks($slug: String!, $ids: [ID!]!, $patch: TaskPatch!) {
		bulkUpdateTasks(slug: $slug, ids: $ids, patch: $patch)
	}
`;

export const RESTORE_TASKS: TypedDocumentNode<
	{ restoreTasks: number },
	{ slug: string; ids: string[] }
> = gql`
	mutation RestoreTasks($slug: String!, $ids: [ID!]!) {
		restoreTasks(slug: $slug, ids: $ids)
	}
`;

export const DELETE_TASKS: TypedDocumentNode<
	{ deleteTasks: number },
	{ slug: string; ids: string[] }
> = gql`
	mutation DeleteTasks($slug: String!, $ids: [ID!]!) {
		deleteTasks(slug: $slug, ids: $ids)
	}
`;

export const OVERVIEW: TypedDocumentNode<
	{
		workspace: {
			id: string;
			name: string;
			invites: { id: string }[];
			projects: {
				id: string;
				title: string;
				color: string | null;
				milestones: { id: string; name: string; date: string }[];
			}[];
		} | null;
	},
	{ slug: string }
> = gql`
	query Overview($slug: String!) {
		workspace(slug: $slug) {
			id
			name
			invites {
				id
			}
			projects {
				id
				title
				color
				milestones {
					id
					name
					date
				}
			}
		}
	}
`;

export const ARCHIVE: TypedDocumentNode<
	{
		workspace: {
			id: string;
			role: string;
			tasks: Pick<
				TaskItem,
				"id" | "key" | "name" | "status" | "projectId" | "archivedAt"
			>[];
			projects: { id: string; title: string }[];
			archivedProjects: {
				id: string;
				title: string;
				icon: string | null;
				color: string | null;
				status: string;
				myAccess: import("../lib/permissions").ProjectRight | null;
				archivedAt: string | null;
			}[];
			projectStats: { projectId: string; total: number }[];
		} | null;
	},
	{ slug: string }
> = gql`
	query Archive($slug: String!) {
		workspace(slug: $slug) {
			id
			role
			tasks(includeArchived: true) {
				id
				key
				name
				status
				projectId
				archivedAt
			}
			projects {
				id
				title
			}
			archivedProjects {
				id
				title
				icon
				color
				status
				myAccess
				archivedAt
			}
			projectStats {
				projectId
				total
			}
		}
	}
`;

export const ARCHIVE_TASK: TypedDocumentNode<
	{ archiveTask: TaskItem },
	{ slug: string; id: string; archived: boolean }
> = gql`
	${TASK_FIELDS}
	mutation ArchiveTask($slug: String!, $id: ID!, $archived: Boolean!) {
		archiveTask(slug: $slug, id: $id, archived: $archived) {
			...TaskFields
		}
	}
`;

export const DUPLICATE_TASK: TypedDocumentNode<
	{ duplicateTask: TaskItem },
	{ slug: string; id: string }
> = gql`
	${TASK_FIELDS}
	mutation DuplicateTask($slug: String!, $id: ID!) {
		duplicateTask(slug: $slug, id: $id) {
			...TaskFields
		}
	}
`;

export const SET_DEPENDENCIES: TypedDocumentNode<
	{ setDependencies: TaskItem },
	{ slug: string; id: string; dependsOn: string[] }
> = gql`
	${TASK_FIELDS}
	mutation SetDependencies($slug: String!, $id: ID!, $dependsOn: [ID!]!) {
		setDependencies(slug: $slug, id: $id, dependsOn: $dependsOn) {
			...TaskFields
		}
	}
`;

export const TOGGLE_TASK_FAVORITE: TypedDocumentNode<
	{ toggleTaskFavorite: boolean },
	{ slug: string; id: string }
> = gql`
	mutation ToggleTaskFavorite($slug: String!, $id: ID!) {
		toggleTaskFavorite(slug: $slug, id: $id)
	}
`;

export type TaskComment = {
	id: string;
	text: string;
	createdAt: string;
	author: { id: string; name: string; image: string | null } | null;
	authorMemberId: string | null;
	isMine: boolean;
	reactions: { emoji: string; count: number; mine: boolean; names: string[] }[];
};

export type TaskAttachment = {
	id: string;
	projectId: string;
	taskId: string | null;
	taskKey: string | null;
	name: string;
	url: string;
	mime: string | null;
	size: number;
	uploadedBy: string | null;
	createdAt: string;
};

export type TaskDetail = TaskItem & {
	description: string | null;
	/** pull requests that mention this task (from a linked GitHub repo) */
	githubPrs: {
		repo: string;
		number: number;
		title: string;
		url: string;
		state: string;
	}[];
	invoiceLinks: InvoiceLink[];
	timeSpent: number;
	myTimerStartedAt: string | null;
	subtasks: TaskItem[];
	comments: TaskComment[];
	attachments: TaskAttachment[];
};

/** Everything the task drawer shows. */
export const TASK_DETAIL: TypedDocumentNode<
	{
		workspace: {
			id: string;
			role: string;
			task: TaskDetail | null;
			activity: ActivityItem[];
			members: SettingsMember[];
			projects: ProjectSummary[];
		} | null;
	},
	{ slug: string; id: string }
> = gql`
	${TASK_FIELDS}
	${PROJECT_FIELDS}
	query TaskDetail($slug: String!, $id: ID!) {
		workspace(slug: $slug) {
			id
			role
			task(id: $id) {
				...TaskFields
				description
				timeSpent
				myTimerStartedAt
				githubPrs {
					repo
					number
					title
					url
					state
				}
				invoiceLinks {
					number
					url
					status
				}
				subtasks {
					...TaskFields
				}
				comments {
					id
					text
					createdAt
					author {
						id
						name
						image
					}
					authorMemberId
					isMine
					reactions {
						emoji
						count
						mine
						names
					}
				}
				attachments {
					id
					projectId
					taskId
					taskKey
					name
					url
					mime
					size
					uploadedBy
					createdAt
				}
			}
			activity(taskId: $id) {
				id
				kind
				verb
				target
				extra
				via
				projectId
				taskId
				actor {
					id
					name
					image
				}
				createdAt
			}
			members {
				id
				userId
				role
				name
				email
				image
				isMe
				title
				tz
			}
			projects {
				...ProjectFields
			}
		}
	}
`;

export const ADD_COMMENT: TypedDocumentNode<
	{ addComment: TaskComment },
	{ slug: string; taskId: string; text: string }
> = gql`
	mutation AddComment($slug: String!, $taskId: ID!, $text: String!) {
		addComment(slug: $slug, taskId: $taskId, text: $text) {
			id
			text
			createdAt
			author {
				id
				name
				image
			}
			authorMemberId
			isMine
			reactions {
				emoji
				count
				mine
				names
			}
		}
	}
`;

export const DELETE_COMMENT: TypedDocumentNode<
	{ deleteComment: boolean },
	{ slug: string; id: string }
> = gql`
	mutation DeleteComment($slug: String!, $id: ID!) {
		deleteComment(slug: $slug, id: $id)
	}
`;

export const REACT_TO_COMMENT: TypedDocumentNode<
	{ reactToComment: { id: string } },
	{ slug: string; id: string; emoji: string }
> = gql`
	mutation ReactToComment($slug: String!, $id: ID!, $emoji: String!) {
		reactToComment(slug: $slug, id: $id, emoji: $emoji) {
			id
		}
	}
`;

export const ATTACHMENT_UPLOAD: TypedDocumentNode<
	{
		attachmentUpload: {
			url: string;
			apiKey: string;
			timestamp: number;
			signature: string;
			publicId: string;
			folder: string;
		};
	},
	{ slug: string; taskId?: string | null; projectId?: string | null }
> = gql`
	mutation AttachmentUpload($slug: String!, $taskId: ID, $projectId: ID) {
		attachmentUpload(slug: $slug, taskId: $taskId, projectId: $projectId) {
			url
			apiKey
			timestamp
			signature
			publicId
			folder
		}
	}
`;

export const ADD_ATTACHMENT: TypedDocumentNode<
	{ addAttachment: { id: string } },
	{
		slug: string;
		taskId?: string | null;
		projectId?: string | null;
		name: string;
		url: string;
		mime?: string | null;
		size: number;
	}
> = gql`
	mutation AddAttachment(
		$slug: String!
		$taskId: ID
		$projectId: ID
		$name: String!
		$url: String!
		$mime: String
		$size: Int!
	) {
		addAttachment(
			slug: $slug
			taskId: $taskId
			projectId: $projectId
			name: $name
			url: $url
			mime: $mime
			size: $size
		) {
			id
		}
	}
`;

export const REMOVE_ATTACHMENT: TypedDocumentNode<
	{ removeAttachment: boolean },
	{ slug: string; id: string }
> = gql`
	mutation RemoveAttachment($slug: String!, $id: ID!) {
		removeAttachment(slug: $slug, id: $id)
	}
`;

export const PROJECT_FILES: TypedDocumentNode<
	{
		workspace: {
			id: string;
			project: {
				id: string;
				myAccess: string | null;
				attachments: TaskAttachment[];
			} | null;
		} | null;
	},
	{ slug: string; projectId: string }
> = gql`
	query ProjectFiles($slug: String!, $projectId: ID!) {
		workspace(slug: $slug) {
			id
			project(id: $projectId) {
				id
				myAccess
				attachments {
					id
					projectId
					taskId
					taskKey
					name
					url
					mime
					size
					uploadedBy
					createdAt
				}
			}
		}
	}
`;

export const RENAME_ATTACHMENT: TypedDocumentNode<
	{ renameAttachment: { id: string; name: string } },
	{ slug: string; id: string; name: string }
> = gql`
	mutation RenameAttachment($slug: String!, $id: ID!, $name: String!) {
		renameAttachment(slug: $slug, id: $id, name: $name) {
			id
			name
		}
	}
`;

export const SAVE_VIEW: TypedDocumentNode<
	{ saveView: { id: string } },
	{
		slug: string;
		projectId: string;
		name: string;
		type: string;
		filters: unknown;
	}
> = gql`
	mutation SaveView(
		$slug: String!
		$projectId: ID!
		$name: String!
		$type: String!
		$filters: JSON!
	) {
		saveView(
			slug: $slug
			projectId: $projectId
			name: $name
			type: $type
			filters: $filters
		) {
			id
		}
	}
`;

export const RENAME_VIEW: TypedDocumentNode<
	{ renameView: { id: string } },
	{ slug: string; id: string; name: string }
> = gql`
	mutation RenameView($slug: String!, $id: ID!, $name: String!) {
		renameView(slug: $slug, id: $id, name: $name) {
			id
		}
	}
`;

export const DELETE_VIEW: TypedDocumentNode<
	{ deleteView: boolean },
	{ slug: string; id: string }
> = gql`
	mutation DeleteView($slug: String!, $id: ID!) {
		deleteView(slug: $slug, id: $id)
	}
`;

export const PROJECT_EXISTS: TypedDocumentNode<
	{
		workspace: {
			id: string;
			projectExists: boolean;
			projectDeleted: boolean;
		} | null;
	},
	{ slug: string; id: string }
> = gql`
	query ProjectExists($slug: String!, $id: ID!) {
		workspace(slug: $slug) {
			id
			projectExists(id: $id)
			projectDeleted(id: $id)
		}
	}
`;

export const START_TIMER: TypedDocumentNode<
	{ startTimer: boolean },
	{ slug: string; taskId: string; focusSeconds?: number | null }
> = gql`
	mutation StartTimer($slug: String!, $taskId: ID!, $focusSeconds: Int) {
		startTimer(slug: $slug, taskId: $taskId, focusSeconds: $focusSeconds)
	}
`;

export const STOP_TIMER: TypedDocumentNode<
	{ stopTimer: boolean },
	{ slug: string }
> = gql`
	mutation StopTimer($slug: String!) {
		stopTimer(slug: $slug)
	}
`;

export type RunningTimer = {
	taskId: string;
	taskName: string;
	projectId: string;
	startedAt: string;
	/** when a focus session ends on its own; null for a stopwatch */
	focusUntil: string | null;
};

/** The viewer's running timer (the focus widget, the tab title, the phone's notification). */
export const MY_TIMER: TypedDocumentNode<
	{ workspace: { id: string; myTimer: RunningTimer | null } | null },
	{ slug: string }
> = gql`
	query MyTimer($slug: String!) {
		workspace(slug: $slug) {
			id
			myTimer {
				taskId
				taskName
				projectId
				startedAt
				focusUntil
			}
		}
	}
`;

/** The viewer's streak (null while the workspace hasn't turned streaks on). */
export const MY_STREAK: TypedDocumentNode<
	{
		workspace: {
			id: string;
			myStreak: {
				days: number;
				activeToday: boolean;
				frozen: string[];
				freezeLeft: boolean;
				best: number;
				recent: string[];
			} | null;
		} | null;
	},
	{ slug: string; tz: string }
> = gql`
	query MyStreak($slug: String!, $tz: String!) {
		workspace(slug: $slug) {
			id
			myStreak(tz: $tz) {
				days
				activeToday
				frozen
				freezeLeft
				best
				recent
			}
		}
	}
`;

/** The viewer's focus sessions since `since` (their local midnight: today's focus). */
export const MY_FOCUS: TypedDocumentNode<
	{
		workspace: {
			id: string;
			myFocus: { seconds: number; sessions: number };
		} | null;
	},
	{ slug: string; since: string }
> = gql`
	query MyFocus($slug: String!, $since: String!) {
		workspace(slug: $slug) {
			id
			myFocus(since: $since) {
				seconds
				sessions
			}
		}
	}
`;

export const DELETE_AI_CONVERSATION: TypedDocumentNode<
	{ deleteAiConversation: boolean },
	{ slug: string; id: string }
> = gql`
	mutation DeleteAiConversation($slug: String!, $id: ID!) {
		deleteAiConversation(slug: $slug, id: $id)
	}
`;

export type AiKey = {
	provider: string;
	hint: string;
	model: string;
	active: boolean;
};
export type AiStatus = { keys: AiKey[]; used: number; limit: number };

const AI_STATUS_FIELDS = "keys { provider hint model active } used limit";

export const AI_STATUS: TypedDocumentNode<{ aiStatus: AiStatus }> = gql`
	query AiStatus {
		aiStatus { ${AI_STATUS_FIELDS} }
	}
`;

export const SET_AI_KEY: TypedDocumentNode<
	{ setAiKey: AiStatus },
	{ provider: string; key: string; model?: string | null }
> = gql`
	mutation SetAiKey($provider: String!, $key: String!, $model: String) {
		setAiKey(provider: $provider, key: $key, model: $model) { ${AI_STATUS_FIELDS} }
	}
`;

export const USE_AI_KEY: TypedDocumentNode<
	{ useAiKey: AiStatus },
	{ provider: string | null }
> = gql`
	mutation UseAiKey($provider: String) {
		useAiKey(provider: $provider) { ${AI_STATUS_FIELDS} }
	}
`;

export const SET_AI_MODEL: TypedDocumentNode<
	{ setAiModel: AiStatus },
	{ provider: string; model: string }
> = gql`
	mutation SetAiModel($provider: String!, $model: String!) {
		setAiModel(provider: $provider, model: $model) { ${AI_STATUS_FIELDS} }
	}
`;

export const REMOVE_AI_KEY: TypedDocumentNode<
	{ removeAiKey: AiStatus },
	{ provider: string }
> = gql`
	mutation RemoveAiKey($provider: String!) {
		removeAiKey(provider: $provider) { ${AI_STATUS_FIELDS} }
	}
`;

export const ACCOUNT_DELETION: TypedDocumentNode<{
	accountDeletion: { blockers: string[]; solo: string[] };
}> = gql`
	query AccountDeletion {
		accountDeletion {
			blockers
			solo
		}
	}
`;

export const DELETE_MY_ACCOUNT: TypedDocumentNode<
	{ deleteMyAccount: boolean },
	{ email: string }
> = gql`
	mutation DeleteMyAccount($email: String!) {
		deleteMyAccount(email: $email)
	}
`;

export const REALTIME_CONFIG: TypedDocumentNode<{
	realtime: { url: string; anonKey: string; private: boolean } | null;
}> = gql`
	query RealtimeConfig {
		realtime {
			url
			anonKey
			private
		}
	}
`;

/** Send feedback: a bug report, idea or anything else, to the support inbox (feedback.server.ts). */
export const SEND_FEEDBACK: TypedDocumentNode<
	{ sendFeedback: boolean },
	{
		kind: "bug" | "idea" | "other";
		message: string;
		slug: string;
		page: string;
		browser: string;
	}
> = gql`
	mutation SendFeedback(
		$kind: String!
		$message: String!
		$slug: String
		$page: String
		$browser: String
	) {
		sendFeedback(
			kind: $kind
			message: $message
			slug: $slug
			page: $page
			browser: $browser
		)
	}
`;

export type EarnedBadge = { id: string; earnedAt: string };

/** Checks for newly earned badges and returns all of yours (null while badges are off). */
export const MY_BADGES: TypedDocumentNode<
	{ workspace: { id: string; myBadges: EarnedBadge[] | null } | null },
	{ slug: string; tz: string }
> = gql`
	query MyBadges($slug: String!, $tz: String!) {
		workspace(slug: $slug) {
			id
			myBadges(tz: $tz) {
				id
				earnedAt
			}
		}
	}
`;

/** A member's badges, for their member page (null while badges are off). */
export const MEMBER_BADGES: TypedDocumentNode<
	{ workspace: { id: string; memberBadges: EarnedBadge[] | null } | null },
	{ slug: string; memberId: string }
> = gql`
	query MemberBadges($slug: String!, $memberId: ID!) {
		workspace(slug: $slug) {
			id
			memberBadges(memberId: $memberId) {
				id
				earnedAt
			}
		}
	}
`;

export type WeekRecap = {
	tasksDone: number;
	focusSeconds: number;
	focusSessions: number;
	streakDays: number | null;
	badges: string[] | null;
};

/** Your last seven days up to local midnight: the Monday "Your week" card. */
export const MY_WEEK: TypedDocumentNode<
	{ workspace: { id: string; myWeek: WeekRecap | null } | null },
	{ slug: string; tz: string }
> = gql`
	query MyWeek($slug: String!, $tz: String!) {
		workspace(slug: $slug) {
			id
			myWeek(tz: $tz) {
				tasksDone
				focusSeconds
				focusSessions
				streakDays
				badges
			}
		}
	}
`;

export type MemberLevel = {
	xp: number;
	level: number;
	from: number;
	to: number;
	coins: number;
	unlocks: string[];
};

/** A member's XP and level, for their member page (null while XP is off). */
export const MEMBER_XP: TypedDocumentNode<
	{ workspace: { id: string; memberXp: MemberLevel | null } | null },
	{ slug: string; memberId: string }
> = gql`
	query MemberXp($slug: String!, $memberId: ID!) {
		workspace(slug: $slug) {
			id
			memberXp(memberId: $memberId) {
				xp
				level
				from
				to
				coins
				unlocks
			}
		}
	}
`;

/** Buys a look (lib/xp SHOP_ACCENTS or SHOP_LOOKS) with the viewer's coins. */
export const UNLOCK_LOOK: TypedDocumentNode<
	{ unlockLook: MemberLevel },
	{ slug: string; item: string }
> = gql`
	mutation UnlockLook($slug: String!, $item: String!) {
		unlockLook(slug: $slug, item: $item) {
			xp
			level
			from
			to
			coins
			unlocks
		}
	}
`;

/** This week's team quest (null while the workspace has none). */
export const TEAM_QUEST: TypedDocumentNode<
	{
		workspace: {
			id: string;
			quest: { goal: number; done: number } | null;
		} | null;
	},
	{ slug: string }
> = gql`
	query TeamQuest($slug: String!) {
		workspace(slug: $slug) {
			id
			quest {
				goal
				done
			}
		}
	}
`;

// ---- automations (ZAD-158) ----

type AutomationRow = {
	id: string;
	trigger: string;
	triggerValue: string;
	action: string;
	actionValue: string;
};

export const PROJECT_AUTOMATIONS: TypedDocumentNode<
	{
		workspace: {
			id: string;
			members: { id: string; name: string }[];
			project: { id: string; automations: AutomationRow[] } | null;
		} | null;
	},
	ProjectVars
> = gql`
	query ProjectAutomations($slug: String!, $projectId: ID!) {
		workspace(slug: $slug) {
			id
			members {
				id
				name
			}
			project(id: $projectId) {
				id
				automations {
					id
					trigger
					triggerValue
					action
					actionValue
				}
			}
		}
	}
`;

export const SET_PROJECT_AUTOMATIONS: TypedDocumentNode<
	{
		setProjectAutomations: { id: string; automations: AutomationRow[] };
	},
	ProjectVars & {
		automations: (Omit<AutomationRow, "id"> & { id?: string })[];
	}
> = gql`
	mutation SetProjectAutomations(
		$slug: String!
		$projectId: ID!
		$automations: [AutomationInput!]!
	) {
		setProjectAutomations(
			slug: $slug
			projectId: $projectId
			automations: $automations
		) {
			id
			automations {
				id
				trigger
				triggerValue
				action
				actionValue
			}
		}
	}
`;

// ---- task templates (ZAD-166) ----

export type TaskTemplate = {
	id: string;
	name: string;
	title: string;
	priority: string;
	labels: string[];
	subtasks: string[];
	canDelete: boolean;
};

export const TASK_TEMPLATES: TypedDocumentNode<
	{ workspace: { id: string; taskTemplates: TaskTemplate[] } | null },
	{ slug: string }
> = gql`
	query TaskTemplates($slug: String!) {
		workspace(slug: $slug) {
			id
			taskTemplates {
				id
				name
				title
				priority
				labels
				subtasks
				canDelete
			}
		}
	}
`;

export const SAVE_TASK_TEMPLATE: TypedDocumentNode<
	{ saveTaskTemplate: TaskTemplate },
	{ slug: string; taskId: string; name: string }
> = gql`
	mutation SaveTaskTemplate($slug: String!, $taskId: ID!, $name: String!) {
		saveTaskTemplate(slug: $slug, taskId: $taskId, name: $name) {
			id
			name
			title
			priority
			labels
			subtasks
			canDelete
		}
	}
`;

export const DELETE_TASK_TEMPLATE: TypedDocumentNode<
	{ deleteTaskTemplate: boolean },
	{ slug: string; id: string }
> = gql`
	mutation DeleteTaskTemplate($slug: String!, $id: ID!) {
		deleteTaskTemplate(slug: $slug, id: $id)
	}
`;
