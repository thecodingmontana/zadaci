// Vite fills import.meta.env in the web app (vite/client declares it there); on the server
// it's absent, so it's optional here. Included by the shared and API tsconfigs only.
interface ImportMeta {
	readonly env?: { readonly VITE_SITE_URL?: string };
}
