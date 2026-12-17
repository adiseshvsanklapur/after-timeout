import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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

test("both public homepages open the current build with the original game route and invite", async () => {
  const script = await readFile(new URL("src/launch.js", root), "utf8");
  for (const [base, play] of [
    ["https://rimwake.adivsanklapur.workers.dev/", "play"],
    ["https://adiseshvsanklapur.github.io/after-timeout/", "play.html"],
  ]) {
    for (const [path, network] of [["", "online"], ["index.html", "online"],
      ["", "offline"], ["", "unavailable"], [play, "online"]]) {
      const route = "?mode=shootaround&spot=heave#friend=reply";
      const url = new URL(path + route, base);
      const requests = [], loaded = [], redirects = [];
      await vm.runInNewContext(script, {
        URL, AbortSignal, navigator: { onLine: network !== "offline" },
        location: { protocol: url.protocol, pathname: url.pathname, search: url.search,
          hash: url.hash, replace: href => redirects.push(href) },
        document: { currentScript: { src: base + "src/launch.js" }, createElement: () => ({}),
          body: { append: script => loaded.push(script) } },
        async fetch(href, options) {
          requests.push([href, options.method]);
          return new Response(null, { status: network === "unavailable" ? 503 : 200,
            headers: { "Content-Type": "text/html; charset=utf-8" } });
        },
      });
      assert.deepEqual(requests, path === play || network === "offline" ? [] : [[base + play, "HEAD"]]);
      if (path !== play && network === "online") {
        assert.deepEqual(redirects, [base + play + route]);
        assert.equal(loaded.length, 0);
      } else {
        assert.deepEqual(redirects, []);
        assert.equal(loaded[0].src, base + "src/game.js");
        assert.equal(loaded[0].type, "module");
      }
    }
  }
});

function worker(fetcher = () => { throw Error("offline"); }, responses = new Map()) {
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
          for (const request of requests) entries.set(request.url, responses.get(request.url)?.clone() ?? request);
        },
        async match(key) {
          return entries.get(key);
        },
        async put(key, response) {
          entries.set(key, response);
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
    Response,
    Headers,
    fetch: fetcher,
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
  await inspectModule(new URL("src/game.js", root));
  const css = await readFile(new URL("game.css", root), "utf8");
  for (const [, asset] of css.matchAll(/\burl\(\s*["']?([^)"']+)["']?\s*\)/g)) {
    if (!asset.startsWith("data:"))
      assert.ok(entries.has(new URL(asset, scope).href), `missing style asset ${asset}`);
  }
  for (const icon of manifest.icons) assert.ok(entries.has(new URL(icon.src, scope).href));
  // Also catch a typo or a renamed preloaded module preventing atomic installation.
  for (const url of entries.keys())
    await readFile(new URL(url.slice(scope.length) || "index.html", root));
});

test("shared offline navigations open the shell; external and unrelated requests pass through", async () => {
  const w = worker();
  await w.lifecycle("install");
  assert.equal(
    (await w.request(scope + "?clutch=2026-12-15&beat=80-79", "navigate")).url,
    scope,
  );
  assert.equal((await w.request(scope + "src/engine.js")).url, scope + "src/engine.js");
  assert.equal(w.request(scope + "no-such-route", "navigate"), undefined);
  assert.equal(w.request("https://other.test/after-timeout/src/engine.js"), undefined);
  assert.equal(w.request("https://site.test/another-project/", "navigate"), undefined);
  assert.equal(w.request(scope + "src/engine.js", "cors", "POST"), undefined);
});

test("the direct play link loads its matched edition online and uses the installed shell offline", async () => {
  const page = await readFile(new URL("play.html", root), "utf8");
  assert.match(page, /<script src="dist\/local-game\.js\?v=[a-f0-9]{16}"><\/script>/);
  assert.doesNotMatch(page, /rel="stylesheet"|src="src\/launch\.js"/);
  const online = worker(request => new Response(request.url));
  const offline = worker();
  await offline.lifecycle("install");
  for (const name of ["play.html", "play"]) {
    const url = scope + name + "?mode=shootaround&spot=heave";
    assert.equal(await (await online.request(url, "navigate")).text(), url);
    assert.equal((await offline.request(url, "navigate")).url, scope);
  }
  assert.equal(online.request(scope + "dist/local-game.js?v=updated"), undefined);
});

test("precache and eviction recovery fetch the canonical navigation entry without following redirects", async () => {
  const html = await readFile(new URL("index.html", root));
  const integrity = "sha256-" + createHash("sha256").update(html).digest("base64");
  const w = worker((request) => request);
  await w.lifecycle("install");
  const entries = [...w.stores.values()][0];
  const precached = entries.get(scope);
  assert.equal(precached.integrity, integrity);
  assert.equal(precached.redirect, "error");
  assert.equal(entries.has(scope + "index.html"), false);
  assert.equal(await w.request(scope + "index.html?mode=quick", "navigate"), precached);
  entries.delete(scope);
  const repaired = await w.request(scope + "?mode=quick", "navigate");
  assert.equal(repaired.url, scope);
  assert.equal(repaired.integrity, integrity);
  assert.equal(repaired.redirect, "error");
});

test("install repairs the previous worker's redirected HTML while old game tabs are open", async () => {
  const launcher = scope + "src/launch.js";
  const newLauncher = await readFile(new URL("src/launch.js", root), "utf8");
  const w = worker(undefined, new Map([[launcher, new Response(newLauncher)]]));
  const key = scope + "index.html";
  const old = await w.caches.open("rimwake-shell:" + scope + ":old");
  const sibling = await w.caches.open("rimwake-shell:https://other.test/:old");
  // Cache.addAll stores the fetched response, including the final URL and redirect flag.
  const redirected = new Response("<h1>Previous release</h1>", {
    headers: { "Content-Type": "text/html", "Content-Encoding": "br", "Content-Length": "99" },
  });
  Object.defineProperties(redirected, { redirected: { value: true }, url: { value: scope } });
  await old.put(key, redirected);
  await sibling.put(key, redirected);
  await old.put(launcher, new Response("old launcher"));
  await sibling.put(launcher, new Response("sibling launcher"));
  const script = new Response("previous game script");
  await old.put(scope + "src/game.js", script);
  await w.lifecycle("install");
  const repaired = await old.match(key);
  assert.equal(repaired.redirected, false);
  assert.equal(repaired.headers.get("Content-Type"), "text/html");
  assert.equal(repaired.headers.has("Content-Encoding"), false);
  assert.equal(repaired.headers.has("Content-Length"), false);
  assert.equal(await repaired.text(), "<h1>Previous release</h1>");
  assert.equal(await old.match(scope + "src/game.js"), script);
  assert.equal(await (await old.match(launcher)).text(), newLauncher);
  assert.equal(await (await sibling.match(launcher)).text(), "sibling launcher");
  assert.equal(await sibling.match(key), redirected);
  assert.equal(w.claimed(), 0);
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
