// The same 24-unit strokes identify a player's role on the court and in the box.
export const ARCHETYPES = Object.freeze({
  shooter: {
    name: "Sharpshooter",
    cue: "Find this shooter beyond the arc when the defense collapses.",
    path: "M3 17l6-5m-4 9 7-6M8 4h12v12M19 5L8 16",
  },
  slasher: {
    name: "Slasher",
    cue: "Attack a gap off the catch and finish before help arrives.",
    path: "M3 18l10-13-2 8h10L10 21l3-6H6",
  },
  floor: {
    name: "Floor general",
    cue: "Push the pace, turn the corner and find the open teammate.",
    path: "M4 20V13c0-5 4-8 9-8h6m-5-4 5 4-5 4M7 20l5-5h7m-3-3 3 3-3 3",
  },
  wing: {
    name: "Two-way wing",
    cue: "Space the lane on offense and take the perimeter matchup on defense.",
    path: "M3 8h15l-4-4m4 4-4 4M21 16H6l4 4m-4-4 4-4",
  },
  lockdown: {
    name: "Lockdown",
    cue: "Stay in front of the handler, then contest the release.",
    path: "M12 2l8 3v6c0 5-4 8-8 11-4-3-8-6-8-11V5l8-3ZM9 12l2 2 4-5",
  },
  anchor: {
    name: "Paint anchor",
    cue: "Protect the rim and finish inside when a teammate draws help.",
    path: "M7 4h10M12 4v14M3 13v4l9 5 9-5v-4M3 17l4-2m14 2-4-2",
  },
});

export const SCOUT_RATINGS = {
  shoot: "Shooting",
  finish: "Finishing",
  speed: "Speed",
  defense: "Defense",
};

// Active players receive normalized ratings at tipoff. The fallback matches
// the engine's makePlayer() for a saved roster that omits an attribute.
export function scoutingReport(player) {
  const rating = (key) => Math.max(25, Math.min(99, Number(player[key]) || 72));
  const shoot = rating("shoot");
  const finish = rating("finish");
  const speed = rating("speed");
  const defense = rating("defense");
  let role;
  if (Math.min(finish, defense) >= speed + 8 && Math.min(finish, defense) >= shoot + 10) {
    role = "anchor";
  } else if (shoot >= Math.max(speed - 1, finish + 3, defense + 2)) {
    role = "shooter";
  } else if (finish >= Math.max(shoot + 3, speed - 2, defense + 1)) {
    role = "slasher";
  } else if (defense >= Math.max(shoot + 5, speed + 2, finish + 2)) {
    role = "lockdown";
  } else if (speed >= Math.max(shoot + 2, finish + 2, defense + 2)) {
    role = "floor";
  } else {
    role = "wing";
  }
  return {
    role,
    overall: Math.round((shoot + finish + speed + defense) / 4),
    ratings: { shoot, finish, speed, defense },
  };
}

export function archetypeIcon(doc, role) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "archetypeIcon");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(ns, "path");
  path.setAttribute("d", ARCHETYPES[role].path);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}
