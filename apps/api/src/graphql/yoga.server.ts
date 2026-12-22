import { GraphQLError } from "graphql";
import {
	createSchema,
	createYoga,
	type Plugin,
	useErrorHandler,
} from "graphql-yoga";
import { requestLimits } from "./limits";
import { auth } from "../lib/auth";
import { log, requestLog } from "../evlog";
import { announceChange, mutationSlugs } from "../lib/realtime.server";
import { tabFrom } from "@zadaci/shared/lib/tab";
import { activityResolvers, activityTypeDefs } from "./activity.server";
import { aiResolvers, aiTypeDefs } from "./ai.server";
import { bookmarksResolvers, bookmarksTypeDefs } from "./bookmarks.server";
import { chatResolvers, chatTypeDefs } from "./chat.server";
import { feedbackResolvers, feedbackTypeDefs } from "./feedback.server";
import { githubResolvers, githubTypeDefs } from "./github.server";
import { invlooResolvers, invlooTypeDefs } from "./invloo.server";
import {
	invoiceLinkResolvers,
	invoiceLinkTypeDefs,
} from "./invoice-links.server";
import { membersResolvers, membersTypeDefs } from "./members.server";
import { notesResolvers, notesTypeDefs } from "./notes.server";
import {
	projectDetailsResolvers,
	projectDetailsTypeDefs,
} from "./project-details.server";
import { projectsResolvers, projectsTypeDefs } from "./projects.server";
import { pushResolvers, pushTypeDefs } from "./push.server";
import {
	taskTemplatesResolvers,
	taskTemplatesTypeDefs,
} from "./task-templates.server";
import { type GraphQLContext, resolvers, typeDefs } from "./schema.server";
import { sessionResolvers, sessionTypeDefs } from "./session.server";
import { settingsResolvers, settingsTypeDefs } from "./settings.server";
import { shareResolvers, shareTypeDefs } from "./share.server";
import { sharingResolvers, sharingTypeDefs } from "./sharing.server";
import { taskExtrasResolvers, taskExtrasTypeDefs } from "./task-extras.server";
import { tasksResolvers, tasksTypeDefs } from "./tasks.server";
import { labelsResolvers, labelsTypeDefs } from "./labels.server";
import { teamsResolvers, teamsTypeDefs } from "./teams.server";
import { unsplashResolvers, unsplashTypeDefs } from "./unsplash.server";
import { env } from "../env";
import { reportCrash } from "../lib/sentry.server";

/**
 * How much one request may ask for, so a single query can't flood the database (e.g. the
 * same list repeated under hundreds of aliases). Every operation the app sends fits;
 * tests/graphql-limits.test.ts checks that.
 */
export const LIMITS = { aliases: 15, depth: 12, cost: 5000 };

export const schema = createSchema<GraphQLContext>({
	typeDefs: [
		typeDefs,
		settingsTypeDefs,
		projectsTypeDefs,
		activityTypeDefs,
		membersTypeDefs,
		teamsTypeDefs,
		sharingTypeDefs,
		projectDetailsTypeDefs,
		tasksTypeDefs,
		labelsTypeDefs,
		taskExtrasTypeDefs,
		notesTypeDefs,
		unsplashTypeDefs,
		bookmarksTypeDefs,
		pushTypeDefs,
		taskTemplatesTypeDefs,
		shareTypeDefs,
		aiTypeDefs,
		chatTypeDefs,
		githubTypeDefs,
		invlooTypeDefs,
		invoiceLinkTypeDefs,
		feedbackTypeDefs,
		sessionTypeDefs,
	],
	resolvers: [
		resolvers,
		settingsResolvers,
		projectsResolvers,
		activityResolvers,
		membersResolvers,
		teamsResolvers,
		sharingResolvers,
		projectDetailsResolvers,
		tasksResolvers,
		labelsResolvers,
		taskExtrasResolvers,
		notesResolvers,
		unsplashResolvers,
		bookmarksResolvers,
		pushResolvers,
		taskTemplatesResolvers,
		shareResolvers,
		aiResolvers,
		chatResolvers,
		githubResolvers,
		invlooResolvers,
		invoiceLinkResolvers,
		feedbackResolvers,
		sessionResolvers,
	],
});

/** A bug rather than an expected refusal: anything not thrown on purpose as a GraphQLError. */
export const isUnexpected = (error: GraphQLError) =>
	!!error.originalError && !(error.originalError instanceof GraphQLError);

// aliases, depth and cost, checked before anything runs (graphql/limits)
const limitRequests: Plugin = {
	onValidate({ addValidationRule }) {
		addValidationRule(requestLimits(LIMITS));
	},
};

// which operation a request ran, on its log event (every request is POST /api/graphql)
const logOperation: Plugin = {
	onExecute({ args }) {
		requestLog()?.set({
			graphql: { operation: args.operationName ?? "anonymous" },
		});
	},
};

// a change that went through: tell everyone with that workspace open to refresh
const announceChanges: Plugin = {
	onExecute({ args }) {
		const slugs = mutationSlugs(
			args.document,
			args.variableValues as Record<string, unknown> | undefined,
			args.operationName,
		);
		if (!slugs.length) return;
		return {
			onExecuteDone({ result }) {
				if ("errors" in result && result.errors?.length) return;
				const tab = (args.contextValue as unknown as GraphQLContext).tab;
				for (const slug of slugs) announceChange(slug, tab);
			},
		};
	},
};

// Better Auth slides an active session's expiry forward with a new cookie: pass it to the browser
const refreshedCookies = new WeakMap<Request, string[]>();
const passCookies: Plugin = {
	onResponse({ request, response }) {
		for (const cookie of refreshedCookies.get(request) ?? [])
			response.headers.append("set-cookie", cookie);
	},
};

export const yoga = createYoga<object, GraphQLContext>({
	schema,
	// Yoga 6 logs every request at "info": keep the logs to problems (crashes still log below)
	logging: "warn",
	// crashes reach the browser as "Unexpected error." (logged below with the details); said
	// here, not left to Yoga's default, so an upgrade can't quietly change it
	maskedErrors: true,
	// same-origin only: Yoga's default CORS answers any site (with cookies), which nothing here needs
	cors: false,
	plugins: [
		limitRequests,
		// unexpected errors reach Vercel's logs; "forbidden", "not found" and bad input don't
		// oxlint-disable-next-line react/rules-of-hooks -- a Yoga plugin factory, not a React hook
		useErrorHandler(({ errors }) => {
			for (const error of errors)
				if (error instanceof GraphQLError && isUnexpected(error)) {
					const path = error.path?.join(".") ?? "request";
					const crash = error.originalError ?? error;
					reportCrash(crash, { graphql: path });
					// on the request's own event when there is one, so it carries the user and query
					const event = requestLog();
					if (event) event.error(crash, { graphql: { path } });
					else
						log.error({
							graphql: { path },
							error: crash.stack ?? crash.message,
						});
				}
		}),
		announceChanges,
		passCookies,
		logOperation,
	],
	graphqlEndpoint: "/api/graphql",
	graphiql: env.NODE_ENV !== "production",
	fetchAPI: { Response },
	context: async ({ request }) => {
		const { headers, response: session } = await auth.api.getSession({
			headers: request.headers,
			returnHeaders: true,
		});
		refreshedCookies.set(request, headers.getSetCookie());
		// who asked, on this request's event (the id only: no names or emails in logs)
		if (session) requestLog()?.set({ user: { id: session.user.id } });
		return {
			user: session?.user ?? null,
			signedInAt: session ? new Date(session.session.createdAt) : undefined,
			tab: tabFrom(request.headers.get("x-tab")),
		};
	},
});
