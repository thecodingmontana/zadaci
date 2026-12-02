import Constants from "expo-constants";

const extra = Constants.expoConfig?.extra as
	| { siteUrl?: string; googleWebClientId?: string }
	| undefined;

/** The website: its /api/auth reaches the API, so accounts and sessions are the same as there. */
export const SITE_URL = extra?.siteUrl ?? "https://zadaci.vercel.app";
/** The website's Google client: native Google sign-in asks for a token meant for it. */
export const GOOGLE_WEB_CLIENT_ID = extra?.googleWebClientId;
