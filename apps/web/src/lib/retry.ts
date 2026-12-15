/**
 * Whether a failed request should be tried again: only when the connection failed (fetch threw;
 * the server answering with an error is final). A read always retries; an edit only when the
 * browser knew it was offline, so the request never left and can't happen twice (a task added twice).
 */
export function shouldRetry(
	error: { name?: string },
	isEdit: boolean,
	online: boolean,
) {
	// fetch throws a TypeError when it can't connect ("Failed to fetch", "Load failed")
	if (error.name !== "TypeError") return false;
	return !isEdit || !online;
}
