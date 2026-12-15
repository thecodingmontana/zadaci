// How live updates pace their refreshes (lib/live.ts), apart so it can be tested.

export const SETTLE_MS = 400;
// anyone holding the public key can post to the channel: however many arrive, at most this often
const MIN_GAP_MS = 3000;

/**
 * Runs `run` once for a burst of calls, no more often than every `gap`; while the app is in the
 * background it only notes the call and runs once on coming back.
 */
export function spaced(
	run: () => unknown,
	active: () => boolean,
	gap = MIN_GAP_MS,
	now = Date.now,
) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let last = 0;
	let missed = false;
	const call = () => {
		if (!active()) {
			missed = true;
			return;
		}
		if (timer) return;
		timer = setTimeout(
			() => {
				timer = undefined;
				last = now();
				void run();
			},
			Math.max(SETTLE_MS, last + gap - now()),
		);
	};
	/** Back in the app: catch up once if something changed meanwhile. */
	call.shown = () => {
		if (!missed) return;
		missed = false;
		call();
	};
	call.cancel = () => clearTimeout(timer);
	return call;
}
