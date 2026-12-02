import * as WebBrowser from "expo-web-browser";
import { SITE_URL } from "./config";

/** A part of Zadaci the app doesn't have yet, on the website. */
export const openOnWebsite = (path: string) =>
	WebBrowser.openBrowserAsync(`${SITE_URL}${path}`);
