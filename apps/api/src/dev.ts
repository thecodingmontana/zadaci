import { app } from "./api";

const port = Number(process.env.API_PORT ?? 3001);
app.listen(port);
console.log(`Zadaci API on http://localhost:${port}`);
