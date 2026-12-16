// Shared Daily Five links retain their legacy cosmetic field independently of the public portrait.
export const PROFILE_PREFIX = "rimwake.profile.v1.";
const legacyFinishes = new Set(["baseline", "orbit", "flight", "eclipse"]);
const legacyRewards = {
  dailyFive: 20,
  daily: 10,
  quick: 10,
  career: 10,
  playerGame: 10,
  friend: 10,
};
export const MILESTONES = [
  {
    id: "gameWinner",
    xp: 50,
    title: "Game Winner",
    description:
      "A larger release target on go-ahead shots in the final 10 seconds of a career game.",
  },
  {
    id: "catchAndShoot",
    xp: 150,
    title: "Catch & Shoot",
    description: "A larger release target on an open career jumper just after a teammate’s pass.",
  },
  {
    id: "rimEcho",
    xp: 500,
    title: "Rim Echo",
    description: "Your career dunks send a ripple through the scoring animation.",
  },
  {
    id: "afterglow",
    xp: 1000,
    title: "Afterglow",
    description:
      "Your career threes light up the scoring call. A new colorway arrives every 1,000 XP.",
  },
];
export function progressionAt(xp) {
  const tier = Math.floor(xp / 1000);
  const encore = (n) => ({
    xp: n * 1000,
    title: "Afterglow " + n,
    description: "A new colorway for your career threes.",
  });
  const nextMilestone = MILESTONES.find((m) => m.xp > xp) ?? encore(tier + 1);
  const milestones = [...MILESTONES];
  if (tier > 1) milestones.push(encore(tier));
  if (tier >= 1) milestones.push(nextMilestone);
  return { milestones, nextMilestone };
}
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
      legacyFinishes.has(profile.cosmetic) &&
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
  const earnedPrefix = "earned.";
  const archivePrefix = "total.";
  function earnedFields() {
    const fields = new Set(
      [...cached.keys()].filter((k) => k.startsWith(earnedPrefix) || k.startsWith(archivePrefix)),
    );
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (
          key?.startsWith(PROFILE_PREFIX + earnedPrefix) ||
          key?.startsWith(PROFILE_PREFIX + archivePrefix)
        )
          fields.add(key.slice(PROFILE_PREFIX.length));
      }
    } catch {
      /* The session still owns its receipts. */
    }
    return fields;
  }
  function earnedXP() {
    const days = new Map();
    for (const field of earnedFields()) {
      const record = field.startsWith(earnedPrefix);
      const day = field.slice(record ? earnedPrefix.length : archivePrefix.length).split(".")[0];
      if (!datePattern.test(day)) continue;
      const bucket = days.get(day) ?? { total: 0, receipts: [] };
      days.set(day, bucket);
      const value = Number(get(field));
      if (!Number.isSafeInteger(value) || value <= 0 || (record && value > 20)) continue;
      if (record) {
        bucket.total += value;
        bucket.receipts.push(field);
      }
    }
    let xp = 0;
    const yesterday = Date.parse(today()) - 86400000;
    for (const [day, bucket] of days) {
      const existing = Number(get(archivePrefix + day));
      const total = Math.max(Number.isSafeInteger(existing) ? existing : 0, bucket.total);
      xp += total;
      // Closed days accept no new runs. Write the aggregate before removing any
      // receipts, so interruption and concurrent compaction keep the full total.
      if (Date.parse(day) < yesterday && bucket.receipts.length) {
        const archive = archivePrefix + day;
        set(archive, String(Math.max(total, Number(get(archive)) || 0)));
        if (pending.has(archive)) continue;
        for (const field of bucket.receipts) {
          try {
            storage.removeItem(PROFILE_PREFIX + field);
            cached.delete(field);
            pending.delete(field);
          } catch {
            /* The larger of the two representations is used until cleanup succeeds. */
          }
        }
      }
    }
    return xp;
  }
  function identity() {
    let id = get("id");
    if (!id || !idPattern.test(id)) {
      id = createId();
      set("id", id);
    }
    let appearance;
    try {
      appearance = JSON.parse(get("appearance"));
    } catch {
      /* Recover the default name. */
    }
    if (!validPublicProfile({ ...appearance, id })) appearance = null;
    const name = appearance?.name ?? "Player " + id.slice(-4).toUpperCase();
    const avatar = appearance?.avatar;
    return {
      id,
      name,
      rev: appearance?.rev ?? 0,
      avatar: Number.isInteger(avatar) && avatar >= 0 && avatar < 8 ? avatar : 0,
    };
  }
  function read() {
    const player = identity();
    let xp = earnedXP();
    for (const [mode, amount] of Object.entries(legacyRewards))
      xp += readAward(get("xp." + mode)).count * amount;
    return {
      ...player,
      xp,
      ...progressionAt(xp),
      sessionOnly: !readable || pending.size > 0,
    };
  }
  function publicProfile() {
    const { id, name, rev } = identity();
    return { id, name, cosmetic: "baseline", rev };
  }
  function rename(value, avatar) {
    const name = sanitizeProfileName(value);
    if (!name) return false;
    const current = identity();
    const portrait = avatar === undefined ? current.avatar : avatar;
    if (!Number.isInteger(portrait) || portrait < 0 || portrait > 7) return false;
    if (current.name === name && current.avatar === portrait) return true;
    if (current.rev === Number.MAX_SAFE_INTEGER) return false;
    set(
      "appearance",
      JSON.stringify({ name, avatar: portrait, cosmetic: "baseline", rev: current.rev + 1 }),
    );
    return true;
  }
  function award(mode, options) {
    const before = read();
    const unchanged = { xp: before.xp, gained: 0, unlocked: [] };
    if (!options || typeof options !== "object" || Array.isArray(options)) return unchanged;
    const { id, day = today(), makes = 0 } = options;
    if (
      typeof mode !== "string" ||
      !Object.hasOwn(legacyRewards, mode) ||
      typeof id !== "string" ||
      !/^[a-zA-Z0-9/:._-]{1,200}$/.test(id) ||
      day !== today() ||
      !datePattern.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      get(archivePrefix + day) !== null
    )
      return unchanged;
    if (mode === "dailyFive" && (!Number.isInteger(makes) || makes < 0 || makes > 5))
      return unchanged;
    const field = earnedPrefix + day + "." + mode + "." + id;
    const gained = mode === "dailyFive" ? 10 + 2 * makes : 10;
    if (get(field) !== null) return unchanged;
    set(field, String(gained));
    const xp = before.xp + gained;
    const unlocked = progressionAt(xp)
      .milestones.filter((m) => m.xp > before.xp && m.xp <= xp)
      .map((m) => m.title);
    return { xp, gained, unlocked };
  }
  return { read, identity, publicProfile, rename, award };
}
