import type { Handlers } from "../handler";

// Tells Android that zadaci.vercel.app links (invites) open in the app, and that the app may use
// the passkeys saved for the website. The fingerprint is the
// SHA-256 of the APK's release signing certificate; it changes only if the signing key does.
/** /.well-known/assetlinks.json */
export const handlers = {
	GET: () =>
		Response.json(
			[
				{
					relation: [
						"delegate_permission/common.handle_all_urls",
						"delegate_permission/common.get_login_creds",
					],
					target: {
						namespace: "android_app",
						package_name: "zadaci.thecodingmontana.app",
						sha256_cert_fingerprints: [
							"E7:54:E3:86:5A:B9:8B:C1:13:6B:BC:54:7F:06:47:82:AE:CB:69:14:00:F9:86:9D:6F:A9:2A:9F:0F:6F:B7:10",
						],
					},
				},
			],
			{ headers: { "cache-control": "public, max-age=3600" } },
		),
} satisfies Handlers;
