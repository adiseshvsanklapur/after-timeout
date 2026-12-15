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
  ["KeyL", "action"],
  ["KeyQ", "screen"],
  ["ShiftLeft", "sprint"],
  ["ShiftRight", "sprint"],
  ["KeyP", "pause"],
  ["Escape", "pause"],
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
  };
}

// The pursuit camera looks along the offense's x axis. Store the resulting
// world input in career tapes so replay never depends on a camera preference.
export function screenToCourt(input, possession) {
  const forward = possession === 1 ? -1 : 1;
  return { ...input, x: -input.z * forward || 0, z: input.x * forward || 0 };
}

export function createInputs({ stick, knob, touchRoot, isActive, onPause, getPossession }) {
  const document = touchRoot.ownerDocument;
  const win = document.defaultView;
  const controller = new AbortController();
  const heldKeys = new Set();
  const shotSources = new Set();
  const pointers = new Map();
  let edges = neutral();
  let tapPending = false;
  let stickId = null,
    stickX = 0,
    stickZ = 0;
  const listen = (target, type, listener) =>
    target.addEventListener(type, listener, { signal: controller.signal, passive: false });

  function press(action, source) {
    if (action === "screen") {
      edges.screen = true;
    } else if (action === "shoot" && getPossession() !== 1) {
      shotSources.add(source);
      tapPending = true;
    } else if (action === "shoot" || action === "action") {
      edges.action = true;
    } else if (action === "pass") {
      if (getPossession() === 1) edges.switch = true;
      else edges.pass = true;
    }
  }

  function keydown(e) {
    const action = BINDINGS.get(e.code);
    if (!action || !isActive() || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
    const target = e.target;
    if (target?.closest?.('dialog[open], input, textarea, select, [contenteditable="true"]'))
      return;
    if (e.code === "Space" && target?.closest?.("button:not([data-input]), a[href]")) return;
    e.preventDefault();
    if (e.repeat || heldKeys.has(e.code)) return;
    if (action === "pause") {
      clear();
      onPause?.();
      return;
    }
    heldKeys.add(e.code);
    press(action, e.code);
  }

  listen(win, "keydown", keydown);
  listen(win, "keyup", (e) => {
    if (heldKeys.delete(e.code)) {
      if (isActive()) e.preventDefault();
      shotSources.delete(e.code);
    }
  });

  function updateStick(e) {
    const bounds = stick.getBoundingClientRect();
    const radius = Math.min(bounds.width, bounds.height) * 0.39;
    if (!radius) return;
    const x = (e.clientX - bounds.left - bounds.width / 2) / radius;
    const z = (e.clientY - bounds.top - bounds.height / 2) / radius;
    const length = Math.hypot(x, z);
    const scale = Math.max(1, length);
    stickX = length < 0.13 ? 0 : x / scale;
    stickZ = length < 0.13 ? 0 : z / scale;
    const travel = radius * 0.78;
    knob.style.transform = `translate(-50%,-50%) translate(${stickX * travel}px,${stickZ * travel}px)`;
  }

  function release(pointerId) {
    const element = pointers.get(pointerId);
    if (!element) return;
    pointers.delete(pointerId);
    shotSources.delete(pointerId);
    if (pointerId === stickId) {
      stickId = null;
      stickX = stickZ = 0;
      knob.style.transform = "";
    }
    if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
  }

  listen(touchRoot, "pointerdown", (e) => {
    if (!isActive() || e.button > 0) return;
    const button = e.target.closest?.("[data-input]");
    const isStick = stick.contains(e.target);
    if ((!button && !isStick) || (isStick && stickId !== null)) return;
    e.preventDefault();
    const element = isStick ? stick : button;
    pointers.set(e.pointerId, element);
    // Some assistive input sources do not register a capturable native pointer.
    try {
      element.setPointerCapture?.(e.pointerId);
    } catch {
      /* Global pointerup still handles release. */
    }
    if (isStick) {
      stickId = e.pointerId;
      updateStick(e);
    } else {
      press(button.dataset.input, e.pointerId);
    }
  });
  listen(win, "pointermove", (e) => {
    if (e.pointerId !== stickId) return;
    e.preventDefault();
    updateStick(e);
  });
  for (const type of ["pointercancel", "pointerup"]) {
    listen(win, type, (e) => release(e.pointerId));
  }
  listen(touchRoot, "lostpointercapture", (e) => release(e.pointerId));
  listen(touchRoot, "click", (e) => {
    const button = e.target.closest?.("[data-input]");
    if (button && e.detail === 0 && isActive()) {
      // Keyboard activation and speech controls can emit click without pointer events.
      press(button.dataset.input, "activation");
      shotSources.delete("activation");
    }
  });

  function clear() {
    heldKeys.clear();
    shotSources.clear();
    for (const id of [...pointers.keys()]) release(id);
    edges = neutral();
    tapPending = false;
  }

  listen(win, "blur", clear);
  listen(document, "visibilitychange", () => {
    if (document.hidden) clear();
  });

  function poll() {
    if (!isActive()) {
      clear();
      return neutral();
    }
    const keys = (a, b) => Number(heldKeys.has(a) || heldKeys.has(b));
    const x = keys("KeyD", "ArrowRight") - keys("KeyA", "ArrowLeft") + stickX;
    const z = keys("KeyS", "ArrowDown") - keys("KeyW", "ArrowUp") + stickZ;
    const scale = Math.max(1, Math.hypot(x, z));
    const result = {
      ...edges,
      x: x / scale,
      z: z / scale,
      shoot: tapPending || shotSources.size > 0,
      sprint:
        heldKeys.has("ShiftLeft") ||
        heldKeys.has("ShiftRight") ||
        Math.hypot(stickX, stickZ) > 0.88,
    };
    edges = neutral();
    tapPending = false;
    return result;
  }

  return {
    poll,
    clear,
    destroy() {
      clear();
      controller.abort();
    },
  };
}
