// After shell changes run node scripts/offline-release.js --write. The old worker stays active while
// a game is open, keeping its scripts, styles and engine on the same release.
const SCOPE = self.registration.scope;
const CACHE_PREFIX = "rimwake-shell:" + SCOPE + ":";
const RELEASE = "e761f7e7a249a2fd";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
// Generated SHA-256 subresource integrity for the files in the same order.
const INTEGRITIES = [
  "sha256-k9gxDCHKW4RgEjowuPdcwfgtM+dUXLRFsb6eIOSUAOE=",
  "sha256-XMmKO4KLKZndx4o9cbcEUm1W1Wz2/UDbWZ1pNxSh5hQ=",
  "sha256-TTWFuNrgtpp0S+kxukqgX5N2L8tpE+NAvC2K/aT7XPM=",
  "sha256-6WVk5WRbIh20e1Qp8fgCReGUif1RQ2QdmuGOh8gBHkc=",
  "sha256-P0sMLuNWHW3obo7rQs1XLYkL2b5rrRN/xIMbt4rktRk=",
  "sha256-zhNXmfiZkmi1E+KvAXoEnVQnn/Lsg6JsPb1ToQ0XMmQ=",
  "sha256-nprrH1g2vz1YN9IRdGvl8yoyxxn07dVQsChS40RBny8=",
  "sha256-3TOvv35LeFREs4BvI+PPRviQ9JnX3ZKuiMKuTKdTi+k=",
  "sha256-GitwI9Hg+wzQyPl1b6MJMHrDMFKL7/5dIu2pxccMzsM=",
  "sha256-4wS7bbxlcIdj4CHRVhRsU828XXRy0VwAMLVue8U9tvo=",
  "sha256-QwjlY6m8ck0Wnk2QBKkKcfFl9QfSiGBt2qFFw3D28ys=",
  "sha256-h2URH+yIs8Sqcwg+1aCd37z0np6kSGEFCllC4VKnpHk=",
  "sha256-nkCO02+OMoRkDLCD3WrwDZQpU57IF3hReqijA9C1kX8=",
  "sha256-0EaQ/PG1ZAgfurSAZ2pXp1IegGtr6Df06IPVRd2rAEs=",
  "sha256-262rXhxBnTRqf5MlWJY83b+a4sd0u5jBak8vnP0aqnw=",
  "sha256-r4Uk4HaobSIJ91NyydkqhURHZrPICCImEuxrh83PACk=",
  "sha256-i/DJEyd1vZrdiG/6wh25VvklV0H0hUaBZTIO+74YZDo=",
  "sha256-a3qejA1pB8Tpobx01p0x0az+wME2GUlHR6DnaZMjn+w=",
  "sha256-FahHC1hmlvzToiVoHdGwW4OZ8qCgtb5NgRn4fIRGcus=",
  "sha256-7Ehmf1Y2vkFfJJPC+ywwFqThuooBvhwfgF8Ce8Qxhbw=",
  "sha256-GIPGSxTV8dIaf9ja1W91cNUVbK0bwJrhz0bNA4dag7U=",
  "sha256-MJtfJ2jGeYvN3YI0UMt/rhmIvtGp413/ltnFDsPgBV0=",
  "sha256-/1clT4Y2umDEfDHhFdkRwQ6mhuio8UXAw+r/t4UkqwM=",
  "sha256-PCKqKuMUU3ED/SaA23a9q6SGsRJULEKsrAUXOevBlnE=",
  "sha256-kZIyuJ9D/hvu1yfd3yttMrPqbcm2UusCYbQUeTWyRrg=",
  "sha256-0YpWrpyDTsIpPSoXQmecX3JYm6JyQygyQmYiw9vWYuc=",
  "sha256-F6NBSUHamoEnPymJPW6zDEapbTU7p185TKEkwmMuxfE=",
  "sha256-fd4wf6iH/GX/WDDPrad6fezF2ujTyBbJ05uj8a8cTtc=",
  "sha256-lM9maBQUDw49B4X97byCo92weRzgAB8TxUd/2AQ57SM=",
  "sha256-nxlAe75jkEguT3lkXMTre0Adao884Wi3p0Ir+xkGpuQ=",
  "sha256-a7JFBXOsbcH8KWPmXYYIgxMS/EtAfv0KCw1JLJtlREA=",
  "sha256-67fe9ATbL8gC+tgmvz9RQ8GGCsH7Y2f7DMCIhf07wQI=",
  "sha256-Pd+XGeT9T1js7PALaef3pQ5HCSE9dek867PoTMPNkPI=",
  "sha256-NznW1ToeBE/Qbm892blQJL9M03QHgkajPBRSB+dVrNc=",
  "sha256-DitXuqDz8ifvy/mpEgxWmvyXvBge0lx7tILeXEriNq8=",
  "sha256-fupW0jg1bGIMraLcFmCbXQtFQgY9ifly2BKaIprr3k4=",
  "sha256-OLwBk0+JmrScDpaGd0ZIhpJd1PtWc0/nixFMHJ4bs+8=",
  "sha256-Pds5w7eiAc2WojT9Swog7XK6IOZAEOTrCZgyitX3lVg=",
  "sha256-rQ7T5lX8OsxiafXK417yyV9QV1rAf0wDp0pBBK7Maak=",
  "sha256-7tgpCLdLQDN+3GSBaNqkg41lJ7iuVXJu93X1pYv5Q7M=",
  "sha256-CgkaXvphDhRW6w9XIvpCkFhpKGEfjYuuhlU1Vf/DEQ4=",
  "sha256-sEf+dtYukwDKUqGBZgLipSNJxZhoxO1oUEGB7OKt/xs=",
  "sha256-Ehzu+pBNXg5sTPepAfbNDbgc4FCqqMWc7rSXDuPY7oI=",
  "sha256-Qc9vXcBZ1KpOUbnxuaaldk9E9lHvyv2J7RtEcuyg+t4=",
  "sha256-MRdEPgiBWdeUAnqPskHaWBqif/x4Tak3Egiw4ma0roo=",
  "sha256-3aOHw2l6H6/i0oFgbkgIAQoOzE3Axw4yQe+USjbCFr0=",
  "sha256-IdlC5X6orQSV4JjxQ2WP5iAj4gX2P9WaD+IM9o9bpls=",
  "sha256-rVFfEFNufBp6wI1eR23i73G64gHfxmCVIuwc6GMdtFk=",
  "sha256-CNbkPuabNOX0Wv4/9beubOUCQfCLGdCm2HJLAL7IMzQ=",
  "sha256-rS4J8oOf7paE5xPIN3tf/cRdl0+ZasLA4FnL/h6RNIc=",
  "sha256-KpML+Q5TV65Kx92JPJdFm7V7ihWDG6mRUmr4//0lz5M=",
  "sha256-nQo59An7pKGelfqYUA5M4mYKRILP317NRAoC2BM/DkE=",
  "sha256-iZXJwt04aSwayhFg5dQUhTzJ6A29pvd1Aht/bLic5Rc=",
  "sha256-GOsJu1DaFAwU5ZvzpvZ+fbWmzRttUvspmn2nuKmaIC4=",
  "sha256-RJ2RzvNbi+5rerwSjwDvr9ohZi2XEQ4IIykB3B05Zn0=",
  "sha256-MDE0qAHeN0d4A9wBa0MBmiD5dn+7/xZMlMJ4cZuFmDE=",
  "sha256-WURPHhlYbCtY5Tsi0CGMRcMJBWo4EXPBZSDGe5qW3EU=",
  "sha256-rjJOPV+jYuAwbxOj29h53FMvFEiisruFVqDEStTOIzQ=",
  "sha256-9CERV3qRCGhHLjkudfw8BtjG2Neqc3wZzCUfbfo0B1c=",
  "sha256-aKm0tGqznVi2iHiopUUHgCyBaJuOp91DW2B79tanOjk=",
  "sha256-K+1XG6ae+8l0kFTIL6nksFntwNh+OTddrMlTFTVwmR4=",
  "sha256-SaZChhkF1dTSJCRdREGVpHbP8fM1ICsqYt/xp8JH2fE=",
  "sha256-oswNXvNaRe5RxOMnCTU//ysx1bLOpppo4ysQoScw0jo=",
  "sha256-nbBm1TVbXdsZURCtU+JCTDh97hQBhJTEJ2Uc7Cuo+/w=",
  "sha256-320IcKgtV2ScuO/KFdTYJVlhnXVRFqLxA92AfMNQKUA=",
  "sha256-/L5VEmMzRK4jmHsrkzUREeBAu5ZcYxXxezv4JXXozw8=",
  "sha256-hUVJQ6PwpTq8ZOVhwb/hGpmt/2V1MWuObZRHFuCHMLY=",
  "sha256-g4ZeoN2c8C5hNBSeY9SRm+eHGnaMvSVHdNZslIjGSFA=",
  "sha256-PoQZ5s1Pq7DUC4eAOTawcO3bpqtJ86zYilG2puH+p5w=",
  "sha256-RjhIww4YyZSJV25WMBfq/moYeA7nMjjaaF7CuHdz+qI=",
  "sha256-FwuIaWRqQNWKxFzPGdruXn6YH4x/wLOSvjhLFNS0NgM=",
  "sha256-zaCPTGc65GvIs2Jzz8mb266p9doudUmYSiGbHaLe8HI=",
  "sha256-7Q1TKCctuRLVzD4VJoJIVNsYL4BGePXJj+LAuDU0rp8=",
  "sha256-w1q2iu/JF3JzPhJ5h7JphDJ8Xc+/sGw84fq79442NvY=",
  "sha256-1CQBhs2ebcR6gXKI+7zN9jV2ZMlQLWaH+ARQ2jLIrVM=",
  "sha256-0QhVWbX/fckOezbHUfGcwM16CkY7GYkshOB63BXqASQ=",
  "sha256-N+68ZbvZk7t56W0qjgIrfxuwxb/iCMdGyjqO2/jO9b8=",
  "sha256-2HlKvntyJhCy8qYQAitjP26OOhx958uVP2e2dj8rcgc=",
  "sha256-xDJGcUSpr4Klc2PcyK4nFwSlXzQ/cdyqVUGy3FD3dGM=",
  "sha256-ff9Catwzgms193vRWwbogeWuedg7BwrzPzt4An5p/Hg=",
  "sha256-vRCuoScKKKW/SRuxFtdn9t+1YFv61+kn+05eG5euI6o=",
];
const FILES = [
  "index.html",
  "game.css",
  "title.css",
  "last-look.css",
  "look-ticket.css",
  "heat-check.css",
  "endgame.css",
  "daily-double.css",
  "src/game-clock.js",
  "src/postgame.js",
  "src/daily-double.js",
  "comeback.css",
  "src/comeback.js",
  "src/heat-check.js",
  "media/skyline.webp",
  "media/backboard.webp",
  "media/takeoff.webp",
  "media/wordmark.webp",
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
  "src/playbook.js",
  "src/last-look.js",
  "src/look-ticket.js",
  "src/look-replay.js",
  "src/rewind.js",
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
