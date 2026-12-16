// Pointer distances are CSS pixels, independent of screen density. The shot
// always leaves in the opposite lateral direction to the fingertip's pull.
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export function shotTravel(preferred, startY, viewportHeight, kind = "jump") {
  const full = Number.isFinite(preferred) && preferred > 0 ? preferred : 86;
  const desired = kind === "dunk" ? Math.min(64, full) : full;
  // A pull needs room below the grip, while a dunk needs room above it.
  // Reserve a few pixels for the OS at either edge in short viewports.
  const room = kind === "dunk" ? startY : viewportHeight - startY;
  const remaining = Number.isFinite(room) ? room - 5 : desired;
  return Math.max(1, Math.min(desired, remaining));
}

export function measurePull(originX, originY, x, y, travel, kind = "jump") {
  const dunk = kind === "dunk";
  const dy = dunk ? originY - y : y - originY;
  const distance = Math.max(1, travel);
  const threshold = dunk
    ? Math.min(13, Math.max(6, distance * 0.2))
    : Math.min(10, Math.max(5, distance * 0.14));
  return {
    kind,
    originX,
    originY,
    x,
    y,
    travel: distance,
    power: clamp(dy / distance, 0, 1),
    // Dunk style follows the direction of the swipe at any reach. Use its
    // arming distance as the minimum divisor while the finger is still.
    aim: dunk
      ? clamp((x - originX) / Math.max(threshold, dy), -1, 1)
      : clamp((originX - x) / Math.max(24, Math.min(distance, dy) * 0.82), -1, 1),
    armed: dy >= threshold,
  };
}

export function measurePass(originX, originY, x, y) {
  const dx = x - originX,
    dz = y - originY;
  const distance = Math.hypot(dx, dz);
  const armed = distance >= 16;
  return {
    originX,
    originY,
    x,
    y,
    armed,
    direction: armed ? { x: dx / distance, z: dz / distance } : null,
  };
}
