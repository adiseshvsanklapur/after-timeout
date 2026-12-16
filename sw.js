// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "e03fa5cc7dffa897";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-/u79tv6b4gxvqICOm/mgJTM5FGYn6zsNO9rBPkFVPfE=",
  "sha256-p4X823bBPbFoGYq97JAp54XXdGqXHuWe7C+KpLFDE3M=",
  "sha256-SlIvajvB5gJAdP06JwrpNxEgnbQbUtoHE4rZxgRgD1k=",
  "sha256-NFeE37RtOKFRCzV4thwQSRhg4UAjINZSTWnSg8mJFTs=",
  "sha256-z2pjD6j6I1WJgjOHVdOihfdv2u4irOAhXA9dyW0Wlws=",
  "sha256-UFeUXciHCDKwcpuQzQt5PVSWa8Z0NzO0ymHhUuKrneo=",
  "sha256-l/1ZR9GdFg8ATUeIcMz01ihpGQ8AgPMFsnx/4HEGC2I=",
  "sha256-UyUbfmbvo0aM+KNAej7pu9JbTj9B64KOlBdVZH9Td9o=",
  "sha256-BfkjQV2F9XxEJyhXRqJ1olnBnGR8HjDxXIeLvmV5GAw=",
  "sha256-L6Uf+9D+aydS29ApgsoRIkwUv9U6Sc1nC9gAF0iYlHk=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-1GJytJsYjzinrEOJfCLeW+aODjY10nHjLb12VeX1EIA=",
  "sha256-4n625xa1ZZmpEVc5lftFWQBN6jaZbN8+hAUtb2VqUOU=",
  "sha256-/TRwfumFmJqIijfW7ze90FDjn1EWMS2jFGoSAlg4sVw=",
  "sha256-c+wjEnJIjL2OsZt9KtuFJnPzNYV1kHWLCsIK2ffzwx0=",
  "sha256-B/wp3Lb910AeLRJyqTQ6lMTBPhO+oRWTNlQfhbC651M=",
  "sha256-nvDoUy4MoojweScW5T3LB5blEDInggFK3WXhGgLDan8=",
  "sha256-gur5h1NRVj679DRl/iQtKExinBhDku2w1VD8Trcc56M=",
  "sha256-MMfOiaf7yyJ8q4pMGSZcwlCE+aWEHbkF+kecOxIKToI=",
  "sha256-Qc9vXcBZ1KpOUbnxuaaldk9E9lHvyv2J7RtEcuyg+t4=",
  "sha256-f/jqftSRI5cg3apSRBI1DPlVrvxhieY6gaL5pzbhD00=",
  "sha256-mOOyMSGWXltRoV8WNeQTzTjRJf0eKyLs0qi7JHJ2avs=",
  "sha256-gin+tQP3rpYNAzFItB5Di2OG/2lFAR2HqwaK4bpuqcQ=",
  "sha256-rS4J8oOf7paE5xPIN3tf/cRdl0+ZasLA4FnL/h6RNIc=",
  "sha256-KpML+Q5TV65Kx92JPJdFm7V7ihWDG6mRUmr4//0lz5M=",
  "sha256-SOw9g8Z8Ece6Xzbm9R8jrQfMGzO4t2uRBUftrTkX3S4=",
  "sha256-R+Lu9q/PVne+3EtjVaCF4PSuwfj4gOSrJLyS36MKOfc=",
  "sha256-f6muUZg+fgcFN5Md2zpL2srBP4ad3A55W1HYY3diJRw=",
  "sha256-CDXLgTPfsJOYQ7KhUaqbCNbZ6J727CswkxrsQR8pYpU=",
  "sha256-qbW9cLrEpVCK5LPYv14OfgLu7RnNiauwuOIr5sMS9mc=",
  "sha256-oswNXvNaRe5RxOMnCTU//ysx1bLOpppo4ysQoScw0jo=",
  "sha256-rWK53mOd4ICWKd1u0UjAkf4icA2vdg5TpoZFrEU2bAE=",
  "sha256-320IcKgtV2ScuO/KFdTYJVlhnXVRFqLxA92AfMNQKUA=",
  "sha256-/L5VEmMzRK4jmHsrkzUREeBAu5ZcYxXxezv4JXXozw8=",
  "sha256-RlmXhRQ1MY5noBkyUmTB713WKFtF3g66z2b1K9q61Qk=",
  "sha256-7T0NMWbIPGAKc8We38RwXWWKFwdMDc/CozJZuUKDGUA=",
  "sha256-iON1K9GuEPYVhPdIao6yMJDEcGMq4thcunG/N2VzsVU=",
  "sha256-YqPBIzqjJvS4dTSO1s3dBvTqyPFh+7HYiOoUSLQJfP0=",
  "sha256-wsyHWn2oYg6Yx9kGhSeRwk0RavnLG9OJbHDAmxWN/0I=",
  "sha256-rNB0N1+ChgYDwfFXYl1pY82YFw5J1JRUsa8COy82MTM=",
  "sha256-s72k0L9UjizjYlblA9QCxJGZZ3+ysLax4c1BD26bFzI=",
  "sha256-Nc/97LQjeKRNKGgOyoUyBN0A3ua6x7RXm6z85GO5wQM=",
  "sha256-0QhVWbX/fckOezbHUfGcwM16CkY7GYkshOB63BXqASQ=",
  "sha256-mdDgmybGg4prGMcAoQqpHcm1ZnXwo87VDMF+6SMpWs8=",
  "sha256-2HlKvntyJhCy8qYQAitjP26OOhx958uVP2e2dj8rcgc=",
  "sha256-LwWmT5KbXJXyk2WqG1En2JmFhKqAsiF2zX003Yu2SuI=",
  "sha256-hacMXIrS4lRS8MadpXwOjwcz1fddUhilbSdpCSIzmYw=",
  "sha256-IWJSrFF0scHcDo7NxiIeXMxY+2t7BIdI40agK82fucg=",
];
const FILES = [
  "index.html",
  "game.css",
  "shot-meter.css",
  "franchise.css",
  "combine.css",
  "profile.css",
  "rivals.css",
  "stat-sheet.css",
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
  "src/run.js",
  "src/run-menu.js",
  "src/score-slip.js",
  "src/scouting.js",
  "src/stat-sheet.js",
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
