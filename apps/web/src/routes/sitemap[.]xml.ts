import { createFileRoute } from "@tanstack/react-router";
import { CHANGES } from "@zadaci/shared/lib/changelog.generated";
import { SITE_URL } from "@zadaci/shared/lib/seo";

// lastmod is the hint search engines use; the landing page changes with each release
const SHIPPED = CHANGES[0]?.date;
// the "updated" date on /terms and /privacy
const LEGAL = "2026-11-10";

// The public pages; everything else sits behind sign-in.
const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE_URL}/</loc><lastmod>${SHIPPED}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>
  <url><loc>${SITE_URL}/terms</loc><lastmod>${LEGAL}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>
  <url><loc>${SITE_URL}/privacy</loc><lastmod>${LEGAL}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>
  <url><loc>${SITE_URL}/changelog</loc><lastmod>${SHIPPED}</lastmod><changefreq>weekly</changefreq><priority>0.5</priority></url>
</urlset>
`;

export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: () =>
				new Response(SITEMAP, {
					headers: { "content-type": "application/xml; charset=utf-8" },
				}),
		},
	},
});
