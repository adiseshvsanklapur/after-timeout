// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "54e9b43dc8bbd41c";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-6kAN2NWcSAuZzL7rJrIlgqfHBGI9ImNDLz0kBPJpblo=",
  "sha256-y7Qkjo2RbxCE1xuF6mAglfnZEVnGLTL+xicWYe2/SpM=",
  "sha256-RacuJhj+4m+RP4zPeEBUKfQXSfv9YhgT1FqmubkWrJw=",
  "sha256-dkRCTBXt97VEMhcgmgurOtszcYwAIzPctyE18jbUjug=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-t1HyhEgDV+9fCJ0VdVRDmFnIKiKE4m1akx9gRkhb6KQ=",
  "sha256-fPpZ+EJlpjqyRJOqtb7FjQm6bINFg3MwpXYeNCE/Pms=",
  "sha256-dx5DqSH2mSsCvqSUxIucnHYGXr8nULmbUJ5eqU+J5nU=",
  "sha256-73g/JmZsZmaYQMJ99IAr7xWpcYWrqNIdLhiGablHQrI=",
  "sha256-2c4YNvaXBCDyN77TkRQtCaLzRhYT6gO5YdxGU/tZ6Co=",
  "sha256-PQkHmzsqp5gTVR+dQ4YTQA0hph5lYjmupco5dUqXjNI=",
  "sha256-aVvnqCuiSFxCovI/qsWL1qZtsJrjjFoIcYRYPN1u0oo=",
  "sha256-u9Ji8oyP5lXlMj9pCuxjvyDkHbFodN8uB82MgmuSkWg=",
  "sha256-JfzmV7BPDrTHDsRkUO0f6zENACkrqnXb8N5PtSpGQ7k=",
  "sha256-KRaCu2vwBwuQSERghDYoLpuXvJgzEJegk8ceCb0WMWs=",
  "sha256-P9/KmCBQ+ifXg3APD3RAj9dqUcxkbqW9l3pHkIWbqJw=",
  "sha256-XNekOo2uaG0lRoXLC83/Vhh1IxkpywSFhZHH6EMQGNE=",
  "sha256-cI9T0CUwzsAfV8PiH/H3fkgl/ACRNaE6jNscSwT8lbo=",
  "sha256-rXFsnVZh6sPFDErXsRmZhSyxFD50nbRPrPZDIvHjGxE=",
  "sha256-tBj+Ic5/uvaVllvL5XgtkFRop5izPXkfgBuVCrfhbGw=",
  "sha256-bE2KQvL41Wy/3bfzeoZp4GdqOkT21A2AHpSSx1MwOOQ=",
  "sha256-UmGsOhWj39NlYao26gJhl7/5S4x7U5YkcF81Fu2yM0Y=",
];
const FILES = [
  "index.html",
  "game.css",
  "icon.svg",
  "manifest.webmanifest",
  "fonts/BarlowCondensed-Bold.ttf",
  "fonts/BarlowCondensed-ExtraBoldItalic.ttf",
  "media/icon-192.png",
  "media/icon-512.png",
  "media/apple-touch.png",
  "src/game.js",
  "src/arena.js",
  "src/court.js",
  "src/mark.js",
  "src/audio.js",
  "src/challenge.js",
  "src/checkpoint.js",
  "src/engine.js",
  "src/franchise.js",
  "src/inputs.js",
  "src/gesture.js",
  "src/office.js",
  "src/install.js",
  "src/invite.js",
];
const shell = new Set(FILES.map((path) => new URL(path, SCOPE).href));
const entry = new URL("index.html", SCOPE).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const store = await caches.open(CACHE_NAME);
      await store.addAll(
        [...shell].map(
          (url, index) =>
            new Request(url, {
              cache: "reload",
              integrity: INTEGRITIES[index],
            }),
        ),
      );
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  url.search = "";
  // One cached entry serves the home screen and every dated friend invite.
  // A missing route, cross-origin request, or unrelated same-origin app goes to the network.
  const key =
    request.mode === "navigate" && (url.href === SCOPE || url.href === entry)
      ? entry
      : shell.has(url.href)
        ? url.href
        : null;
  if (!key) return;
  event.respondWith(
    (async () => {
      const store = await caches.open(CACHE_NAME);
      const cached = await store.match(key);
      if (cached) return cached;
      // An evicted cache entry may only be repaired with this release's bytes.
      const index = [...shell].indexOf(key);
      return fetch(new Request(key, { cache: "reload", integrity: INTEGRITIES[index] }));
    })(),
  );
});
