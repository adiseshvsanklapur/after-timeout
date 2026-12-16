// A player's private device key never appears in a shared link or public ranking.
const TOKEN = /^[a-f0-9]{64}$/;
const TICKET = /^[a-f0-9]{32}$/;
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
  fetcher = globalThis.fetch,
}) {
  const page = new URL(pageUrl);
  const worker = "https://rimwake.adivsanklapur.workers.dev";
  const official =
    page.origin === worker ||
    (page.origin === "https://adiseshvsanklapur.github.io" &&
      page.pathname.startsWith("/after-timeout/"));
  let base = official ? worker : endpointBase(cachedEndpoint, pageUrl);
  let client = createWorldClient({ endpoint: base, storage, fetcher });
  let discovering;
  async function discover() {
    if (page.protocol === "file:") return;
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
        client = createWorldClient({ endpoint: base, storage, fetcher });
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
    ready,
    reconnect,
    async board() {
      await ready();
      const attempted = client;
      try {
        const result = await attempted.board();
        if (attempted === client) return result;
      } catch (error) {
        // A cached address can fail while this host is discovering its new one.
        await discovering;
        if (attempted === client) throw error;
      }
      return client.board();
    },
    async start(day) {
      await ready();
      return client.start(day);
    },
    async finish(id, shots) {
      await ready();
      return client.finish(id, shots);
    },
    async rename(name) {
      await ready();
      return client.rename(name);
    },
  };
}

export function createWorldClient({ endpoint, storage, fetcher = globalThis.fetch } = {}) {
  const base = endpointBase(endpoint, globalThis.location?.href);
  const prefix = "rimwake.world.v1." + base + ".";
  const secretKey = prefix + "secret";
  const outbox = prefix + "round.";
  const memory = new Map();
  let joinedHash = null;
  let drain = null;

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
    const timer = setTimeout(() => controller.abort(), 5500);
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
      await request("POST", "players", token);
      joinedHash = token;
    }
    return token;
  }
  function pending() {
    const keys = new Set([...memory.keys()].filter((key) => key.startsWith(outbox)));
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key?.startsWith(outbox)) keys.add(key);
      }
    } catch {
      /* Session-only queue. */
    }
    return [...keys];
  }
  async function submit(key, shots) {
    const token = current();
    if (!token) {
      forget(key);
      throw problem("This round belongs to a different device session.", "SESSION_INVALID", 401);
    }
    try {
      const result = await request("POST", "rounds/" + key.slice(outbox.length), token, { shots });
      forget(key);
      return result;
    } catch (error) {
      if (
        [
          "TICKET_EXPIRED",
          "TICKET_NOT_FOUND",
          "INVALID_ROUND",
          "INVALID_BODY",
          "SESSION_INVALID",
        ].includes(error.code)
      )
        forget(key);
      throw error;
    }
  }
  async function flush() {
    let waiting = null;
    for (const key of pending()) {
      let shots;
      try {
        shots = JSON.parse(get(key));
      } catch {
        forget(key);
        continue;
      }
      try {
        await submit(key, shots);
      } catch (error) {
        if (error.code === "TOO_EARLY") {
          waiting = error;
          continue;
        }
        if (error.status === 0 || error.status >= 500 || error.status === 429) throw error;
      }
    }
    return waiting;
  }
  async function flushPending() {
    drain ??= flush().finally(() => {
      drain = null;
    });
    return drain;
  }
  return {
    configured: Boolean(base),
    async board() {
      // A rate-limited or unavailable write route must leave public reads usable.
      try {
        await flushPending();
      } catch {
        /* The receipt stays in the outbox. */
      }
      const token = current();
      try {
        return await request("GET", "board", token);
      } catch (error) {
        // A saved device secret can predate its first successful online registration.
        if (error.code === "SESSION_INVALID") return request("GET", "board", null);
        throw error;
      }
    },
    async start(day) {
      const waiting = await flushPending();
      if (waiting) throw waiting;
      return request("POST", "rounds", await member(), { day });
    },
    async finish(id, shots) {
      if (!TICKET.test(id) || !Array.isArray(shots) || shots.length !== 5)
        throw problem("This ranked round is incomplete.", "INVALID_ROUND", 400);
      const key = outbox + id;
      save(key, JSON.stringify(shots));
      return submit(key, shots);
    },
    async rename(name) {
      return request("PATCH", "me", await member(), { name });
    },
  };
}
