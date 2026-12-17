import { measurePass, measurePull, shotTravel } from "./gesture.js";
import { timedShotPower, shotTiming } from "./engine.js";

const BINDINGS = new Map([
  ["KeyW", "up"],
  ["ArrowUp", "up"],
  ["KeyS", "down"],
  ["ArrowDown", "down"],
  ["KeyA", "left"],
  ["ArrowLeft", "left"],
  ["KeyD", "right"],
  ["ArrowRight", "right"],
  ["KeyJ", "pass"],
  ["KeyK", "shoot"],
  ["Space", "shoot"],
  ["KeyL", "steal"],
  ["ShiftLeft", "sprint"],
  ["ShiftRight", "sprint"],
  ["KeyP", "pause"],
  ["Escape", "pause"],
  ["KeyQ", "screen"],
]);

function neutral() {
  return {
    x: 0,
    z: 0,
    pass: false,
    shoot: false,
    action: false,
    switch: false,
    sprint: false,
    screen: false,
    contest: false,
    steal: false,
  };
}

// Tapes store world directions. An aimed pass borrows the movement vector
// only for the tick on which the engine actually processes a pass.
export function screenToCourt(input, possession) {
  const forward = possession === 1 ? -1 : 1;
  const { passAim, ...controls } = input;
  const aim = controls.pass && passAim ? passAim : controls;
  return { ...controls, x: -aim.z * forward || 0, z: aim.x * forward || 0 };
}

export function createInputs({
  stick,
  knob,
  touchRoot,
  shotSurface,
  isActive,
  onPause,
  getPossession,
  getShooterId = () => (getPossession() === 0 ? "home" : null),
  getShotMode = () => "jump",
  getShotCenter = () => 0,
  getShotTiming = () => shotTiming(null),
  getDefender = () => null,
  now = () => performance.now(),
  canCallPass = () => false,
}) {
  const document = touchRoot.ownerDocument;
  const win = document.defaultView;
  const controller = new AbortController();
  const heldKeys = new Set();
  const keyShots = new Set();
  const pointers = new Map();
  const grip = touchRoot.querySelector('[data-input="shoot"]');
  const keyButtons = new Map(["pass", "steal", "shoot", "screen"].map(action =>
    [action, touchRoot.querySelector('[data-input="' + action + '"]')]
  ));
  function showKey(action, down) {
    const button = keyButtons.get(action);
    if (!button) return;
    if (down) button.dataset.keyHeld = "true";
    else delete button.dataset.keyHeld;
  }
  let edges = neutral();
  let queuedDefense = null;
  let timed = null,
    cancelKeyShot = false,
    stickId = null,
    stickGeometry = null,
    stickX = 0,
    stickZ = 0;
  let drawing = null,
    passing = null,
    releasedShot = null,
    releasedPass = null;

  const listen = (target, type, listener) =>
    target.addEventListener(type, listener, { signal: controller.signal, passive: false });
  const valid = (gesture) => Boolean(gesture && isActive() && getShooterId() === gesture.owner);

  const axis = (positive, alternate, negative, other) =>
    Number(heldKeys.has(positive) || heldKeys.has(alternate)) -
    Number(heldKeys.has(negative) || heldKeys.has(other));
  const clampAim = (value) => Math.max(-1, Math.min(1, value));
  const lateralAxis = () => clampAim(axis("KeyD", "ArrowRight", "KeyA", "ArrowLeft") + stickX);

  // The final power sample from this gather drives the preview, the shot and
  // its replay. Network delay never charges a friend's shot for them.
  function timedSample() {
    const time = now();
    const lateral = lateralAxis();
    if (Math.abs(lateral) < 0.05) timed.canSteer = true;
    const sideways = timed.canSteer ? lateral : 0;
    timed.aim = timed.kind === "dunk"
      ? sideways
      : clampAim(timed.aim + sideways * 1.3 * (time - timed.lastTime) / 1000);
    timed.lastTime = time;
    const elapsed = (time - timed.start) / 1000;
    const expired = elapsed > timed.timing.duration + 0.08;
    const power = timedShotPower(elapsed, timed.timing);
    return {
      kind: timed.kind,
      power,
      expired,
      aim: timed.aim,
      armed: true,
      timed: true,
    };
  }

  function endTimed(source, release) {
    if (!keyShots.delete(source) || keyShots.size || !timed) return;
    if (release && valid(timed)) {
      releasedShot = { owner: timed.owner, value: shotCommand(timedSample(), "release") };
    } else {
      cancelKeyShot = true;
    }
    timed = null;
  }

  // A reach or contest just before recovery ends is applied on the next
  // available tick. The replay/network records that tick's actual command.
  function defend(action) {
    const p = getDefender();
    queuedDefense = null;
    if (!p?.cooldown) edges[action] = true;
    else if (p.cooldown <= 0.15)
      queuedDefense = { action, id: p.id, expires: now() + 230 };
  }

  function press(action, source) {
    if (action === "shoot" && getPossession() === 0) {
      const owner = getShooterId();
      if (drawing || passing || owner == null) return;
      if (!timed) {
        const sprint = heldKeys.has("ShiftLeft") || heldKeys.has("ShiftRight");
        const kind = getShotMode() === "dunk" ? (sprint ? "dunk" : "layup") : "jump";
        const start = now();
        // A held movement direction before the gather should never pull an
        // otherwise straight shot off line. Steer after planting the feet.
        timed = {
          owner, kind, start, timing: getShotTiming(kind),
          lastTime: start,
          aim: getShotCenter(kind),
          canSteer: kind === "dunk" || Math.abs(lateralAxis()) < 0.05,
        };
      }
      keyShots.add(source);
    } else if (action === "shoot") {
      defend("contest");
    } else if (action === "steal") {
      if (getPossession() === 1) defend("steal");
    } else if (action === "pass") {
      if (getPossession() === 1) edges.switch = true;
      else edges.pass = true;
    } else if (action === "screen") {
      edges.screen = true;
    }
  }

  listen(win, "keydown", (e) => {
    const action = BINDINGS.get(e.code);
    if (!action || !isActive() || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
    const target = e.target;
    if (target?.closest?.('dialog[open], input, textarea, select, [contenteditable="true"]'))
      return;
    // A focused action button supports its standard Space/Enter activation.
    // Space on the court is the separate hold-and-release shot shortcut.
    if (e.code === "Space" && target?.closest?.("button, a[href]")) return;
    e.preventDefault();
    if (e.repeat || heldKeys.has(e.code)) return;
    if (action === "pause") {
      clear();
      onPause?.();
      return;
    }
    if (timed) timedSample();
    heldKeys.add(e.code);
    showKey(action, true);
    press(action, e.code);
  });
  listen(win, "keyup", (e) => {
    if (timed) timedSample();
    if (heldKeys.delete(e.code)) {
      const action = BINDINGS.get(e.code);
      if (![...heldKeys].some(code => BINDINGS.get(code) === action)) showKey(action, false);
      if (isActive()) e.preventDefault();
      endTimed(e.code, true);
    }
  });

  function updateStick(e) {
    if (timed) timedSample();
    const { centerX, centerY, radius, travel } = stickGeometry;
    if (!radius) return;
    const x = (e.clientX - centerX) / radius;
    const z = (e.clientY - centerY) / radius;
    const length = Math.hypot(x, z),
      scale = Math.max(1, length);
    stickX = length < 0.13 ? 0 : x / scale;
    stickZ = length < 0.13 ? 0 : z / scale;
    knob.style.transform = `translate(-50%,-50%) translate(${stickX * travel}px,${stickZ * travel}px)`;
  }

  function capture(e, element) {
    e.preventDefault();
    pointers.set(e.pointerId, element);
    if (element === stick || element.dataset.input) element.dataset.held = "true";
    try {
      element.setPointerCapture?.(e.pointerId);
    } catch {
      /* Window release remains available. */
    }
  }

  function drop(pointerId, released = false) {
    const element = pointers.get(pointerId);
    if (!element) return;
    pointers.delete(pointerId);
    endTimed(pointerId, released);
    if (![...pointers.values()].includes(element)) delete element.dataset.held;
    if (drawing?.id === pointerId) drawing = null;
    if (passing?.id === pointerId) passing = null;
    if (stickId === pointerId) {
      stickId = null;
      stickGeometry = null;
      stickX = stickZ = 0;
      knob.style.transform = "";
    }
    if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
  }

  function beginShot(e, element) {
    const owner = getShooterId();
    if (owner == null || drawing || passing) return;
    const preferred = parseFloat(
      win.getComputedStyle(grip || element).getPropertyValue("--draw-travel"),
    );
    const atRim = getShotMode() === "dunk";
    const downTravel = shotTravel(preferred, e.clientY, win.innerHeight);
    const upTravel = atRim ? shotTravel(preferred, e.clientY, win.innerHeight, "dunk") : 0;
    if (Math.max(downTravel, upTravel) < 15) return;
    capture(e, element);
    // Starting a drag replaces any held keyboard shot without releasing it.
    cancelKeyShot ||= timed != null;
    keyShots.clear();
    timed = null;
    drawing = {
      id: e.pointerId,
      owner,
      downTravel,
      upTravel,
      timing: getShotTiming(atRim ? "layup" : "jump"),
      armedAt: null,
      center: getShotCenter(atRim ? "layup" : "jump"),
      value: measurePull(
        e.clientX,
        e.clientY,
        e.clientX,
        e.clientY,
        downTravel,
        atRim ? "finish" : "jump",
      ),
    };
  }

  listen(touchRoot, "pointerdown", (e) => {
    if (!isActive() || e.button > 0 || pointers.has(e.pointerId)) return;
    const button = e.target.closest?.("[data-input]");
    if (stick.contains(e.target)) {
      if (stickId !== null) return;
      const bounds = stick.getBoundingClientRect();
      stickGeometry = {
        centerX: bounds.left + bounds.width / 2,
        centerY: bounds.top + bounds.height / 2,
        radius: Math.min(bounds.width, bounds.height) * 0.39,
        travel: Math.max(0, (bounds.width - knob.getBoundingClientRect().width) / 2 - 3),
      };
      capture(e, stick);
      stickId = e.pointerId;
      updateStick(e);
    } else if (button) {
      if (button.disabled) return;
      const action = button.dataset.input;
      if (action === "shoot" && getPossession() === 0) {
        if (e.pointerType === "mouse") {
          capture(e, button);
          press(action, e.pointerId);
        } else beginShot(e, button);
      } else if (action === "pass" && getPossession() === 0) {
        const owner = getShooterId();
        if (owner == null) {
          if (canCallPass()) {
            capture(e, button);
            edges.pass = true;
          }
          return;
        }
        if (passing) return;
        if (drawing) drop(drawing.id);
        capture(e, button);
        passing = {
          id: e.pointerId,
          owner,
          value: measurePass(e.clientX, e.clientY, e.clientX, e.clientY),
        };
      } else {
        capture(e, button);
        press(action, e.pointerId);
      }
    }
  });

  if (shotSurface) {
    listen(shotSurface, "pointerdown", (e) => {
      if (e.button > 0 || !isActive() || getPossession() !== 0) return;
      if (e.pointerType === "mouse" || e.pointerType === "pen") beginShot(e, shotSurface);
    });
    listen(shotSurface, "lostpointercapture", (e) => drop(e.pointerId));
  }

  function pointerSample() {
    const value = drawing.value;
    if (value.kind === "dunk") return value;
    const aim = clampAim(drawing.center + value.aim);
    const { timedWeight, duration } = drawing.timing;
    if (!timedWeight) return { ...value, aim };
    // The first deliberate downward movement starts the rise. At the center
    // stripe timing supplies all the power; the finger is still free to steer.
    const elapsed = drawing.armedAt == null ? 0 : (now() - drawing.armedAt) / 1000;
    const rise = Math.min(1, elapsed / duration);
    return { ...value, aim, power: value.power + (rise - value.power) * timedWeight,
      timed: timedWeight >= 0.5 && value.armed };
  }

  function shotCommand({ kind, power, aim }, phase) {
    // Plant the feet while the thumb chooses its first direction at the rim.
    // A zero-reach gather can become a dunk and can never release by itself.
    if (kind === "finish") return { phase: "aim", power: 0, aim: 0, kind: "layup" };
    const sample = { phase, power, aim };
    if (kind !== "jump") sample.kind = kind;
    return sample;
  }

  function move(e) {
    if (e.pointerId === stickId) {
      updateStick(e);
    } else if (e.pointerId === drawing?.id) {
      if (!valid(drawing)) {
        drop(e.pointerId);
        return;
      }
      const { originX, originY, kind, travel } = drawing.value;
      if (kind === "finish") {
        const dunk = e.clientY < originY;
        const reach = dunk ? drawing.upTravel : drawing.downTravel;
        const pull = measurePull(
          originX,
          originY,
          e.clientX,
          e.clientY,
          reach,
          dunk ? "dunk" : "layup",
        );
        // Wait for a deliberate direction, then keep that choice for this stroke.
        // Drifting through the grip cancels it instead of reversing the finish.
        drawing.value =
          pull.armed && reach >= 15 ? pull : { ...pull, kind: "finish", armed: false };
      } else {
        drawing.value = measurePull(originX, originY, e.clientX, e.clientY, travel, kind);
      }
      if (drawing.value.armed) drawing.armedAt ??= now();
      else drawing.armedAt = null;
    } else if (e.pointerId === passing?.id) {
      if (!valid(passing)) {
        drop(e.pointerId);
        return;
      }
      const { originX, originY } = passing.value;
      passing.value = measurePass(originX, originY, e.clientX, e.clientY);
    } else return;
    e.preventDefault();
  }
  listen(win, "pointermove", move);
  listen(win, "pointerup", (e) => {
    // A fast flick may arrive wholly between paints, including a final
    // coordinate only present on pointerup. Queue it until the next sim tick.
    if (e.pointerId === drawing?.id || e.pointerId === passing?.id) move(e);
    if (e.pointerId === drawing?.id && valid(drawing) && drawing.value.armed) {
      releasedShot = { owner: drawing.owner, value: shotCommand(pointerSample(), "release") };
    }
    if (e.pointerId === passing?.id && valid(passing)) {
      releasedPass = { owner: passing.owner, aim: passing.value.direction };
    }
    drop(e.pointerId, true);
  });
  listen(win, "pointercancel", (e) => drop(e.pointerId));
  listen(touchRoot, "lostpointercapture", (e) => drop(e.pointerId));
  listen(touchRoot, "click", (e) => {
    const button = e.target.closest?.("[data-input]");
    if (!button || button.disabled || e.detail !== 0 || !isActive()) return;
    // Switches and screen readers can activate a button without a pointer
    // or keyup. Two activations give the player control of the release.
    if (button.dataset.input === "shoot" && keyShots.has("activation")) {
      endTimed("activation", true);
      return;
    }
    press(button.dataset.input, "activation");
  });

  function clear() {
    queuedDefense = null;
    for (const code of heldKeys) showKey(BINDINGS.get(code), false);
    heldKeys.clear();
    cancelKeyShot ||= timed != null;
    keyShots.clear();
    timed = null;
    for (const id of [...pointers.keys()]) drop(id);
    edges = neutral();
    drawing = passing = releasedShot = releasedPass = null;
  }

  listen(win, "blur", clear);
  listen(win, "resize", clear);
  listen(document, "visibilitychange", () => {
    if (document.hidden) clear();
  });

  function poll() {
    if (!isActive()) {
      clear();
      return neutral();
    }
    if (drawing && !valid(drawing)) drop(drawing.id);
    if (passing && !valid(passing)) drop(passing.id);
    if (timed && !valid(timed)) {
      cancelKeyShot = true;
      keyShots.clear();
      timed = null;
    }
    if (queuedDefense) {
      const p = getDefender();
      if (getPossession() !== 1 || edges.switch || p?.id !== queuedDefense.id || now() > queuedDefense.expires) {
        queuedDefense = null;
      } else if (!p.cooldown) {
        edges[queuedDefense.action] = true;
        queuedDefense = null;
      }
    }
    const x = axis("KeyD", "ArrowRight", "KeyA", "ArrowLeft") + stickX;
    const z = axis("KeyS", "ArrowDown", "KeyW", "ArrowUp") + stickZ;
    const scale = Math.max(1, Math.hypot(x, z));
    const result = {
      ...edges,
      x: x / scale,
      z: z / scale,
      sprint: heldKeys.has("ShiftLeft") || heldKeys.has("ShiftRight") || Math.hypot(stickX, stickZ) > 0.88,
    };
    if (cancelKeyShot) result.cancelShot = true;
    cancelKeyShot = false;
    if (valid(releasedShot)) {
      result.pullShot = releasedShot.value;
    } else if (drawing) {
      result.pullShot = shotCommand(pointerSample(), "aim");
    } else if (timed) {
      result.pullShot = shotCommand(timedSample(), "aim");
    }
    if (valid(releasedPass)) {
      result.pass = true;
      if (releasedPass.aim) result.passAim = releasedPass.aim;
    }
    releasedPass = releasedShot = null;
    edges = neutral();
    return result;
  }
  return {
    poll,
    clear,
    getPullGesture: () => (valid(drawing) ? pointerSample() : valid(timed) ? timedSample() : null),
    isActivationHeld: () => keyShots.has("activation"),
    getPassGesture: () => (valid(passing) ? passing.value : null),
    destroy() {
      clear();
      controller.abort();
    },
  };
}
