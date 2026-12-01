import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceTasks } from "#/components/tasks/workspace-tasks";
import { TASKS } from "@zadaci/shared/graphql/operations";
import { reloadOnEnter } from "#/lib/routing";
import { wsTitle } from "@zadaci/shared/lib/seo";

export const Route = createFileRoute("/_authed/w/$slug/timeline")({
	shouldReload: reloadOnEnter,
	// start loading without waiting, so the page opens at once with a skeleton
	loader: ({ context, params }) => {
		context.apolloClient
			.query({ query: TASKS, variables: { slug: params.slug } })
			.catch(() => {});
	},
	head: ({ matches }) => ({ meta: [{ title: wsTitle(matches, "Timeline") }] }),
	component: Page,
});

function Page() {
	const { slug } = Route.useParams();
	return <WorkspaceTasks slug={slug} kind="timeline" />;
}
