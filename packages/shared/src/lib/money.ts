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

/** "1,500.50" typed for KES → 150050; null when it isn't a positive amount. */
export function toMinor(amount: string, currency: string) {
	const n = Number(amount.replace(/[,\s]/g, ""));
	if (!Number.isFinite(n) || n <= 0) return null;
	return Math.round(n * 10 ** currencyDigits(currency));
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
