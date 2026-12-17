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
