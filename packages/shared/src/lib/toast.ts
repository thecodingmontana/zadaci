// Toasts for the website and the mobile app: one store and one API (toast.success(…),
// toast.promise(…)); each app draws them its own way.
import type { ReactNode } from "react";

export type ToastType = "success" | "error" | "info" | "pending";

export type ToastPosition =
	| "top-left"
	| "top-center"
	| "top-right"
	| "bottom-left"
	| "bottom-center"
	| "bottom-right";

export interface ToastAction {
	label: string;
	icon?: ReactNode;
	onClick?: () => void;
}

export interface ToastInput {
	title: string;
	desc?: string;
	type?: ToastType;
	duration?: number;
	position?: ToastPosition;
	action?: ToastAction;
	/** runs when the person closes the toast (a pending one: they've given up on the work) */
	onDismiss?: () => void;
}

export type ToastData = ToastInput & {
	id: number;
	type: ToastType;
	duration: number;
};

const EMPTY: ToastData[] = [];
let list: ToastData[] = EMPTY;
let uid = 0;
const listeners = new Set<() => void>();

function set(next: ToastData[]) {
	list = next;
	for (const l of listeners) l();
}

export function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export const getSnapshot = () => list;
export const getServerSnapshot = () => EMPTY;

function defaultDuration(type: ToastType) {
	return type === "pending" ? 0 : type === "error" ? 5200 : 4200;
}

function push(input: ToastInput): number {
	const id = ++uid;
	const type = input.type ?? "info";
	const duration = input.duration ?? defaultDuration(type);
	set([{ ...input, id, type, duration }, ...list]);
	return id;
}

function dismiss(id: number) {
	list.find((t) => t.id === id)?.onDismiss?.();
	set(list.filter((t) => t.id !== id));
}

function update(id: number, patch: Partial<ToastInput>) {
	set(
		list.map((t) => {
			if (t.id !== id) return t;
			const next = { ...t, ...patch } as ToastData;
			if (
				patch.duration === undefined &&
				patch.type &&
				patch.type !== "pending"
			) {
				next.duration = defaultDuration(patch.type);
			}
			return next;
		}),
	);
}

export const toast = Object.assign((input: ToastInput) => push(input), {
	success: (title: string, o: Partial<ToastInput> = {}) =>
		push({ ...o, title, type: "success" }),
	error: (title: string, o: Partial<ToastInput> = {}) =>
		push({ ...o, title, type: "error" }),
	info: (title: string, o: Partial<ToastInput> = {}) =>
		push({ ...o, title, type: "info" }),
	pending: (title: string, o: Partial<ToastInput> = {}) =>
		push({ ...o, title, type: "pending", duration: 0 }),
	dismiss,
	update,
	promise<T>(
		run: Promise<T>,
		msg: {
			loading: string;
			success: string | ((v: T) => string);
			error: string | ((err: unknown) => string);
			desc?: string;
			/** detail under a failure; the error's own message by default */
			errorDesc?: string;
			position?: ToastPosition;
			/** closing the toast while it's still loading stops the work */
			onCancel?: () => void;
		},
	): Promise<T> {
		const id = push({
			title: msg.loading,
			type: "pending",
			duration: 0,
			position: msg.position,
			onDismiss: msg.onCancel,
		});
		run
			.then((v) =>
				update(id, {
					title:
						typeof msg.success === "function" ? msg.success(v) : msg.success,
					desc: msg.desc,
					type: "success",
					onDismiss: undefined,
				}),
			)
			.catch((err) =>
				update(id, {
					title: typeof msg.error === "function" ? msg.error(err) : msg.error,
					desc: msg.errorDesc ?? (err as Error)?.message ?? msg.desc,
					type: "error",
					onDismiss: undefined,
				}),
			);
		// the caller can still await the action (and catch its failure)
		return run;
	},
});

// The pixel timer under a timed toast: its colours per type, and how each pixel is lit.
export const LOOK: Record<
	ToastType,
	{ tint: string; deep: string; accent: string }
> = {
	success: { tint: "#5BD79C", deep: "#22A56E", accent: "#48CE8D" },
	error: { tint: "#F5897F", deep: "#DA463A", accent: "#F0736A" },
	info: { tint: "#93B9FF", deep: "#5B84E6", accent: "#93B9FF" },
	pending: { tint: "#8C8C84", deep: "#5C5C55", accent: "#A2A29A" },
};

export const PX_COLS = 36;
export const PX_ROWS = 2;

const clamp = (n: number, lo: number, hi: number) =>
	Math.min(hi, Math.max(lo, n));

/** A pixel's colour: from the deep shade to the tint across the bar, brightened by k. */
export function ramp(a: string, b: string, t: number, k: number) {
	const A = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
	const B = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
	const c = A.map((v, i) => clamp((v + (B[i] - v) * t) * k, 0, 255) | 0);
	return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** A steady 0–1 per pixel, so the bar's texture doesn't flicker. */
export function jitter(r: number, c: number) {
	const h = ((r * 73856093) ^ (c * 19349663)) >>> 0;
	return (h % 1000) / 1000;
}
