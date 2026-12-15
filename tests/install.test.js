import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { offlineRelease } from "../scripts/offline-release.js";
import { checkLocalBundle } from "../scripts/build-local.js";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const source = await readFile(new URL("sw.js", root), "utf8");
const manifest = JSON.parse(await readFile(new URL("manifest.webmanifest", root), "utf8"));
const scope = "https://site.test/after-timeout/";

test("opening index.html from disk loads a current classic game script", async () => {
  const html = await readFile(new URL("index.html", root), "utf8");
  assert.match(html, /<script src="src\/launch\.js"><\/script>/);
  const launcher = new URL("src/launch.js", root);
  const loaded = [];
  vm.runInNewContext(await readFile(launcher, "utf8"), {
    location: { protocol: "file:" },
    URL,
    document: {
      currentScript: { src: launcher.href },
      createElement: () => ({}),
      body: { append: (script) => loaded.push(script) },
    },
  });
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].src, new URL("dist/local-game.js", root).href);
  assert.notEqual(loaded[0].type, "module");
  assert.ok(await checkLocalBundle(), "Rebuild the local game with npm run build:local.");
});

function worker() {
  const handlers = new Map(),
    stores = new Map();
  let claimed = 0;
  const self = {
    registration: { scope },
    clients: {
      async claim() {
        claimed++;
      },
    },
    addEventListener(name, fn) {
      handlers.set(name, fn);
    },
  };
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        async addAll(requests) {
          for (const request of requests) entries.set(request.url, request);
        },
        async match(key) {
          return entries.get(key);
        },
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      return stores.delete(name);
    },
  };
  vm.runInNewContext(source, {
    self,
    caches,
    URL,
    Request,
    fetch() {
      throw Error("offline");
    },
  });
  const lifecycle = (name) =>
    new Promise((resolve, reject) =>
      handlers.get(name)({ waitUntil: (p) => p.then(resolve, reject) }),
    );
  function request(url, mode = "cors", method = "GET") {
    let response;
    handlers.get("fetch")({
      request: { method, mode, url },
      respondWith(p) {
        response = p;
      },
    });
    return response;
  }
  return { caches, stores, lifecycle, request, claimed: () => claimed };
}

test("the offline bundle covers all static module imports, local styles, fonts and app icons", async () => {
  const w = worker();
  await w.lifecycle("install");
  const entries = [...w.stores.values()][0];
  const checked = new Set();
  async function inspectModule(local) {
    const path = local.href.slice(root.href.length);
    if (checked.has(path)) return;
    checked.add(path);
    assert.ok(entries.has(new URL(path, scope).href), `missing offline import ${path}`);
    const src = await readFile(local, "utf8");
    const imports = src.matchAll(
      /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s*)["'](\.{1,2}\/[^"']+)["']/g,
    );
    for (const [, dependency] of imports) await inspectModule(new URL(dependency, local));
  }
  const html = await readFile(new URL("index.html", root), "utf8");
  for (const [, path] of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g))
    await inspectModule(new URL(path, root));
  const css = await readFile(new URL("game.css", root), "utf8");
  for (const [, asset] of css.matchAll(/\burl\(\s*["']?([^)"']+)["']?\s*\)/g)) {
    if (!asset.startsWith("data:"))
      assert.ok(entries.has(new URL(asset, scope).href), `missing style asset ${asset}`);
  }
  for (const icon of manifest.icons) assert.ok(entries.has(new URL(icon.src, scope).href));
  // Also catch a typo or a renamed preloaded module preventing atomic installation.
  for (const url of entries.keys()) await readFile(new URL(url.slice(scope.length), root));
});

test("shared offline navigations open the shell; external and unrelated requests pass through", async () => {
  const w = worker();
  await w.lifecycle("install");
  assert.equal(
    (await w.request(scope + "?clutch=2026-12-15&beat=80-79", "navigate")).url,
    scope + "index.html",
  );
  assert.equal((await w.request(scope + "src/engine.js")).url, scope + "src/engine.js");
  assert.equal(w.request(scope + "no-such-route", "navigate"), undefined);
  assert.equal(w.request("https://other.test/after-timeout/src/engine.js"), undefined);
  assert.equal(w.request("https://site.test/another-project/", "navigate"), undefined);
  assert.equal(w.request(scope + "src/engine.js", "cors", "POST"), undefined);
});

test("activation cleans obsolete releases only within this game and deployment scope", async () => {
  const w = worker();
  await w.lifecycle("install");
  const [active] = w.stores.keys();
  const older = active.slice(0, active.lastIndexOf(":") + 1) + "old";
  const sibling = "rimwake-shell:https://site.test/another-project/:old";
  await w.caches.open(older);
  await w.caches.open(sibling);
  await w.caches.open("someone-elses-cache");
  await w.lifecycle("activate");
  assert.deepEqual([...w.stores.keys()], [active, sibling, "someone-elses-cache"]);
  assert.equal(w.claimed(), 1);
});

test("the published worker release matches every shipped shell asset", async () => {
  const { current, expected, valid } = await offlineRelease();
  assert.ok(valid, "Restamp the worker asset integrity table before publishing.");
  assert.equal(
    current,
    expected,
    "Restamp changed assets with node scripts/offline-release.js --write",
  );
});
