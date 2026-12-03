// first match wins: Edge, Opera and the rest also say "Chrome", and Chrome also says "Safari"
const BROWSERS: [RegExp, string, string][] = [
	[/Edg(e|A|iOS)?\//, "Edge", "icon-[logos--microsoft-edge]"],
	[/OPR\/|Opera/, "Opera", "icon-[logos--opera]"],
	[/Vivaldi\//, "Vivaldi", "icon-[logos--vivaldi-icon]"],
	[/SamsungBrowser\//, "Samsung Internet", "icon-[solar--global-linear]"],
	[/YaBrowser\//, "Yandex", "icon-[logos--yandex-ru]"],
	[/DuckDuckGo\//, "DuckDuckGo", "icon-[logos--duckduckgo]"],
	[/Firefox\/|FxiOS\//, "Firefox", "icon-[logos--firefox]"],
	[/Chrome\/|CriOS\//, "Chrome", "icon-[logos--chrome]"],
	[/Safari\//, "Safari", "icon-[logos--safari]"],
];

/**
 * A signed-in device from its user agent, as Sessions lists it: "Chrome on macOS" with the
 * browser's logo, or the Zadaci phone app (`app`), whose requests name no browser.
 */
export function describeDevice(ua: string | null | undefined) {
	const s = ua ?? "";
	const os = !s
		? ""
		: /iPhone|iPad|CFNetwork|Darwin/.test(s) && !/Mac OS X/.test(s)
			? "iOS"
			: /Android|okhttp|Dalvik/.test(s)
				? "Android"
				: /Mac OS X/.test(s)
					? "macOS"
					: /Windows/.test(s)
						? "Windows"
						: /Linux/.test(s)
							? "Linux"
							: "";
	const browser = BROWSERS.find(([re]) => re.test(s));
	const app = !browser && /okhttp|Dalvik|Expo|CFNetwork|Zadaci/i.test(s);
	const phone = /iPhone|iPad|Android|Mobile|okhttp|Dalvik|Expo|CFNetwork/.test(
		s,
	);
	const name =
		browser?.[1] ?? (app ? "Zadaci app" : s ? "Browser" : "Unknown device");
	return {
		label: os ? `${name} on ${os}` : name,
		icon:
			browser?.[2] ??
			(phone
				? "icon-[solar--smartphone-linear]"
				: "icon-[solar--monitor-linear]"),
		app,
	};
}
