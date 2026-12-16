// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "17fdf6ee47a48acb";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-zb4XC21g7oQZlI16qJnHfHwLepmw0lsx6lhyWL86OWY=",
  "sha256-6dpVoWhQeI8opdAiba54v6ZJtA78jq6wMgBQ4nFlVyI=",
  "sha256-p4kyYOkbi0RN/CY95e5mZspWITLySNQ9zeuEnsIy5EY=",
  "sha256-WRpWMeY4YqSGgclGDQ+06NrV5Ac07GWxLquMeIbdNUE=",
  "sha256-/EuQq0VaRFgBZnuI7/Rv+7LGJYrMcwAX2FU3kMXc2ec=",
  "sha256-Ua6A7cOBloQeL6l52ppAAw/asWOs69oldt7rsZVH0Ik=",
  "sha256-NDdD1SS13iw/ZhO1wTPtyxRt8dCIV0LFKiR76So0fsM=",
  "sha256-Hh2d/PLLQbPmR5gep+IvHRCIdho7EPJGx9O4Hjb/aPc=",
  "sha256-G5b0DIXSAmIti6uYA382ZmauymCSybkj8pTbYW1qhOY=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-KsJmKJGgW5JbIWBoXJITcYjjjqjtibYAHhzM6Mq7G28=",
  "sha256-/ouMiB5QCScbQ/TV2uDwnzAKTP3CdmH2j7qKxsYe/qc=",
  "sha256-hQruMrBd7GhwhhvEdhIP9TFAbnySN/Db2PuTbjeO60I=",
  "sha256-c+wjEnJIjL2OsZt9KtuFJnPzNYV1kHWLCsIK2ffzwx0=",
  "sha256-4mggI6DkBrK5ACrAIuvz4nl9Vb+cHOTmRdS+MstlLMU=",
  "sha256-p96yrdXblcIT+CqnKdytWdezwiA9ZfcHifQte9Kngm8=",
  "sha256-Jepa0ynn9HbcpERKw5FJubUEsCG5Q0//TeN36VBwp1k=",
  "sha256-NDLm5XClewvi5PxDrl9lsTBfM3SOepB/ZFtpcguGl8k=",
  "sha256-r4Ta9rmnDq8X8rM/f0CEgbdtE8R/XraPiFDra+LsGX0=",
  "sha256-Q/S3Kjqd1UNW8hc8wrHe5z+a61e4HtSBQHZQdNVBDhk=",
  "sha256-f6muUZg+fgcFN5Md2zpL2srBP4ad3A55W1HYY3diJRw=",
  "sha256-/U9pm3Fi2OlhWJS+ZO2kovgQE/2nKOSHa6tWCzMXTUk=",
  "sha256-qbW9cLrEpVCK5LPYv14OfgLu7RnNiauwuOIr5sMS9mc=",
  "sha256-oswNXvNaRe5RxOMnCTU//ysx1bLOpppo4ysQoScw0jo=",
  "sha256-rWK53mOd4ICWKd1u0UjAkf4icA2vdg5TpoZFrEU2bAE=",
  "sha256-320IcKgtV2ScuO/KFdTYJVlhnXVRFqLxA92AfMNQKUA=",
  "sha256-R7zPgw2QPSlAUBQYxsoeRqPnDRnCOji2fEPPk3uBDi0=",
  "sha256-G+VOrYLHUlSm2WqYikzij3GmEyIrCUcG45SJ5NsYxkg=",
  "sha256-Hw9iOUWdZTEiS+Lw+T8iYIO20YgUqvj0NrJKOmWMQx0=",
  "sha256-Y7llgArF/STwkYKjp0hxgrRAzoUM8YhcrDBAZcSqyeA=",
  "sha256-YqPBIzqjJvS4dTSO1s3dBvTqyPFh+7HYiOoUSLQJfP0=",
  "sha256-fU3Z17PMHw76JTBW3cLlV16ysspmUA+RAHoTfQSaD50=",
  "sha256-rNB0N1+ChgYDwfFXYl1pY82YFw5J1JRUsa8COy82MTM=",
  "sha256-DhwCgftLzFQSHY4Iv2OzMAKheOQdt2FY1LzkZByI+EM=",
  "sha256-Nc/97LQjeKRNKGgOyoUyBN0A3ua6x7RXm6z85GO5wQM=",
  "sha256-0QhVWbX/fckOezbHUfGcwM16CkY7GYkshOB63BXqASQ=",
  "sha256-dyvgoW0b/qPvWkCw2PW025ISFfxQnCxCg0em82IxWrs=",
  "sha256-Qj0valqWnaoxRGZsS95DcwiD9zdzj15LtHpX9McBR8Q=",
  "sha256-XpWb47yPQdVRdBuvMOcYlYXHSQJORppwaX6QIqTc3Uw=",
  "sha256-hacMXIrS4lRS8MadpXwOjwcz1fddUhilbSdpCSIzmYw=",
  "sha256-3GKnZVwj800RYhy0/fEg+QzfOypFb121tkIYGDfD8y4=",
];
const FILES = [
  "index.html",
  "game.css",
  "shot-meter.css",
  "franchise.css",
  "combine.css",
  "profile.css",
  "rivals.css",
  "icon.svg",
  "manifest.webmanifest",
  "fonts/BarlowCondensed-Bold.ttf",
  "fonts/BarlowCondensed-ExtraBoldItalic.ttf",
  "media/icon-192.png",
  "media/icon-512.png",
  "media/apple-touch.png",
  "src/launch.js",
  "src/game.js",
  "src/profile.js",
  "src/profile-menu.js",
  "src/rivals.js",
  "src/rivals-menu.js",
  "src/combine.js",
  "src/career-menu.js",
  "src/player-career.js",
  "src/highlights.js",
  "src/signature-book.js",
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
