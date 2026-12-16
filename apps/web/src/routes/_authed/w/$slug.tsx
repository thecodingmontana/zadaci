import { FocusWidget } from "#/components/shell/focus-widget";
import { search, str, type Search } from "#/lib/search";
import { useMutation, useQuery, useSuspenseQuery } from "@apollo/client/react";
import {
	createFileRoute,
	notFound,
	Outlet,
	useRouter,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
	AssistantProvider,
	useAssistant,
} from "#/components/ai/assistant-context";
import { AppSidebar, SidebarSkeleton } from "#/components/shell/app-sidebar";
import { CommandMenuProvider } from "#/components/shell/command-menu";
import { LiveUpdates } from "#/components/shell/live-updates";
import { ShellProvider, useShell } from "#/components/shell/shell-state";
import { BottomNav, Topbar } from "#/components/shell/topbar";
import { NewTaskProvider } from "#/components/tasks/new-task";
import { DataTips, TooltipProvider } from "#/components/ui/tooltip";
import {
	APPEARANCE,
	NOTIFICATION_COUNTS,
	SHELL,
	UPDATE_PREFERENCES,
} from "@zadaci/shared/graphql/operations";
import { assistantThread } from "@zadaci/shared/lib/ai/prompt";
import { useChatDock } from "#/lib/chat-dock";
import { can } from "@zadaci/shared/lib/permissions";
import { reloadOnEnter } from "#/lib/routing";
import {
	type Appearance,
	setAppearance,
	useAppearance,
} from "#/lib/appearance";
import { getSidebarOpen } from "#/lib/session";
import { cn } from "@zadaci/shared/lib/utils";

// The task drawer and Zad's panel load the first time they open, so a page (on a phone above
// all) doesn't download and run them before its menu and search work.
const TaskDrawer = lazy(() =>
	import("#/components/tasks/drawer").then((m) => ({ default: m.TaskDrawer })),
);
const AssistantPanel = lazy(() =>
	import("#/components/ai/assistant-panel").then((m) => ({
		default: m.AssistantPanel,
	})),
);
// a project's or task's chat, over the page (openChatDock)
const ChatDock = lazy(() =>
	import("#/components/chat/chat-dock").then((m) => ({ default: m.ChatDock })),
);

const searchParams = search((s: Search) => ({ task: str(s.task) }));

export const Route = createFileRoute("/_authed/w/$slug")({
	// ?task=<id> opens the task drawer over any workspace page
	validateSearch: searchParams,
	shouldReload: reloadOnEnter,
	loader: async ({ context, params }) => {
		const [{ data }, sidebarOpen] = await Promise.all([
			context.apolloClient.query({
				query: SHELL,
				variables: { slug: params.slug },
			}),
			getSidebarOpen(),
		]);
		if (!data?.workspace) throw notFound();
		return { sidebarOpen, workspaceName: data.workspace.name };
	},
	head: ({ loaderData }) => ({
		meta: [{ title: loaderData?.workspaceName ?? "Workspace" }],
	}),
	// opening a workspace: draw the sidebar right away while its projects load
	pendingComponent: ShellSkeleton,
	pendingMs: 150,
	pendingMinMs: 200,
	component: WorkspaceShell,
});

function ShellSkeleton() {
	const { slug } = Route.useParams();
	const { user } = Route.useRouteContext();
	// only shown during in-app navigation, so the cookie is readable here
	const open =
		typeof document === "undefined" ||
		!document.cookie.includes("sidebar_state=false");
	return (
		<ShellProvider defaultCollapsed={!open}>
			<TooltipProvider delayDuration={200}>
				<div className={cn("shell h-dvh", !open && "collapsed")}>
					<SidebarSkeleton slug={slug} user={user} />
					<main className="main" id="main" />
				</div>
			</TooltipProvider>
		</ShellProvider>
	);
}

function WorkspaceShell() {
	const { sidebarOpen } = Route.useLoaderData();
	return (
		<ShellProvider defaultCollapsed={!sidebarOpen}>
			<AssistantProvider>
				<ShellLayout />
			</AssistantProvider>
		</ShellProvider>
	);
}

// Layout ported from the reference app's renderShell (shell.js).
function ShellLayout() {
	const { slug } = Route.useParams();
	const { user } = Route.useRouteContext();
	const { collapsed, mnav, setMnav } = useShell();
	const assistant = useAssistant();
	const { data } = useSuspenseQuery(SHELL, { variables: { slug } });
	const { task } = Route.useSearch();
	const router = useRouter();
	const setTask = (id: string | undefined) =>
		router.navigate({
			to: ".",
			search: ((prev: Record<string, unknown>) => ({
				...prev,
				task: id,
			})) as never,
		});
	// One poller for the sidebar, bell and bottom-nav badges; reading marks them refetch it too.
	const counts = useQuery(NOTIFICATION_COUNTS, {
		variables: { slug },
		pollInterval: 60_000,
		// not while the tab is in the background (live updates catch it up when it's shown)
		skipPollAttempt: () => document.visibilityState === "hidden",
	}).data?.workspace;
	const unread = {
		all: counts?.unreadNotifications ?? 0,
		inbox: counts?.unreadInbox ?? 0,
		myTasks: counts?.myOpenTasks ?? 0,
		archive: counts?.archivedCount ?? 0,
	};
	// closed drawers stay a moment to slide out
	const drawerTask = useLeaving(task ?? null);
	const panel = useLeaving(assistant.open || null);
	const dock = useLeaving(useChatDock());
	const workspace = data.workspace;
	if (!workspace) return null;

	return (
		<TooltipProvider delayDuration={200}>
			<NewTaskProvider slug={slug}>
				<CommandMenuProvider
					slug={slug}
					workspaces={data.workspaces}
					projects={workspace.projects}
				>
					<a href="#main-content" className="skip">
						Skip to content
					</a>
					<div
						className={cn(
							"shell h-dvh",
							collapsed && "collapsed",
							mnav && "mnav",
						)}
					>
						<AppSidebar
							workspace={workspace}
							workspaces={data.workspaces}
							projects={workspace.projects}
							teams={workspace.teams}
							user={user}
							unread={unread}
						/>
						{mnav && (
							<div
								className="side-scrim"
								onClick={() => setMnav(false)}
								aria-hidden="true"
							/>
						)}
						<main className="main" id="main">
							<Topbar
								slug={slug}
								projects={workspace.projects}
								teams={workspace.teams}
								user={user}
								unread={unread.all}
								canCreateProjects={can(
									workspace.role,
									"createProjects",
									workspace.settings,
								)}
							/>
							<div className="content" id="main-content" tabIndex={-1}>
								<Outlet />
							</div>
							<FocusWidget slug={slug} />
							{drawerTask.shown && (
								<Suspense fallback={null}>
									<TaskDrawer
										key={drawerTask.shown}
										slug={slug}
										taskId={drawerTask.shown}
										leaving={drawerTask.leaving}
										onClose={() => setTask(undefined)}
										onOpen={(id) => setTask(id)}
									/>
								</Suspense>
							)}
						</main>
						{panel.shown && (
							<Suspense fallback={null}>
								<AssistantPanel
									slug={slug}
									leaving={panel.leaving}
									threadId={assistantThread(workspace.id, user.id)}
								/>
							</Suspense>
						)}
						{dock.shown && (
							<Suspense fallback={null}>
								<ChatDock
									slug={slug}
									target={dock.shown}
									leaving={dock.leaving}
								/>
							</Suspense>
						)}
						<BottomNav slug={slug} unread={unread.inbox} />
					</div>
				</CommandMenuProvider>
			</NewTaskProvider>
			<DataTips />
			<SyncTimeZone />
			<SyncAppearance />
			<LiveUpdates
				workspaceId={workspace.id}
				memberId={workspace.memberId ?? undefined}
			/>
		</TooltipProvider>
	);
}

/** The last value for a short while after it goes away, so a closing drawer can animate out. */
function useLeaving<T>(value: T | null, ms = 200) {
	const [shown, setShown] = useState(value);
	if (value !== null && value !== shown) setShown(value);
	useEffect(() => {
		if (value !== null) return;
		const id = setTimeout(() => setShown(null), ms);
		return () => clearTimeout(id);
	}, [value, ms]);
	return {
		shown: value ?? shown,
		leaving: value === null && shown !== null,
	};
}

/**
 * Theme and accent follow the account, so the app and every browser look alike: the saved ones
 * are taken on arrival (or this browser's saved, if the account has none), then changes go back.
 */
function SyncAppearance() {
	const { data } = useQuery(APPEARANCE, { fetchPolicy: "network-only" });
	const [save] = useMutation(UPDATE_PREFERENCES);
	const { theme, accent } = useAppearance();
	const last = useRef<string | null>(null);
	const saved = data?.me?.preferences;
	useEffect(() => {
		if (!saved) return;
		if (last.current === null) {
			const next = {
				theme: (saved.theme ?? theme) as Appearance["theme"],
				accent: saved.accent ?? accent,
			};
			last.current = `${next.theme}/${next.accent}`;
			if (next.theme !== theme || next.accent !== accent) setAppearance(next);
			if (!saved.theme || !saved.accent)
				save({ variables: { patch: next } }).catch(() => {});
			return;
		}
		const key = `${theme}/${accent}`;
		if (key === last.current) return;
		last.current = key;
		save({ variables: { patch: { theme, accent } } }).catch(() => {});
	}, [saved, theme, accent, save]);
	return null;
}

/** Saves this browser's time zone once per change, so emails on "Automatic" arrive on local time. */
function SyncTimeZone() {
	const [save] = useMutation(UPDATE_PREFERENCES);
	useEffect(() => {
		const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		let saved: string | null = null;
		try {
			saved = localStorage.getItem("zadaci-tz");
		} catch {}
		if (!zone || saved === zone) return;
		save({ variables: { patch: { autoTz: zone } } })
			.then(() => {
				try {
					localStorage.setItem("zadaci-tz", zone);
				} catch {}
			})
			.catch(() => {});
	}, [save]);
	return null;
}
