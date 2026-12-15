// named imports only: re-exporting the whole namespace kept replay and feedback (~180KB) in the bundle
import { captureException, init } from "@sentry/react";

// Browser crashes go to Sentry (project zadaci-web), from the deployed site only. Loaded after
// the page starts (routes/__root.tsx), so it never slows the first paint. The DSN isn't a secret.
init({
	dsn: "https://86e47771cece0e2b7ed87c4f907e0cff@o4512565982461952.ingest.de.sentry.io/4512566047342672",
	enabled: import.meta.env.PROD,
	environment:
		location.hostname === "zadaci.vercel.app" ? "production" : "preview",
	// what failed and where, nothing more: no cookies, headers, query strings or local variables
	dataCollection: {
		userInfo: false,
		cookies: false,
		httpHeaders: false,
		httpBodies: [],
		urlQueryParams: false,
		stackFrameVariables: false,
	},
});

export { captureException };
