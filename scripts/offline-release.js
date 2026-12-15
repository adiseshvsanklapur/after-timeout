// Bind the worker's cache to the exact bytes it serves. This also changes the
// worker URL's response bytes so browsers can discover each updated release.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
const worker = new URL("sw.js", root);
const version = /const RELEASE = "([0-9a-f]{16})";/;

const integrities = /const INTEGRITIES = \[([\s\S]*?)\];/;

export async function offlineRelease() {
  const source = await readFile(worker, "utf8");
  const current = source.match(version)?.[1];
  const rawList = source.match(/const FILES = (\[[\s\S]*?\]);/)?.[1];
  if (!current || !rawList || !integrities.test(source))
    throw new Error("The worker needs a RELEASE and a FILES list.");
  const assets = JSON.parse(rawList.replace(/,\s*\]/, "]"));
  const integrityList = [];
  const normalized = source
    .replace(version, 'const RELEASE = "<shell>";')
    .replace(integrities, "const INTEGRITIES = [];");
  const hash = createHash("sha256").update(normalized);
  for (const name of assets) {
    const bytes = await readFile(new URL(name, root));
    integrityList.push("sha256-" + createHash("sha256").update(bytes).digest("base64"));
    hash.update("\0").update(name).update("\0").update(bytes);
  }
  const expected = hash.digest("hex").slice(0, 16);
  const table =
    "const INTEGRITIES = [\n" +
    integrityList.map((value) => '  "' + value + '",').join("\n") +
    "\n];";
  const updated = source
    .replace(version, `const RELEASE = "${expected}";`)
    .replace(integrities, table);
  return { current, expected, updated, valid: source === updated };
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  const { current, expected, updated, valid } = await offlineRelease();
  if (valid) {
    console.log("Offline release is current:", current);
  } else if (process.argv.includes("--write")) {
    await writeFile(worker, updated);
    console.log("Stamped offline release:", expected);
  } else {
    console.error("Offline release is stale. Run node scripts/offline-release.js --write.");
    process.exitCode = 1;
  }
}
