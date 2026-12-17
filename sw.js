// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "b81652de467c10c5";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-OcyKZv+j9vrccHUcSTrWCtwnWTQmwjpXAowe5t7ojAo=",
  "sha256-BdC7E/4CX0QMmNCae496wn3YAOcBG++zabPy1XvHEzY=",
  "sha256-SlIvajvB5gJAdP06JwrpNxEgnbQbUtoHE4rZxgRgD1k=",
  "sha256-P958EetPtEWMLbPYmc2Rs13Ri2gBU3lcFXpV8pgZ3gU=",
  "sha256-JOnxUoe9oBYDfYgwb6nBwnzx18d0AOysk40tHcM+d58=",
  "sha256-JxLgN+glEgGAbxJQTcdogD7LrhIw2Ds5OXCtIIjLAdY=",
  "sha256-Cfo9YURDDNUWJLB2qRURc9x+ome5gW4nBYFWb/fIykY=",
  "sha256-8z6Pd6TlGteAeh+fSnpoAkVSTpoXS2FU4p1ZqjERC8I=",
  "sha256-kZIyuJ9D/hvu1yfd3yttMrPqbcm2UusCYbQUeTWyRrg=",
  "sha256-xaa62VhdBCC9xaCdi/aRdl7LoRShRDd/Q+zqTEpsbik=",
  "sha256-lyao9pWx4QQACDPFDfpiWhXi+xNjBFEzzUUYRxT9d3I=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-sXNoj9rCsTnjA1bx0aNtAXIneYIpYwrv1XcWD04ZJiY=",
  "sha256-akIThnyyEQM1dVUnKe57ulLB+/RVo6uhcO/SXMjg5kU=",
  "sha256-yk2QLjAjuwK0keOa2sN9pbjHECHXokgz5SXTtSsB/AM=",
  "sha256-Qvpzpl86nYzOGhCpKKODPSVO0vZrVoOpxuZdApFIxQI=",
  "sha256-Pd+XGeT9T1js7PALaef3pQ5HCSE9dek867PoTMPNkPI=",
  "sha256-N0ZBjVckO2WBPvVxPbezPtrATX3IXgKvjvVe+bvv/8Q=",
  "sha256-7tgpCLdLQDN+3GSBaNqkg41lJ7iuVXJu93X1pYv5Q7M=",
  "sha256-Yf3o2ZVWdZv366rn3gVFj5u44b4O6IcaME5BCDYSSY4=",
  "sha256-FG+pbQ419VZSBiHUEARZbitF304iV9CKVJx7TbLA9P4=",
  "sha256-Ehzu+pBNXg5sTPepAfbNDbgc4FCqqMWc7rSXDuPY7oI=",
  "sha256-Qc9vXcBZ1KpOUbnxuaaldk9E9lHvyv2J7RtEcuyg+t4=",
  "sha256-MRdEPgiBWdeUAnqPskHaWBqif/x4Tak3Egiw4ma0roo=",
  "sha256-3aOHw2l6H6/i0oFgbkgIAQoOzE3Axw4yQe+USjbCFr0=",
  "sha256-IdlC5X6orQSV4JjxQ2WP5iAj4gX2P9WaD+IM9o9bpls=",
  "sha256-rVFfEFNufBp6wI1eR23i73G64gHfxmCVIuwc6GMdtFk=",
  "sha256-7xIC8AKv4uH9qfw75papq7Ohvb4IiJ1HTg4WksEQmbE=",
  "sha256-rS4J8oOf7paE5xPIN3tf/cRdl0+ZasLA4FnL/h6RNIc=",
  "sha256-KpML+Q5TV65Kx92JPJdFm7V7ihWDG6mRUmr4//0lz5M=",
  "sha256-SOw9g8Z8Ece6Xzbm9R8jrQfMGzO4t2uRBUftrTkX3S4=",
  "sha256-dGgdhGSJ11bDvUcMrrVniRYzOIKcjkl19R4MYb8YU0Y=",
  "sha256-jSwzHLanDaekxdqZ6fIfIswfo6JI2vYrCIpXMMuBB6M=",
  "sha256-RJ2RzvNbi+5rerwSjwDvr9ohZi2XEQ4IIykB3B05Zn0=",
  "sha256-UqBGPbMYqLnuusOJgn24Sw9f7JcnUh6n+5GxCyaduoc=",
  "sha256-WURPHhlYbCtY5Tsi0CGMRcMJBWo4EXPBZSDGe5qW3EU=",
  "sha256-rjJOPV+jYuAwbxOj29h53FMvFEiisruFVqDEStTOIzQ=",
  "sha256-9CERV3qRCGhHLjkudfw8BtjG2Neqc3wZzCUfbfo0B1c=",
  "sha256-aKm0tGqznVi2iHiopUUHgCyBaJuOp91DW2B79tanOjk=",
  "sha256-K+1XG6ae+8l0kFTIL6nksFntwNh+OTddrMlTFTVwmR4=",
  "sha256-SaZChhkF1dTSJCRdREGVpHbP8fM1ICsqYt/xp8JH2fE=",
  "sha256-oswNXvNaRe5RxOMnCTU//ysx1bLOpppo4ysQoScw0jo=",
  "sha256-H4K0r6OGiy3l52SAxjOv9OR6m7MQDa7iWS3CCcz072Y=",
  "sha256-320IcKgtV2ScuO/KFdTYJVlhnXVRFqLxA92AfMNQKUA=",
  "sha256-/L5VEmMzRK4jmHsrkzUREeBAu5ZcYxXxezv4JXXozw8=",
  "sha256-lGXjxuz87gME7o7iLWMx9Ayu4JbKO+CkF/jefmuI76U=",
  "sha256-0ZrbjwAAjCsRKprazLcAfwKwylv9aKrVbuVVLHCX7eE=",
  "sha256-c3ioSt23gsa2pTRjRFxYIAJK/BZ05PNgNnM8frqi9OU=",
  "sha256-u6+H7G1DRjCOlVqk0+Id40cvqJHfSGRZCGAHhdENDdE=",
  "sha256-FwuIaWRqQNWKxFzPGdruXn6YH4x/wLOSvjhLFNS0NgM=",
  "sha256-zVhi0uS1DhGdnmsRj00w6bt5hS+9JFMWjJYL1iv30zw=",
  "sha256-Qa+g8pINB5BNZ8+9Rk28Rq3CvVVHSGb3JJJQvfIvkNg=",
  "sha256-BntsEO/Ss0GnUhYdhalGHF4CbZ8or5nyjbYB70a8I/8=",
  "sha256-1CQBhs2ebcR6gXKI+7zN9jV2ZMlQLWaH+ARQ2jLIrVM=",
  "sha256-0QhVWbX/fckOezbHUfGcwM16CkY7GYkshOB63BXqASQ=",
  "sha256-1XCFEKPSFmqCT7bzzdWLU9u2Op8/GNQz1Kux8s/8+VE=",
  "sha256-2HlKvntyJhCy8qYQAitjP26OOhx958uVP2e2dj8rcgc=",
  "sha256-xDJGcUSpr4Klc2PcyK4nFwSlXzQ/cdyqVUGy3FD3dGM=",
  "sha256-ff9Catwzgms193vRWwbogeWuedg7BwrzPzt4An5p/Hg=",
  "sha256-f0dXHADAIEX96oazrRulmert/AnVFv2heM+CWYatXTc=",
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
  "media/locker-court.webp",
  "src/launch.js",
  "src/game.js",
  "src/profile.js",
  "src/world-client.js",
  "src/profile-menu.js",
  "src/profile-logos.js",
  "src/rivals.js",
  "src/rivals-menu.js",
  "src/run.js",
  "src/run-menu.js",
  "src/ranked.js",
  "src/ranked-play.js",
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
  "src/career-activities.js",
  "src/activity-scene.js",
  "src/highlights.js",
  "src/signature-book.js",
  "src/friend-lobby.js",
  "src/friend-link.js",
  "src/friend-match.js",
  "src/arena.js",
  "src/court.js",
  "src/mark.js",
  "src/audio.js",
  "src/crowd-sample.js",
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
const onlineEntrypoints = new Set(["play.html", "play"].map(path => new URL(path, SCOPE).href));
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
async function updatePreviousEntrypoints(current) {
  const launcherURL = new URL("src/launch.js", SCOPE).href;
  const launcher = await current.match(launcherURL);
  for (const name of await caches.keys()) {
    if (!name.startsWith(CACHE_PREFIX) || name === CACHE_NAME) continue;
    const previous = await caches.open(name);
    // Older workers pin even the bootstrap itself. Only a future navigation
    // executes this script; each running match keeps its loaded rules.
    if (launcher?.ok && await previous.match(launcherURL))
      await previous.put(launcherURL, launcher.clone());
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
        await updatePreviousEntrypoints(store);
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
  if (request.mode === "navigate" && onlineEntrypoints.has(url.href)) {
    // Older workers pass this route through. An updated install can also
    // open the same challenge link from its complete offline shell.
    event.respondWith((async () => {
      try {
        return await fetch(request, { cache: "no-cache" });
      } catch (error) {
        const store = await caches.open(CACHE_NAME);
        const page = await store.match(SCOPE);
        if (page) return page;
        throw error;
      }
    })());
    return;
  }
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
