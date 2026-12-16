// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "cba6de09c635f590";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-5426rlQyoOq90Cnfl5/7ixBaT6T3N8xdCra/G/hHhWM=",
  "sha256-P5MKFdcrK8j7oxmFm0nVr+DGF2UGYFQQFRf3ljEMSOU=",
  "sha256-PNYp+R9eqsne5+C/4qjllj217T4xRsvdJz+oq5I1mtE=",
  "sha256-RacuJhj+4m+RP4zPeEBUKfQXSfv9YhgT1FqmubkWrJw=",
  "sha256-tsO6RXHVOTkfYRHYyftwro4/bC3muaTp3kBm+XzcTv0=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-t1HyhEgDV+9fCJ0VdVRDmFnIKiKE4m1akx9gRkhb6KQ=",
  "sha256-fPpZ+EJlpjqyRJOqtb7FjQm6bINFg3MwpXYeNCE/Pms=",
  "sha256-dx5DqSH2mSsCvqSUxIucnHYGXr8nULmbUJ5eqU+J5nU=",
  "sha256-c+wjEnJIjL2OsZt9KtuFJnPzNYV1kHWLCsIK2ffzwx0=",
  "sha256-u7l2YwqJa+4hx7cX6RMJyfYWd7qaAAz7dIVCsqA1Jzo=",
  "sha256-EHWQw0vYLkI1WfvThUfth1ahAzqiXzm/Q2Woiqoh4GI=",
  "sha256-320IcKgtV2ScuO/KFdTYJVlhnXVRFqLxA92AfMNQKUA=",
  "sha256-SXIjmjBczbUOWNy1sGUDaRM7YL1A3zdyqU+Nf/+u2qA=",
  "sha256-FD8GIjQZkdA+0a65wsS5S+xCGTSotMBNGhIkAbSmEHk=",
  "sha256-oDlx6cxxy+eoybMdLWwjs59GjlcHpp8qfEor9qRAKtg=",
  "sha256-LXTZhPJtMSE8WKlq0kL79L6WWE/3vccYhZURZByNTek=",
  "sha256-YqPBIzqjJvS4dTSO1s3dBvTqyPFh+7HYiOoUSLQJfP0=",
  "sha256-DyZhMSO82DWIk8N/yi7UpxzojWpbgj0LxGAUv6adFUw=",
  "sha256-qS7kNuH4XLVH9C9OIloB52IA+OHqPc9Dx2ThVZLsg+s=",
  "sha256-/MzF0M8jK6QKu+cjvkKRewND4Zgf4f5/hW/hgPGUMRo=",
  "sha256-sBayPdJnLJRgOz5fOLFPiVjCtGj2SS4HjVgn3hDUn7Q=",
  "sha256-0QhVWbX/fckOezbHUfGcwM16CkY7GYkshOB63BXqASQ=",
  "sha256-TDzVEDQNY8wZhnb+D8cJPxWFZmTQ20sF7JLah7FV8vE=",
  "sha256-oPIKpg9zz3WzKkPba826uA9vFOUHax7IJFKSvHASILg=",
  "sha256-Eop7+r9zYvGqwINlbXzrJzS2qiTdLcebs9RQeIKeJ4U=",
  "sha256-hacMXIrS4lRS8MadpXwOjwcz1fddUhilbSdpCSIzmYw=",
  "sha256-3GKnZVwj800RYhy0/fEg+QzfOypFb121tkIYGDfD8y4=",
];
const FILES = [
  "index.html",
  "game.css",
  "franchise.css",
  "icon.svg",
  "manifest.webmanifest",
  "fonts/BarlowCondensed-Bold.ttf",
  "fonts/BarlowCondensed-ExtraBoldItalic.ttf",
  "media/icon-192.png",
  "media/icon-512.png",
  "media/apple-touch.png",
  "src/launch.js",
  "src/game.js",
  "src/friend-lobby.js",
  "src/friend-link.js",
  "src/friend-match.js",
  "src/arena.js",
  "src/court.js",
  "src/mark.js",
  "src/audio.js",
  "src/challenge.js",
  "src/checkpoint.js",
  "src/engine.js",
  "src/franchise.js",
  "src/league-ids.js",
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
