// A Pages site has no signaling server. Two players exchange ICE-complete
// descriptions once, then game messages travel directly over the data channel.
const PUBLIC_GAME = "https://adiseshvsanklapur.github.io/after-timeout/";
const LABEL = "rimwake-match-v1";
const ICE_SERVERS = [{ urls: "stun:stun.cloudflare.com:3478" }];
const MAX_SIGNAL = 32768;
const MAX_MESSAGE = 60 * 1024;
const encoder = new TextEncoder();

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function parseSignal(input, kind) {
  if (typeof input !== "string" || input.length > MAX_SIGNAL + 4096) return null;
  let token = input.trim();
  if (!token.startsWith("RW1.")) {
    try {
      token = new URLSearchParams(new URL(token).hash.slice(1)).get("friend") || "";
    } catch {
      return null;
    }
  }
  if (token.length > MAX_SIGNAL) return null;
  const parts = /^RW1\.([oa])\.([\w-]{22})\.([\w-]+)$/.exec(token);
  if (!parts || parts[1] !== kind) return null;
  try {
    const raw = atob(parts[3].replaceAll("-", "+").replaceAll("_", "/"));
    const sdp = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(raw, (c) => c.charCodeAt(0)),
    );
    // Only a data-channel offer/answer belongs in this game. No media tracks.
    const media = sdp.match(/^m=.+$/gm);
    if (!sdp.startsWith("v=0\r\n") || media?.length !== 1 || !media[0].startsWith("m=application "))
      return null;
    if (!/^a=candidate:/m.test(sdp)) return null;
    return { token, room: parts[2], description: { type: kind === "o" ? "offer" : "answer", sdp } };
  } catch {
    return null;
  }
}

export function readFriendOffer(input) {
  return parseSignal(input, "o")?.token ?? null;
}

function makeSignal(room, description) {
  const kind = description.type === "offer" ? "o" : "a";
  const token = ["RW1", kind, room, base64url(encoder.encode(description.sdp))].join(".");
  if (token.length > MAX_SIGNAL)
    throw Error("The connection details are too long. Try another network.");
  return token;
}

async function gather(peer, description, signal) {
  await peer.setLocalDescription(description);
  if (signal.aborted) throw Error("The friend game was closed.");
  // Some firewalls silently drop STUN. Host candidates can still connect
  // nearby players, so send those after a bounded wait.
  if (peer.iceGatheringState !== "complete") {
    await new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        peer.removeEventListener("icegatheringstatechange", check);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const check = () => {
        if (peer.iceGatheringState === "complete") finish();
      };
      const timer = setTimeout(finish, 5500);
      peer.addEventListener("icegatheringstatechange", check);
      signal.addEventListener("abort", finish, { once: true });
      check();
    });
  }
  if (signal.aborted) throw Error("The friend game was closed.");
  const local = peer.localDescription;
  if (!local || !/^a=candidate:/m.test(local.sdp)) {
    throw Error("This browser found no direct connection. Try the same Wi-Fi or another network.");
  }
  return local;
}

export function createFriendLink({
  onOpen,
  onMessage,
  onClose,
  locationHref = globalThis.location?.href,
  Peer = globalThis.RTCPeerConnection,
  iceServers = ICE_SERVERS,
} = {}) {
  let peer = null,
    channel = null,
    room = "",
    closed = false,
    opened = false,
    deadline,
    reconnect;
  const controller = new AbortController();

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(deadline);
    clearTimeout(reconnect);
    controller.abort();
    channel?.close();
    peer?.close();
  }

  function end(reason) {
    if (closed) return;
    close();
    onClose?.(reason);
  }

  function timeout(ms, reason) {
    clearTimeout(deadline);
    if (!opened && !closed) deadline = setTimeout(() => end(reason), ms);
  }

  function bindChannel(next) {
    if (closed || channel || next.label !== LABEL) {
      next.close();
      return;
    }
    channel = next;
    const notifyOpen = () => {
      if (closed || opened) return;
      opened = true;
      clearTimeout(deadline);
      onOpen?.();
    };
    channel.onopen = notifyOpen;
    channel.onmessage = ({ data }) => {
      if (closed || typeof data !== "string" || data.length > MAX_MESSAGE) return;
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      if (message && typeof message === "object" && !Array.isArray(message)) onMessage?.(message);
    };
    channel.onclose = () => end("Your friend disconnected from the game.");
    channel.onerror = () => end("The friend connection was interrupted. Start a new friend game.");
    if (channel.readyState === "open") notifyOpen();
  }

  function start() {
    if (peer || closed) throw Error("Start a new friend game for a fresh invite.");
    if (!Peer)
      throw Error("This browser cannot connect players. Open the game in a current browser.");
    peer = new Peer({ iceServers });
    peer.ondatachannel = ({ channel: incoming }) => bindChannel(incoming);
    peer.onconnectionstatechange = () => {
      if (closed) return;
      if (peer.connectionState === "failed") {
        end(
          "A direct connection failed. Try the same Wi-Fi or switch networks, then create a new invite.",
        );
      } else if (peer.connectionState === "disconnected") {
        if (!reconnect)
          reconnect = setTimeout(() => end("The connection to your friend was lost."), 8000);
      } else if (peer.connectionState === "connected") {
        clearTimeout(reconnect);
        reconnect = null;
      }
    };
  }

  return {
    async createOffer() {
      start();
      try {
        room = base64url(crypto.getRandomValues(new Uint8Array(16)));
        bindChannel(peer.createDataChannel(LABEL, { ordered: true }));
        const local = await gather(peer, await peer.createOffer(), controller.signal);
        const url = new URL(locationHref);
        const game = url.protocol === "file:" ? new URL(PUBLIC_GAME) : url;
        game.search = "";
        game.hash = "friend=" + makeSignal(room, local);
        timeout(5 * 60_000, "The invite expired. Create a new game to try again.");
        return game.href;
      } catch (error) {
        close();
        throw error;
      }
    },

    async createAnswer(input) {
      const offer = parseSignal(input, "o");
      if (!offer) throw Error("Paste the full Rimwake invite from your friend.");
      start();
      try {
        room = offer.room;
        await peer.setRemoteDescription(offer.description);
        const local = await gather(peer, await peer.createAnswer(), controller.signal);
        timeout(5 * 60_000, "The host did not connect. Ask for a fresh invite.");
        return makeSignal(room, local);
      } catch (error) {
        close();
        throw error;
      }
    },

    async acceptAnswer(input) {
      if (closed || peer?.signalingState !== "have-local-offer")
        throw Error("Open the original host lobby to enter the reply.");
      const reply = parseSignal(input, "a");
      if (!reply) throw Error("Paste the full reply code from your friend.");
      if (reply.room !== room)
        throw Error("That reply belongs to another game. Ask your friend for this invite’s reply.");
      await peer.setRemoteDescription(reply.description);
      timeout(
        35_000,
        "The two networks could not connect directly. Try the same Wi-Fi or switch networks.",
      );
    },

    get connected() {
      return !closed && channel?.readyState === "open";
    },

    send(message) {
      if (closed || channel?.readyState !== "open" || channel.bufferedAmount > 128 * 1024)
        return false;
      try {
        const data = JSON.stringify(message);
        // RTC's negotiated message limit counts bytes, not UTF-16 characters.
        if (typeof data !== "string" || data.length > MAX_MESSAGE) return false;
        const maxSize = Math.min(peer.sctp?.maxMessageSize || MAX_MESSAGE, MAX_MESSAGE);
        if (data.length * 3 > maxSize && encoder.encode(data).length > maxSize) return false;
        channel.send(data);
        return true;
      } catch {
        return false;
      }
    },

    close,
  };
}
