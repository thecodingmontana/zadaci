import { env } from "#/env";

/** Where the server reaches the API (the browser uses /api, proxied to the same place). Its own
 * file, imported only from server code, so the env check (and zod) stays out of the browser. */
export const apiUrl = () => env.API_URL.replace(/\/$/, "");
