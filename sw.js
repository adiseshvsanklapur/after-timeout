// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "ef41ed0f3ec9c978";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-D9qMt6GuhNjEg4UYJcvL/yo3l3w5PnsQwSVr9SrWYQk=",
  "sha256-mWT16XJvrUJ3OFkIRmoB2tv4RdapOdhantca3LwIrFI=",
  "sha256-bZJHQ0nrTcYxaOGnJdHlCyLUbW5NCMiFQiRszfUeJrc=",
  "sha256-RacuJhj+4m+RP4zPeEBUKfQXSfv9YhgT1FqmubkWrJw=",
  "sha256-tsO6RXHVOTkfYRHYyftwro4/bC3muaTp3kBm+XzcTv0=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-t1HyhEgDV+9fCJ0VdVRDmFnIKiKE4m1akx9gRkhb6KQ=",
  "sha256-fPpZ+EJlpjqyRJOqtb7FjQm6bINFg3MwpXYeNCE/Pms=",
  "sha256-dx5DqSH2mSsCvqSUxIucnHYGXr8nULmbUJ5eqU+J5nU=",
  "sha256-c+wjEnJIjL2OsZt9KtuFJnPzNYV1kHWLCsIK2ffzwx0=",
  "sha256-/oavKVgVM2zHjyeCSnwAcBxPzLNXEIQC+eF+zZZ7KrQ=",
  "sha256-Hs3iybL1kuxEwfPVMclr6RVlgKO7Tm0W1jLLxfStHFE=",
  "sha256-320IcKgtV2ScuO/KFdTYJVlhnXVRFqLxA92AfMNQKUA=",
  "sha256-ZFmTxxMjivNh9x28nApfNnM6FsItne4a29iPOPfbYiU=",
  "sha256-yEq29NnMQsFGXSRyPw2aeidqm6CLc8m7YNaA/0ba3ww=",
  "sha256-oDlx6cxxy+eoybMdLWwjs59GjlcHpp8qfEor9qRAKtg=",
  "sha256-LXTZhPJtMSE8WKlq0kL79L6WWE/3vccYhZURZByNTek=",
  "sha256-WXermqmb9lIxJCW8P0MbdemgYAPYKoiGNNfRuX2orhc=",
  "sha256-DyZhMSO82DWIk8N/yi7UpxzojWpbgj0LxGAUv6adFUw=",
  "sha256-SDn9nDefFwRIDaOSE6EKNx7gpg/D2k7WR79AJIzV5lA=",
  "sha256-pjUmF/z9zyB3jv3L5UoTyhR0Nl+QFFsxSIwkOlqIgkQ=",
  "sha256-sBayPdJnLJRgOz5fOLFPiVjCtGj2SS4HjVgn3hDUn7Q=",
  "sha256-0QhVWbX/fckOezbHUfGcwM16CkY7GYkshOB63BXqASQ=",
  "sha256-WOC9QfFFisBRZnjgeii77YY5vS7yrQ0SvskfpC0Mdu0=",
  "sha256-bURHAo+t+JRMQw7/+n4E1Rxy+LWhb0giQkfLtWnBjWU=",
  "sha256-slwUrsaNYiDkkpsIJa7LTcNtSvPyrSh5f5FM8UfxmIY=",
  "sha256-hacMXIrS4lRS8MadpXwOjwcz1fddUhilbSdpCSIzmYw=",
  "sha256-3DzHuD7fcWoLf5EYAB4aQ+LmaQX5o7a7Qd068xf8agY=",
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
