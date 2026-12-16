import { createServer } from "node:http";
import { Readable } from "node:stream";
import { openWorldDatabase } from "./sqlite.js";
import { createWorldService, withCors } from "./world.js";

const db = openWorldDatabase(process.env.WORLD_DB || "rimwake-world.sqlite");
const handle = createWorldService(db);
const port = Number(process.env.PORT || 8787);
const allowed = (process.env.PAGES_ORIGIN || "http://127.0.0.1:8000,http://localhost:8000").split(
  ",",
);
const server = createServer(async (incoming, outgoing) => {
  try {
    const request = new Request(new URL(incoming.url, "http://127.0.0.1:" + port), {
      method: incoming.method,
      headers: incoming.headers,
      ...(["GET", "HEAD"].includes(incoming.method)
        ? {}
        : { body: Readable.toWeb(incoming), duplex: "half" }),
    });
    const response = await withCors(request, allowed, () =>
      handle(request, incoming.socket.remoteAddress),
    );
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500);
    outgoing.end();
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log("Rimwake world API listening on http://127.0.0.1:" + port),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.close(() => db.close()));
