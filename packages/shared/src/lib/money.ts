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

/** The currencies Invloo invoices in, with the country each comes from (Invloo's list). */
export const INVLOO_CURRENCIES = [
	{ code: "KES", country: "KE", name: "Kenyan shilling" },
	{ code: "UGX", country: "UG", name: "Ugandan shilling" },
	{ code: "TZS", country: "TZ", name: "Tanzanian shilling" },
	{ code: "RWF", country: "RW", name: "Rwandan franc" },
	{ code: "NGN", country: "NG", name: "Nigerian naira" },
	{ code: "GHS", country: "GH", name: "Ghanaian cedi" },
	{ code: "ZAR", country: "ZA", name: "South African rand" },
	{ code: "GBP", country: "GB", name: "British pound" },
	{ code: "USD", country: "US", name: "US dollar" },
	{ code: "EUR", country: "EU", name: "Euro" },
] as const;

/** A country's flag emoji, from its two-letter code (KE → 🇰🇪). */
export const flag = (country: string) =>
	String.fromCodePoint(
		...[...country.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)),
	);

/** Invloo invoices in it: one of INVLOO_CURRENCIES. */
export const invlooCurrency = (code: string | null | undefined) =>
	INVLOO_CURRENCIES.find((c) => c.code === code?.toUpperCase());
