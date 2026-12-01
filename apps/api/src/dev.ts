import { createServer } from "node:http";
import { app } from "./api";
import { env } from "./env";
import { log } from "./evlog";

// Local only: Node's http server in front of the Hono app (Vercel runs it itself).
const port = Number(env.API_PORT ?? 3001);
createServer(async (req, res) => {
	const body = ["GET", "HEAD"].includes(req.method ?? "")
		? undefined
		: await new Response(req as unknown as ReadableStream).arrayBuffer();
	const response = await app.fetch(
		new Request(`http://localhost:${port}${req.url}`, {
			method: req.method,
			headers: req.headers as Record<string, string>,
			body,
		}),
	);
	// several Set-Cookie headers must stay separate
	const headers = Object.fromEntries(response.headers);
	const cookies = response.headers.getSetCookie();
	res.writeHead(response.status, {
		...headers,
		...(cookies.length ? { "set-cookie": cookies } : {}),
	});
	res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, () => log.info({ dev: { url: `http://localhost:${port}` } }));
