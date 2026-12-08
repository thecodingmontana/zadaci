import * as Sentry from "@sentry/react-native";
import { SENTRY_DSN } from "./config";

// Crashes and errors go to Sentry (project zadaci-mobile), with the screen they happened on, the
// app version and the phone. Imported first by the root layout, so it's on before anything draws.
Sentry.init({
	dsn: SENTRY_DSN,
	// a development build reports nothing
	enabled: !__DEV__,
	environment: __DEV__ ? "development" : "production",
	// the account id only (see trackUser), never names, emails or IP addresses
	sendDefaultPii: false,
	// screen changes and slow screens, sampled
	tracesSampleRate: __DEV__ ? 1.0 : 0.1,
	enableLogs: true,
	integrations: [
		Sentry.expoRouterIntegration(),
		// a replay of the moments before an error; text and images are masked by default
		Sentry.mobileReplayIntegration(),
	],
	replaysSessionSampleRate: 0,
	replaysOnErrorSampleRate: 1.0,
});

export { Sentry };
