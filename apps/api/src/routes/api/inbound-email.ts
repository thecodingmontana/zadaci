import type { Handlers } from "../handler";
import { inboundEmail } from "../../lib/task-email.server";

// Resend's email.received webhook: an email sent to a project's address becomes a task.
/** /api/inbound-email */
export const handlers = {
	POST: ({ request }) => inboundEmail(request),
} satisfies Handlers;
