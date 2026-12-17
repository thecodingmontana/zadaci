// Money is whole minor units (cents) everywhere it's stored or sent; these convert for people.

/** How many decimals a currency has (KES 2, JPY 0); 2 when the code is unknown. */
export function currencyDigits(currency: string) {
	try {
		return (
			new Intl.NumberFormat("en", {
				style: "currency",
				currency,
			}).resolvedOptions().maximumFractionDigits ?? 2
		);
	} catch {
		return 2;
	}
}

/** "1,500.50" typed for KES → 150050; null when it isn't a positive amount. Worked on the digits,
 *  so 1.005 USD rounds to 101 (as × 100 in floating point it'd be 100.4999…). */
export function toMinor(amount: string, currency: string) {
	const m = /^(\d*)(?:\.(\d*))?$/.exec(amount.replace(/[,\s]/g, ""));
	if (!m || !(m[1] || m[2])) return null;
	const digits = currencyDigits(currency);
	const fraction = (m[2] ?? "").padEnd(digits + 1, "0");
	const minor =
		Number((m[1] || "0") + fraction.slice(0, digits)) +
		(Number(fraction[digits]) >= 5 ? 1 : 0);
	return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/** 150050 in KES → "KES 1,500.50" (as Intl writes it). */
export function formatMinor(minor: number, currency: string) {
	const digits = currencyDigits(currency);
	try {
		return new Intl.NumberFormat("en", { style: "currency", currency }).format(
			minor / 10 ** digits,
		);
	} catch {
		return `${currency} ${(minor / 10 ** digits).toFixed(digits)}`;
	}
}

/** The currencies Invloo invoices in (Invloo's list), each with its flag icon (Iconify circle-flags). */
export const INVLOO_CURRENCIES = [
	{ code: "KES", name: "Kenyan shilling", icon: "icon-[circle-flags--ke]" },
	{ code: "UGX", name: "Ugandan shilling", icon: "icon-[circle-flags--ug]" },
	{ code: "TZS", name: "Tanzanian shilling", icon: "icon-[circle-flags--tz]" },
	{ code: "RWF", name: "Rwandan franc", icon: "icon-[circle-flags--rw]" },
	{ code: "NGN", name: "Nigerian naira", icon: "icon-[circle-flags--ng]" },
	{ code: "GHS", name: "Ghanaian cedi", icon: "icon-[circle-flags--gh]" },
	{ code: "ZAR", name: "South African rand", icon: "icon-[circle-flags--za]" },
	{ code: "GBP", name: "British pound", icon: "icon-[circle-flags--gb]" },
	{ code: "USD", name: "US dollar", icon: "icon-[circle-flags--us]" },
	{ code: "EUR", name: "Euro", icon: "icon-[circle-flags--eu]" },
] as const;

/** Invloo invoices in it: one of INVLOO_CURRENCIES. */
export const invlooCurrency = (code: string | null | undefined) =>
	INVLOO_CURRENCIES.find((c) => c.code === code?.toUpperCase());
