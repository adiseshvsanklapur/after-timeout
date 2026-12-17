// A normal bookmark may still be controlled by a previous offline worker.
// Open the matched public edition when reachable. The installed modules
// can still start the game when the network is unavailable.
openGame(new URL("../", document.currentScript.src));

async function openGame(root) {
  const official = root.href === "https://rimwake.adivsanklapur.workers.dev/" ||
    root.href === "https://adiseshvsanklapur.github.io/after-timeout/";
  const homepage = location.pathname === root.pathname ||
    location.pathname === new URL("index.html", root).pathname;
  if (official && homepage && navigator.onLine !== false) {
    const url = new URL(root.hostname.endsWith(".workers.dev") ? "play" : "play.html", root);
    try {
      const response = await fetch(url.href, {
        method: "HEAD", cache: "no-cache", redirect: "error", signal: AbortSignal.timeout(3500),
      });
      if (response.ok && response.headers.get("Content-Type")?.includes("text/html")) {
        url.search = location.search;
        url.hash = location.hash;
        location.replace(url.href);
        return;
      }
    } catch {
      // The saved edition remains playable on a plane or a stalled connection.
    }
  }
  const script = document.createElement("script");
  if (location.protocol === "file:") {
    script.src = new URL("dist/local-game.js", root).href;
  } else {
    script.type = "module";
    script.src = new URL("src/game.js", root).href;
  }
  document.body.append(script);
}
