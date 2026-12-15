// Pointer distances are CSS pixels, independent of screen density. The shot
// always leaves in the opposite lateral direction to the fingertip's pull.
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export function shotTravel(preferred, startY, viewportHeight) {
  const desired = Number.isFinite(preferred) && preferred > 0 ? preferred : 86;
  // A thumb can start at the bottom of the grip. Reserve the last few pixels
  // for the OS and keep full power reachable on short landscape screens.
  const remaining = Number.isFinite(viewportHeight) ? viewportHeight - startY - 5 : desired;
  return Math.max(1, Math.min(desired, remaining));
}

export function measurePull(originX, originY, x, y, travel) {
  const dy = y - originY;
  const distance = Math.max(1, travel);
  const threshold = Math.min(10, Math.max(5, distance * 0.14));
  return {
    originX,
    originY,
    x,
    y,
    travel: distance,
    power: clamp(dy / distance, 0, 1),
    aim: clamp((originX - x) / (distance * 0.7), -1, 1),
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
