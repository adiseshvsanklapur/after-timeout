// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "60d50e66da4d7ce3";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-ocyhaWmQnECFPAT0qiT9/FphVtZXfrWOxawkSrtP0QY=",
  "sha256-BIhff403GPWwcu5Ra9OH8fFsQLpbG2fwuwA0UuoZNXA=",
  "sha256-Es0IQozM38QamZswC6CMAaG6TsGwqBmEijGRQEEeLoQ=",
  "sha256-WRpWMeY4YqSGgclGDQ+06NrV5Ac07GWxLquMeIbdNUE=",
  "sha256-QW0DoaEFT6XxVi6V12MaDJXjAReaUAUd96QuSTfcMq8=",
  "sha256-f/s4Co5HTHlgaphX/XGWE8lmUkr6bVPOb15ERD61TqA=",
  "sha256-R5WilyDBb8kQ3iuAKQ/pOB7QfbU5LurXU2jpM4qPiSE=",
  "sha256-Hh2d/PLLQbPmR5gep+IvHRCIdho7EPJGx9O4Hjb/aPc=",
  "sha256-vCJWPrpExOHyApi8pgMRCT4FE8/f945O7oS6bx7oIQE=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-KsJmKJGgW5JbIWBoXJITcYjjjqjtibYAHhzM6Mq7G28=",
  "sha256-/ouMiB5QCScbQ/TV2uDwnzAKTP3CdmH2j7qKxsYe/qc=",
  "sha256-hQruMrBd7GhwhhvEdhIP9TFAbnySN/Db2PuTbjeO60I=",
  "sha256-c+wjEnJIjL2OsZt9KtuFJnPzNYV1kHWLCsIK2ffzwx0=",
  "sha256-57ZtHcfLMSjIEX+sS32s/LaP6X9tYUqE6KWUYgkifJc=",
  "sha256-g04c1jtUhBvUiTCizRqhfXu8CB8nYGfXgcoyb2D02fI=",
  "sha256-gur5h1NRVj679DRl/iQtKExinBhDku2w1VD8Trcc56M=",
  "sha256-+lNFERDXyH+RkPum992qVos5zvSimFYL9D+4yAkM610=",
  "sha256-Qc9vXcBZ1KpOUbnxuaaldk9E9lHvyv2J7RtEcuyg+t4=",
  "sha256-kBTb2+93MXIWKTV00P/HJEQl8Dxn9OIRqlF+r4oLmVY=",
  "sha256-bo75W50PXbwbYLgmdgTw8wD2UC/ZJJ3WpDlDhs+02bo=",
  "sha256-f6muUZg+fgcFN5Md2zpL2srBP4ad3A55W1HYY3diJRw=",
  "sha256-CDXLgTPfsJOYQ7KhUaqbCNbZ6J727CswkxrsQR8pYpU=",
  "sha256-qbW9cLrEpVCK5LPYv14OfgLu7RnNiauwuOIr5sMS9mc=",
  "sha256-oswNXvNaRe5RxOMnCTU//ysx1bLOpppo4ysQoScw0jo=",
  "sha256-rWK53mOd4ICWKd1u0UjAkf4icA2vdg5TpoZFrEU2bAE=",
  "sha256-320IcKgtV2ScuO/KFdTYJVlhnXVRFqLxA92AfMNQKUA=",
  "sha256-R7zPgw2QPSlAUBQYxsoeRqPnDRnCOji2fEPPk3uBDi0=",
  "sha256-FHQzJ8mnHGbV7zBImc9RJjrVlxp2DDZw4bp/HUXpLSQ=",
  "sha256-kMQyg2qzrQ7ro2c4i8/bdH1zbFzoFDGjpGEqc7y6fvk=",
  "sha256-Y7llgArF/STwkYKjp0hxgrRAzoUM8YhcrDBAZcSqyeA=",
  "sha256-YqPBIzqjJvS4dTSO1s3dBvTqyPFh+7HYiOoUSLQJfP0=",
  "sha256-rDcCa/VBhQSdmAZ8SK8/R0USmJ8KolzcbumI//oJ/ao=",
  "sha256-rNB0N1+ChgYDwfFXYl1pY82YFw5J1JRUsa8COy82MTM=",
  "sha256-ZvLvhy57o4PowCBkLw3AwKi0hK980UPowfyNM5xetCM=",
  "sha256-Nc/97LQjeKRNKGgOyoUyBN0A3ua6x7RXm6z85GO5wQM=",
  "sha256-0QhVWbX/fckOezbHUfGcwM16CkY7GYkshOB63BXqASQ=",
  "sha256-qLg6e9OAPCceepsGzHU1r0YhIImbLJWRjNl0eRhAdzo=",
  "sha256-Qj0valqWnaoxRGZsS95DcwiD9zdzj15LtHpX9McBR8Q=",
  "sha256-gWodlHmqpmEXZRbzwOtZxGsiHkaT/WpW5jdEXWgtbZU=",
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
  "src/world-client.js",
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
const entry = new URL("index.html", SCOPE).href;
// Both hosts serve the game at the scope URL. Cloudflare redirects index.html
// there, and a redirect-followed response cannot satisfy a browser navigation.
const shell = new Map(FILES.map((path, i) => [
  path === "index.html" ? SCOPE : new URL(path, SCOPE).href,
  INTEGRITIES[i],
]));

function shellRequest(url) {
  return new Request(url, {
    cache: "reload",
    integrity: shell.get(url),
    redirect: url === SCOPE ? "error" : "follow",
  });
}

// An open match can keep the old worker active. Repair its already-verified
// HTML in place so returning tabs can open before the new worker activates.
async function repairRedirectedEntries() {
  for (const name of await caches.keys()) {
    if (!name.startsWith(CACHE_PREFIX) || name === CACHE_NAME) continue;
    const previous = await caches.open(name);
    const page = await previous.match(entry);
    if (!page?.ok || !page.redirected || page.url !== SCOPE) continue;
    const headers = new Headers(page.headers);
    // Fetch has already decoded the body we are storing.
    headers.delete("Content-Encoding");
    headers.delete("Content-Length");
    await previous.put(entry, new Response(page.body, {
      status: page.status,
      statusText: page.statusText,
      headers,
    }));
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const store = await caches.open(CACHE_NAME);
      await store.addAll([...shell.keys()].map(shellRequest));
      try {
        await repairRedirectedEntries();
      } catch {
        // The new shell is complete even if an older cache cannot be rewritten.
        // Normal activation replaces that cache once its tabs close.
      }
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
  const key = url.href === entry ? SCOPE : url.href;
  if (!shell.has(key)) return;
  event.respondWith(
    (async () => {
      const store = await caches.open(CACHE_NAME);
      const cached = await store.match(key);
      if (cached) return cached;
      // An evicted cache entry may only be repaired with this release's bytes.
      return fetch(shellRequest(key));
    })(),
  );
});
