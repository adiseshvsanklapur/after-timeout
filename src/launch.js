// Local documents can load classic scripts from disk. The hosted game uses
// its native modules, which are also cached by the service worker.
if (location.protocol === "file:") {
  const script = document.createElement("script");
  script.src = new URL("../dist/local-game.js", document.currentScript.src).href;
  document.body.append(script);
} else {
  import("./game.js");
}
