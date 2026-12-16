import { DurableObject } from "cloudflare:workers";
import { createWorldService, withCors } from "./world.js";

export class World extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.handle = createWorldService({
      exec: (sql, ...params) => ctx.storage.sql.exec(sql, ...params).toArray(),
      transaction: (fn) => ctx.storage.transactionSync(fn),
    });
  }
  fetch(request) {
    return this.handle(request, request.headers.get("CF-Connecting-IP") || "unknown");
  }
}

export default {
  async fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith("/v1/")) return env.ASSETS.fetch(request);
    const allowed = (env.PAGES_ORIGIN || "").split(",").map((value) => value.trim());
    return withCors(request, allowed, () => env.WORLD.getByName("world-v1").fetch(request));
  },
};
