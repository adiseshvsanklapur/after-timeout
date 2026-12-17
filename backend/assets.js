import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// The worker only serves files intended for players. SQLite data, server code,
// tests, credentials and repository metadata must never enter the static assets.
const root = fileURLToPath(new URL("../", import.meta.url));
const target = join(root, ".wrangler", "public");
await mkdir(dirname(target), { recursive: true });
const staging = await mkdtemp(join(dirname(target), "assets-"));
try {
  const sw = await readFile(join(root, "sw.js"), "utf8");
  const list = /const FILES = (\[[\s\S]*?\]);/.exec(sw);
  const assets = JSON.parse(list[1].replace(/,\s*\]/, "]"));
  if (assets.includes("world-config.json"))
    throw Error("world-config.json must remain host-specific.");
  for (const entry of await readdir(join(root, "media"))) {
    if (/^[\w.-]+\.(?:jpg|jpeg|png|webp|svg)$/.test(entry)) assets.push("media/" + entry);
  }
  for (const relative of new Set([...assets, "sw.js", "play.html", "dist/local-game.js"])) {
    if (
      !/^[\w./-]+\.(?:html|css|js|svg|png|webp|jpg|jpeg|ttf|woff2?|webmanifest)$/.test(relative) ||
      relative.startsWith("/") ||
      relative.includes("..")
    )
      throw Error("Unexpected static asset " + relative);
    await mkdir(dirname(join(staging, relative)), { recursive: true });
    await cp(join(root, relative), join(staging, relative));
  }
  await writeFile(join(staging, "world-config.json"), JSON.stringify({ apiBase: "." }) + "\n");
  await rm(target, { recursive: true, force: true });
  await rename(staging, target);
} finally {
  await rm(staging, { recursive: true, force: true });
}
