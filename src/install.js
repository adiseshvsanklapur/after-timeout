// A new release waits until players close their current game before it activates.
export async function registerGameWorker() {
  if (
    location.protocol === "file:" ||
    !globalThis.isSecureContext ||
    !("serviceWorker" in navigator)
  )
    return null;
  try {
    return await navigator.serviceWorker.register(new URL("./sw.js", document.baseURI), {
      updateViaCache: "none",
    });
  } catch {
    // Private browsing or a storage policy can disable offline installation.
    // The foreground game is already running from the network.
    return null;
  }
}
