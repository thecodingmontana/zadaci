/** What a route handler gets: the raw request and the path's named params (Elysia's context has both). */
export type Handler = (ctx: {
	request: Request;
	params: Record<string, string>;
}) => Response | Promise<Response>;

export type Handlers = Partial<Record<"GET" | "POST", Handler>>;
