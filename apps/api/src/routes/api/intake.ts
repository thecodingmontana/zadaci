import type { Handlers } from "../handler";
import { intakeInfo, intakeSubmit } from "../../lib/intake.server";

// A project's public intake form: GET what it's for, POST an answer (becomes a task).
/** /api/intake/:token */
export const handlers = {
	GET: ({ params }) => intakeInfo(params.token ?? ""),
	POST: ({ params, request }) => intakeSubmit(params.token ?? "", request),
} satisfies Handlers;
