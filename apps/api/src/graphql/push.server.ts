import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, tables } from "@zadaci/db";
import { FCM_PREFIX } from "../lib/fcm.server";
import { pushPublicKey, sendPushes } from "../lib/push.server";
import { takeAllowance } from "../lib/rate-limit.server";
import { SITE_URL } from "@zadaci/shared/lib/seo";
import { badInput, type GraphQLContext, requireUser } from "./schema.server";

// Settings → Push: turn push notifications on or off for this browser or phone.

export const pushTypeDefs = /* GraphQL */ `
	extend type Query {
		"the server's public push key, or null when push isn't set up"
		pushPublicKey: String
	}

	extend type Mutation {
		"remembers this device so notifications reach it"
		subscribePush(endpoint: String!, p256dh: String!, auth: String!): Boolean!
		unsubscribePush(endpoint: String!): Boolean!
		"sends a test notification to all of your devices; returns how many got it"
		testPush: Int!
		"remembers this phone (its Firebase token) so notifications reach the app"
		registerAppPush(token: String!): Boolean!
		unregisterAppPush(token: String!): Boolean!
	}
`;

// a Firebase registration token: letters, digits and a few separators, never an address
const appToken = z
	.string()
	.min(20)
	.max(4096)
	.regex(/^[\w:.-]+$/);

const subscription = z.object({
	// only the browsers' own push services: the server posts to this address, so it can't be
	// pointed at another host (Chrome/Edge/Opera, Firefox, Windows, Safari)
	endpoint: z
		.url({
			protocol: /^https$/,
			hostname:
				/(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/,
		})
		.max(1000),
	p256dh: z.string().min(1).max(200),
	auth: z.string().min(1).max(100),
});

export const pushResolvers = {
	Query: {
		pushPublicKey: (_: unknown, __: unknown, ctx: GraphQLContext) => {
			requireUser(ctx);
			return pushPublicKey();
		},
	},
	Mutation: {
		subscribePush: async (_: unknown, args: unknown, ctx: GraphQLContext) => {
			const user = requireUser(ctx);
			const parsed = subscription.safeParse(args);
			if (!parsed.success) badInput("That isn't a valid push subscription");
			const sub = parsed.data;
			// the same browser signing into another account moves over to it
			await db
				.insert(tables.push_subscription)
				.values({ user_id: user.id, ...sub })
				.onConflictDoUpdate({
					target: tables.push_subscription.endpoint,
					set: { user_id: user.id, p256dh: sub.p256dh, auth: sub.auth },
				});
			return true;
		},
		unsubscribePush: async (
			_: unknown,
			args: { endpoint: string },
			ctx: GraphQLContext,
		) => {
			const user = requireUser(ctx);
			await db
				.delete(tables.push_subscription)
				.where(
					and(
						eq(tables.push_subscription.endpoint, args.endpoint),
						eq(tables.push_subscription.user_id, user.id),
					),
				);
			return true;
		},
		registerAppPush: async (
			_: unknown,
			args: { token: unknown },
			ctx: GraphQLContext,
		) => {
			const user = requireUser(ctx);
			const parsed = appToken.safeParse(args.token);
			if (!parsed.success) badInput("That isn't a valid device token");
			const endpoint = FCM_PREFIX + parsed.data;
			// the same phone signing into another account moves over to it
			await db
				.insert(tables.push_subscription)
				.values({ user_id: user.id, endpoint, p256dh: "", auth: "" })
				.onConflictDoUpdate({
					target: tables.push_subscription.endpoint,
					set: { user_id: user.id },
				});
			return true;
		},
		unregisterAppPush: async (
			_: unknown,
			args: { token: string },
			ctx: GraphQLContext,
		) => {
			const user = requireUser(ctx);
			await db
				.delete(tables.push_subscription)
				.where(
					and(
						eq(tables.push_subscription.endpoint, FCM_PREFIX + args.token),
						eq(tables.push_subscription.user_id, user.id),
					),
				);
			return true;
		},
		testPush: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
			const user = requireUser(ctx);
			if (!(await takeAllowance(`test-push:${user.id}`, 1, 5, 60 * 60 * 1000)))
				badInput("That's 5 test notifications this hour. Try again later.");
			return sendPushes([
				{
					userId: user.id,
					title: "Push notifications are on",
					body: "This is how Zadaci will reach you.",
					url: SITE_URL,
					tag: "test",
				},
			]);
		},
	},
};
