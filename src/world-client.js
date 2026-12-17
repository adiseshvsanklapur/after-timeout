// A player's private device key never appears in a shared link or public ranking.
const TOKEN = /^[a-f0-9]{64}$/;
const TICKET = /^[a-f0-9]{32}$/;
const worker = "https://rimwake.adivsanklapur.workers.dev";
const onlineModes = { comeback: "comeback", career: "player", franchise: "franchise", dailyFive: "rivals", profile: "profile" };
const problem = (message, code, status = 0, retryAfter = 0) =>
  Object.assign(new Error(message), { code, status, retryAfter });

function endpointBase(endpoint, pageUrl) {
  if (typeof endpoint === "string" && endpoint.trim()) {
    try {
      const url = new URL(endpoint, pageUrl);
      if (
        url.protocol === "https:" ||
        (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
      ) {
        url.search = url.hash = "";
        if (!url.username && !url.password) return url.href.replace(/\/+$/, "");
      }
    } catch {
      /* A missing endpoint leaves local play available. */
    }
  }
  return "";
}

// Both official entry points use the original Worker and its existing players.
// Copies of the game discover their own service through world-config.json.
export function createWorldConnection({
  pageUrl,
  cachedEndpoint,
  saveEndpoint,
  storage,
  profile,
  fetcher = globalThis.fetch,
}) {
  const page = new URL(pageUrl);
  // A file has an opaque origin. Read public scores without handing the reader
  // any device storage, profile or pending receipts. Ranked play stays on HTTPS.
  const file = page.protocol === "file:";
  const publicReader = file ? createWorldClient({ endpoint: worker, fetcher }) : null;
  const official =
    page.origin === worker ||
    (page.origin === "https://adiseshvsanklapur.github.io" &&
      page.pathname.startsWith("/after-timeout/"));
  let base = file ? "" : official ? worker : endpointBase(cachedEndpoint, pageUrl);
  let client = createWorldClient({ endpoint: base, storage, profile, fetcher });
  let discovering;
  async function discover() {
    if (file) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetcher(new URL("world-config.json", page), {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) return;
      const { apiBase } = await response.json();
      if (typeof apiBase !== "string") return;
      const next = endpointBase(apiBase, pageUrl);
      if (!next && apiBase !== "") return;
      if (next !== base) {
        base = next;
        client = createWorldClient({ endpoint: base, storage, profile, fetcher });
      }
      saveEndpoint?.(apiBase);
    } catch {
      // Keep the last usable endpoint and retry on the next visit or reconnect.
    } finally {
      clearTimeout(timer);
    }
  }
  function reconnect() {
    discovering ??= discover().finally(() => {
      discovering = undefined;
    });
    return discovering;
  }
  function ready() {
    return client.configured ? Promise.resolve() : reconnect();
  }
  return {
    get configured() {
      return client.configured;
    },
    rankedPlayUrl(kind) {
      return file && Object.hasOwn(onlineModes, kind) ? worker + "/?mode=" + onlineModes[kind] : null;
    },
    ready,
    reconnect,
    async reconnectProfile() {
      await reconnect();
      if (client.configured && profile?.identity().rev > 0) {
        try {
          await client.syncProfile();
        } catch {
          /* Preserve the most recent device edit. */
        }
      }
    },
    async board(kind) {
      if (publicReader) return publicReader.board(kind);
      await ready();
      const attempted = client;
      try {
        const result = await attempted.board(kind);
        if (attempted === client) return result;
      } catch (error) {
        // A cached address can fail while this host is discovering its new one.
        await discovering;
        if (attempted === client) throw error;
      }
      return client.board(kind);
    },
    async start(day) {
      await ready();
      return client.start(day);
    },
    async finish(id, shots) {
      await ready();
      return client.finish(id, shots);
    },
    async startMatch(kind, fixture) {
      await ready();
      return client.startMatch(kind, fixture);
    },
    async finishMatch(id, replay, onRetry) {
      await ready();
      return client.finishMatch(id, replay, onRetry);
    },
    async syncProfile() {
      await ready();
      return client.syncProfile();
    },
    async rename(name, avatar) {
      await ready();
      return client.rename(name, avatar);
    },
  };
}

export function createWorldClient({ endpoint, storage, profile, fetcher = globalThis.fetch } = {}) {
  const base = endpointBase(endpoint, globalThis.location?.href);
  const prefix = "rimwake.world.v1." + base + ".";
  const secretKey = prefix + "secret";
  const outbox = prefix + "round.";
  const matchOutbox = prefix + "match.";
  const profileKey = prefix + "profile";
  const memory = new Map();
  let joinedHash = null;
  const drains = new Map();
  // Only the latest result screen can be revisited. Keep its callback out of storage.
  let displayedReceipt = null;
  let syncing = null;
  let joinedSelf = null;

  function get(key) {
    if (memory.has(key)) return memory.get(key);
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  function save(key, value) {
    try {
      storage.setItem(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  }
  function forget(key) {
    if (displayedReceipt?.key === key) displayedReceipt = null;
    memory.delete(key);
    try {
      storage?.removeItem(key);
    } catch {
      /* Keep the in-memory result. */
    }
  }
  function current() {
    const value = get(secretKey);
    return TOKEN.test(value) ? value : null;
  }
  async function keyForPlay() {
    if (!base) throw problem("World rankings aren’t connected yet.", "NOT_CONFIGURED");
    const existing = current();
    if (existing) return existing;
    const choose = () => {
      const previous = current();
      if (previous) return previous;
      const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      save(secretKey, token);
      return token;
    };
    return globalThis.navigator?.locks
      ? navigator.locks.request(prefix + "identity", choose)
      : choose();
  }
  async function request(method, path, token, body) {
    if (!base) throw problem("World rankings aren’t connected yet.", "NOT_CONFIGURED");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), path.startsWith("matches") ? 15000 : 5500);
    try {
      const response = await fetcher(base + "/v1/" + path, {
        method,
        headers: {
          ...(token ? { Authorization: "Bearer " + token } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: controller.signal,
      });
      const value = await response.json();
      if (!response.ok)
        throw problem(
          value.message || "Rankings unavailable.",
          value.code || "UNAVAILABLE",
          response.status,
          Number(response.headers.get("Retry-After")) || 0,
        );
      return value;
    } catch (error) {
      if (typeof error.code === "string" && typeof error.status === "number") throw error;
      throw problem("World rankings are offline. Try again when connected.", "UNAVAILABLE");
    } finally {
      clearTimeout(timer);
    }
  }
  async function member() {
    const token = await keyForPlay();
    if (joinedHash !== token) {
      const result = await request("POST", "players", token);
      joinedSelf = result.self;
      joinedHash = token;
    }
    return token;
  }
  function profileStamp(player) {
    return JSON.stringify([player.name, player.avatar, player.rev]);
  }
  async function publishProfile() {
    const token = await member();
    let local = profile.identity();
    // Older clients could set a public name before saving it on the device.
    if (
      !get(profileKey) &&
      local.rev === 0 &&
      joinedSelf?.name &&
      !/^Player [A-F0-9]{6}$/.test(joinedSelf.name)
    ) {
      profile.rename(joinedSelf.name, joinedSelf.avatar ?? local.avatar);
      local = profile.identity();
    }
    let stamp = profileStamp(local);
    while (get(profileKey) !== stamp) {
      const response = await request("PATCH", "me", token, {
        name: local.name,
        avatar: local.avatar,
      });
      joinedSelf = response.self;
      save(profileKey, stamp);
      // Editing during a slow save must send the last choice too.
      local = profile.identity();
      stamp = profileStamp(local);
    }
  }
  function syncProfile() {
    if (!profile) return Promise.resolve();
    if (!syncing) {
      // Serialize network writes across tabs. A tab checks the shared local edit
      // inside the lock, so a delayed response cannot publish an older portrait.
      const task = globalThis.navigator?.locks
        ? navigator.locks.request(prefix + "profile-sync", publishProfile)
        : publishProfile();
      syncing = task.finally(() => {
        syncing = null;
      });
    }
    return syncing;
  }
  async function playerForMatch() {
    const token = await member();
    if (profile) {
      try {
        await syncProfile();
      } catch {
        /* Retry on the next connected game or standings visit. */
      }
    }
    return token;
  }
  function pending(box) {
    const keys = new Set([...memory.keys()].filter((key) => key.startsWith(box)));
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key?.startsWith(box)) keys.add(key);
      }
    } catch {
      /* Session-only queue. */
    }
    return [...keys];
  }
  async function submit(box, key, payload) {
    const token = current();
    if (!token) {
      forget(key);
      throw problem("This result belongs to a different device session.", "SESSION_INVALID", 401);
    }
    try {
      const isMatch = box === matchOutbox;
      const route = (isMatch ? "matches/" : "rounds/") + key.slice(box.length);
      const result = await request("POST", route, token, isMatch ? payload : { shots: payload });
      forget(key);
      return result;
    } catch (error) {
      if (error.status >= 400 && error.status < 500 && error.status !== 429) forget(key);
      throw error;
    }
  }
  async function flush(box) {
    let waiting = null;
    for (const key of pending(box)) {
      let payload;
      try {
        payload = JSON.parse(get(key));
      } catch {
        forget(key);
        continue;
      }
      const display = displayedReceipt?.key === key ? displayedReceipt.onRetry : null;
      try {
        const receipt = await submit(box, key, payload);
        if (display) queueMicrotask(() => display(receipt));
      } catch (error) {
        if (error.code === "TOO_EARLY") waiting = error;
        else if (error.status === 0 || error.status >= 500 || error.status === 429) throw error;
        else if (display) queueMicrotask(() => display(null, error));
      }
    }
    return waiting;
  }
  function flushPending(box) {
    if (!drains.has(box))
      drains.set(
        box,
        flush(box).finally(() => drains.delete(box)),
      );
    return drains.get(box);
  }
  return {
    configured: Boolean(base),
    syncProfile,
    async board(kind = "dailyFive") {
      if (!["dailyFive", "comeback", "career", "franchise"].includes(kind))
        throw problem("Unknown leaderboard.", "INVALID_BOARD", 400);
      const dailyFive = kind === "dailyFive";
      const path = dailyFive ? "board?logos=1" : "boards/" + kind;
      // A rate-limited or unavailable write route must leave public reads usable.
      try {
        await flushPending(dailyFive ? outbox : matchOutbox);
      } catch {
        /* The receipt stays in the outbox. */
      }
      if (profile && (current() || profile.identity().rev > 0)) {
        try {
          await syncProfile();
        } catch {
          /* Leave public reads available. */
        }
      }
      const token = current();
      try {
        return await request("GET", path, token);
      } catch (error) {
        // A saved device secret can predate its first successful online registration.
        if (error.code === "SESSION_INVALID") return request("GET", path, null);
        throw error;
      }
    },
    async start(day) {
      const waiting = await flushPending(outbox);
      if (waiting) throw waiting;
      return request("POST", "rounds", await playerForMatch(), { day });
    },
    async finish(id, shots) {
      if (!TICKET.test(id) || !Array.isArray(shots) || shots.length !== 5)
        throw problem("This ranked round is incomplete.", "INVALID_ROUND", 400);
      const key = outbox + id;
      save(key, JSON.stringify(shots));
      return submit(outbox, key, shots);
    },
    async startMatch(kind, fixture) {
      await flushPending(matchOutbox).catch(() => {});
      return request("POST", "matches", await playerForMatch(), { kind, fixture });
    },
    async finishMatch(id, replay, onRetry) {
      if (!TICKET.test(id) || !Number.isInteger(replay?.tick) || !Array.isArray(replay.changes))
        throw problem("This ranked match is incomplete.", "INVALID_MATCH", 400);
      const key = matchOutbox + id;
      displayedReceipt = onRetry ? { key, onRetry } : null;
      const payload = { tick: replay.tick, changes: replay.changes };
      save(key, JSON.stringify(payload));
      return submit(matchOutbox, key, payload);
    },
    async rename(name, avatar) {
      return request("PATCH", "me", await member(), { name, avatar });
    },
  };
}
