// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "2ad792afd50570c2";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-SYeVN05lACgDGGMQM6k0VbVHUzsQbFUxG55QlY0DlqI=",
  "sha256-HdJHRhwVgmGfZDQeKh62wz62vc2Y8eyfu/WD6Y6zr6c=",
  "sha256-SlIvajvB5gJAdP06JwrpNxEgnbQbUtoHE4rZxgRgD1k=",
  "sha256-MrG+HFidkR+7Tv3qBuD4OxfcQBXcujmX0zXAienN4SQ=",
  "sha256-2QstUhum9IJC3l7lf+yiHMkowprw3s5k0fJ+7MK150M=",
  "sha256-mx/tSWmPZ6f9qPItEgR4HIEp4T4axXxdRKVVPbPHfWk=",
  "sha256-nysa8hjV6aLfVoh2SSdbCXHS0kCfR848i+ML34vyh14=",
  "sha256-8z6Pd6TlGteAeh+fSnpoAkVSTpoXS2FU4p1ZqjERC8I=",
  "sha256-kZIyuJ9D/hvu1yfd3yttMrPqbcm2UusCYbQUeTWyRrg=",
  "sha256-xaa62VhdBCC9xaCdi/aRdl7LoRShRDd/Q+zqTEpsbik=",
  "sha256-lyao9pWx4QQACDPFDfpiWhXi+xNjBFEzzUUYRxT9d3I=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-sXNoj9rCsTnjA1bx0aNtAXIneYIpYwrv1XcWD04ZJiY=",
  "sha256-akIThnyyEQM1dVUnKe57ulLB+/RVo6uhcO/SXMjg5kU=",
  "sha256-yk2QLjAjuwK0keOa2sN9pbjHECHXokgz5SXTtSsB/AM=",
  "sha256-c+wjEnJIjL2OsZt9KtuFJnPzNYV1kHWLCsIK2ffzwx0=",
  "sha256-eVDOksM/Mn6KzteUcR00dyNngMdiQielNnlhc5jVLr0=",
  "sha256-nvDoUy4MoojweScW5T3LB5blEDInggFK3WXhGgLDan8=",
  "sha256-V3sVs4Mi2UKGsFPwIu6VrRT4nHe/26aO2SOQ2ofqEgU=",
  "sha256-Ybtunmf9WGauipC4HxlC5+ABtRaBOHBU5TzUaCgKlTc=",
  "sha256-Qc9vXcBZ1KpOUbnxuaaldk9E9lHvyv2J7RtEcuyg+t4=",
  "sha256-j64AldwxCFqoVD/0s/N2WZd6KxVA7mQcRpTpbainfcc=",
  "sha256-mOOyMSGWXltRoV8WNeQTzTjRJf0eKyLs0qi7JHJ2avs=",
  "sha256-gin+tQP3rpYNAzFItB5Di2OG/2lFAR2HqwaK4bpuqcQ=",
  "sha256-rS4J8oOf7paE5xPIN3tf/cRdl0+ZasLA4FnL/h6RNIc=",
  "sha256-KpML+Q5TV65Kx92JPJdFm7V7ihWDG6mRUmr4//0lz5M=",
  "sha256-SOw9g8Z8Ece6Xzbm9R8jrQfMGzO4t2uRBUftrTkX3S4=",
  "sha256-dGgdhGSJ11bDvUcMrrVniRYzOIKcjkl19R4MYb8YU0Y=",
  "sha256-vbDYpbFGDV2qL6Tbyb1JYTo4+cIE3YQUG00x6tb5NN8=",
  "sha256-RJ2RzvNbi+5rerwSjwDvr9ohZi2XEQ4IIykB3B05Zn0=",
  "sha256-UqBGPbMYqLnuusOJgn24Sw9f7JcnUh6n+5GxCyaduoc=",
  "sha256-5vDrZOS9p6lbLNgD5qlmvt7FNZT6ntVCwkQHLdFe3cg=",
  "sha256-f6muUZg+fgcFN5Md2zpL2srBP4ad3A55W1HYY3diJRw=",
  "sha256-KZE14I9OEUNQwsdDbzRYf5OHb0hJS+cueMsJM25I0zA=",
  "sha256-E5MoL8mwA2vmDU+A4kwe/VSoRFP9Lkz5AaCQ1uYkfTI=",
  "sha256-oswNXvNaRe5RxOMnCTU//ysx1bLOpppo4ysQoScw0jo=",
  "sha256-rWK53mOd4ICWKd1u0UjAkf4icA2vdg5TpoZFrEU2bAE=",
  "sha256-320IcKgtV2ScuO/KFdTYJVlhnXVRFqLxA92AfMNQKUA=",
  "sha256-/L5VEmMzRK4jmHsrkzUREeBAu5ZcYxXxezv4JXXozw8=",
  "sha256-4tXpmcSLLCJvEAk0qHDkDdJAZDhdy3ReyN+ISjRQ9QE=",
  "sha256-0ZrbjwAAjCsRKprazLcAfwKwylv9aKrVbuVVLHCX7eE=",
  "sha256-c3ioSt23gsa2pTRjRFxYIAJK/BZ05PNgNnM8frqi9OU=",
  "sha256-YqPBIzqjJvS4dTSO1s3dBvTqyPFh+7HYiOoUSLQJfP0=",
  "sha256-zVhi0uS1DhGdnmsRj00w6bt5hS+9JFMWjJYL1iv30zw=",
  "sha256-MjZakYavfjeM70lw7mfZYB2VMfO6qGwdGFtwpDSJgyo=",
  "sha256-ru7/HVVPjKqP4yP4nBT5KPcGoiEYs4lN+VEdWj8aSwA=",
  "sha256-12Kg4Rtwjib/5NopyOC7OCH4RN8x8T0mTnDZNQqSN7k=",
  "sha256-0QhVWbX/fckOezbHUfGcwM16CkY7GYkshOB63BXqASQ=",
  "sha256-dMG7JRbI9ArQi/Z42twrk8Ac8sAnGbSD4qOSZS+zvgg=",
  "sha256-2HlKvntyJhCy8qYQAitjP26OOhx958uVP2e2dj8rcgc=",
  "sha256-5vYYMZa9+MdmOQ5F0rpoWL6rHh2ZKRFtwT3CcDMoVlU=",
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
  "film-room.css",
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
  "src/film-room.js",
  "src/broadcast.js",
  "src/cities.js",
  "src/appearance.js",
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
