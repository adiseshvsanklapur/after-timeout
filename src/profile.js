// The House League profile belongs to this device, independently of either career slot.
export const PROFILE_PREFIX = "rimwake.profile.v1.";
export const COSMETICS = Object.freeze({
  baseline: { title: "Baseline", xp: 0 },
  orbit: { title: "Orbit", xp: 20 },
  flight: { title: "Flight", xp: 60 },
  eclipse: { title: "Eclipse", xp: 120 },
});
const rewards = { dailyFive: 20, daily: 10, quick: 10, career: 10, playerGame: 10, friend: 10 };
const idPattern = /^[0-9a-f]{16}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeProfileName(value) {
  if (typeof value !== "string" || value.length > 120 || /[\p{C}<>]/u.test(value)) return "";
  const name = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  return [...name].length <= 20 && /[\p{L}\p{N}\p{S}]/u.test(name) ? name : "";
}

export function validPublicProfile(profile) {
  return Boolean(
    profile &&
      typeof profile.id === "string" &&
      idPattern.test(profile.id) &&
      typeof profile.name === "string" &&
      profile.name.length > 0 &&
      sanitizeProfileName(profile.name) === profile.name &&
      typeof profile.cosmetic === "string" &&
      Object.hasOwn(COSMETICS, profile.cosmetic) &&
      (profile.rev === undefined || (Number.isSafeInteger(profile.rev) && profile.rev >= 0)),
  );
}

function createId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function readAward(serialized) {
  if (!serialized) return { count: 0, day: "" };
  try {
    const record = JSON.parse(serialized);
    if (
      record &&
      Number.isSafeInteger(record.count) &&
      record.count > 0 &&
      record.count <= 365000 &&
      typeof record.day === "string" &&
      datePattern.test(record.day)
    )
      return record;
  } catch {
    // A damaged entry affects only its own mode.
  }
  return { count: 0, day: "" };
}

export function createProfileStore(
  storage,
  { today = () => new Date().toISOString().slice(0, 10) } = {},
) {
  const cached = new Map(),
    pending = new Set();
  let readable = Boolean(storage);
  function get(field) {
    if (storage && !pending.has(field)) {
      try {
        const value = storage.getItem(PROFILE_PREFIX + field);
        readable = true;
        if (value != null) cached.set(field, value);
        else cached.delete(field);
      } catch {
        readable = false;
      }
    }
    return cached.get(field) ?? null;
  }
  function set(field, value) {
    cached.set(field, value);
    try {
      storage.setItem(PROFILE_PREFIX + field, value);
      pending.delete(field);
    } catch {
      pending.add(field);
    }
  }
  function read() {
    let id = get("id");
    if (!id || !idPattern.test(id)) {
      id = createId();
      set("id", id);
    }
    let appearance;
    try {
      appearance = JSON.parse(get("appearance"));
    } catch {
      // A damaged card can be customized again without losing identity or XP.
    }
    if (!validPublicProfile({ ...appearance, id })) appearance = null;
    const name = appearance?.name ?? "Rookie " + id.slice(-4).toUpperCase();
    let xp = 0;
    for (const [mode, amount] of Object.entries(rewards)) {
      xp += readAward(get("xp." + mode)).count * amount;
    }
    const equipped = appearance?.cosmetic;
    const cosmetic =
      Object.hasOwn(COSMETICS, equipped) && COSMETICS[equipped].xp <= xp ? equipped : "baseline";
    const next = Object.values(COSMETICS).find((c) => c.xp > xp) ?? null;
    return {
      id,
      name,
      cosmetic,
      rev: appearance?.rev ?? 0,
      xp,
      next,
      sessionOnly: !readable || pending.size > 0,
    };
  }
  function publicProfile() {
    const { id, name, cosmetic, rev } = read();
    return { id, name, cosmetic, rev };
  }
  function changeAppearance(current, name, cosmetic) {
    if (name === current.name && cosmetic === current.cosmetic) return true;
    if (current.rev === Number.MAX_SAFE_INTEGER) return false;
    set("appearance", JSON.stringify({ name, cosmetic, rev: current.rev + 1 }));
    return true;
  }
  function rename(value) {
    const name = sanitizeProfileName(value);
    if (!name) return false;
    const current = read();
    return changeAppearance(current, name, current.cosmetic);
  }
  function equip(id) {
    const current = read();
    if (!Object.hasOwn(COSMETICS, id) || current.xp < COSMETICS[id].xp) return false;
    return changeAppearance(current, current.name, id);
  }
  function award(mode, courseDay) {
    const day = today();
    const before = read().xp;
    const unchanged = { xp: before, gained: 0, unlocked: [] };
    if (
      !Object.hasOwn(rewards, mode) ||
      !datePattern.test(day) ||
      (courseDay !== undefined && courseDay !== day)
    ) {
      return unchanged;
    }
    // Each mode has its own lifetime count and latest paid day. Two tabs that finish the
    // same mode today compute the same record. Different modes never overwrite each other.
    const field = "xp." + mode;
    const record = readAward(get(field));
    if (day <= record.day) return unchanged;
    set(field, JSON.stringify({ day, count: record.count + 1 }));
    const xp = before + rewards[mode];
    return {
      xp,
      gained: rewards[mode],
      unlocked: Object.keys(COSMETICS).filter(
        (id) => COSMETICS[id].xp > before && COSMETICS[id].xp <= xp,
      ),
    };
  }
  return { read, publicProfile, rename, equip, award };
}
