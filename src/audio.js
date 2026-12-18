import { WALKOUT_PYRO_AT } from "./broadcast.js";
import { crowdSample } from "./crowd-sample.js";
import { SCUFFLE } from "./postgame.js";

// Court sounds and the recorded audience share one gesture-unlocked mix.
const MIX_LEVEL = 0.4;
const VOICE_LIMIT = 20;
const spacing = {
  shot: 0.07,
  score: 0.14,
  miss: 0.1,
  block: 0.1,
  rebound: 0.09,
  pass: 0.085,
  steal: 0.1,
  period: 0.24,
  violation: 0.24,
  final: 0.24,
};
export function createAudio() {
  let ctx = null,
    master = null,
    noise = null,
    crowdBuffer = null,
    enabled = true;
  let dribbleCatch = -1,
    lastFrameAt = -Infinity,
    lastBounceAt = null,
    floorContact = false;
  const voices = new Set();
  const crowdVoices = new Map();
  const lastCue = new Map();
  let walkout = null;
  let crowdPlayed = false;
  let jetsPlayed = false;
  const entranceVoices = [];

  function unlock() {
    if (!enabled) return;
    try {
      if (!ctx) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return;
        ctx = new Audio({ latencyHint: "interactive" });
        master = ctx.createGain();
        master.gain.value = MIX_LEVEL;
        master.connect(ctx.destination);
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.7), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        if (ctx.decodeAudioData) {
          const loading = ctx;
          const bytes = Uint8Array.from(atob(crowdSample), c => c.charCodeAt(0));
          loading.decodeAudioData(bytes.buffer).then(buffer => {
            if (ctx === loading) crowdBuffer = buffer;
          }).catch(() => {}); // The voiced fallback also covers the first shot during decoding.
        }
      }
      if (ctx.state === "suspended" || ctx.state === "interrupted") ctx.resume().catch(() => {});
    } catch {
      destroy();
    }
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    if (master) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(enabled ? MIX_LEVEL : 0, ctx.currentTime, 0.008);
      if (!enabled) {
        // Stop delayed net/crowd layers as well as sounds already playing.
        stopCrowd();
        for (const source of voices) source.stop(ctx.currentTime + 0.025);
      }
    }
  }

  function play(source, duration, volume, { delay = 0, filter, attack = 0.004, hold = 0, pitch, offset, audience = false } = {}) {
    const now = ctx.currentTime + delay;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + attack);
    if (hold > attack) gain.gain.setValueAtTime(volume, now + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    const nodes = [source, gain];
    if (filter) {
      const band = ctx.createBiquadFilter();
      band.type = filter[0];
      band.frequency.value = filter[1];
      band.Q.value = filter[2];
      source.connect(band);
      band.connect(gain);
      nodes.push(band);
    } else source.connect(gain);
    if (pitch) {
      source.frequency.setValueAtTime(pitch[0], now);
      source.frequency.exponentialRampToValueAtTime(pitch[1], now + duration);
    }
    gain.connect(master);
    voices.add(source);
    if (audience) crowdVoices.set(source, gain.gain);
    source.onended = () => {
      for (const node of nodes) node.disconnect();
      voices.delete(source);
      crowdVoices.delete(source);
    };
    if (offset === undefined) source.start(now);
    else source.start(now, offset);
    source.stop(now + duration + 0.01);
  }

  function tone(type, hz, endHz, duration, volume, options = {}) {
    if (voices.size >= VOICE_LIMIT) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    play(osc, duration, volume, { ...options, pitch: [hz, endHz] });
    return osc;
  }

  function breath(type, hz, q, duration, volume, options = {}) {
    if (voices.size >= VOICE_LIMIT) return;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    play(source, duration, volume, { ...options, filter: [type, hz, q] });
    return source;
  }

  function available() {
    return enabled && ctx?.state === "running";
  }

  function stopCrowd() {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [source, gain] of crowdVoices) {
      if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
      else gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0.0001, now, 0.012);
      source.stop(now + 0.055);
    }
    crowdVoices.clear();
  }

  function audienceCue(record, highlight, rivalry) {
    // Replace the audience even when a guest receives takeoff and result in one
    // packet. The net, rim, dribble and horn play on their independent channels.
    stopCrowd();
    const big = Boolean(highlight || record.dunk || record.highlight || record.celebration);
    const variant = (record.id ?? 0) % 3;
    let offset, duration, level, attack, tail;
    if (record.type === "score") {
      const three = record.points === 3;
      offset = big ? 0.79 + variant * 0.12 : 2.13 + variant * 0.18;
      duration = big ? (rivalry ? 2.45 : 1.65) : three ? 1.1 : 0.75;
      level = big ? (rivalry ? 1.78 : 1.13) : (three ? 0.89 : 0.7) * (rivalry ? 1.18 : 1);
      attack = big ? 0.10 : 0.065;
      tail = big ? 0.54 : 0.26;
    } else if (record.type === "shot") {
      // The first part of the gym recording rises from a murmur into a cheer.
      // Stay with the murmur until the actual score arrives.
      offset = big ? 0.38 : 0.30;
      duration = big ? 0.57 : 0.41;
      level = big ? (rivalry ? 0.92 : 0.76) : 0.61;
      attack = 0.055;
      tail = 0.15;
    } else {
      offset = 4.30; // A separately recorded "oh!" for a miss or block.
      duration = big || rivalry ? 0.76 : 0.46;
      level = big ? (rivalry ? 1.06 : 0.81) : 0.54;
      attack = 0.025;
      tail = 0.19;
    }
    const delay = record.type === "shot" ? 0 : 0.045;
    if (crowdBuffer && voices.size < VOICE_LIMIT) {
      const source = ctx.createBufferSource();
      source.buffer = crowdBuffer;
      play(source, duration, level, { delay, offset, attack, hold: duration - tail, audience: true });
    } else if (!crowdBuffer) {
      // Overlapping, pitched voices give immediate feedback while the sample
      // decodes and on browsers without an AAC decoder.
      const rising = record.type !== "miss" && record.type !== "block";
      for (const [i, hz] of [173, 231, 304].entries()) {
        tone("sawtooth", hz, hz * (rising ? 1.23 : 0.78), duration, level * 0.095, {
          delay: delay + i * 0.018, attack, hold: duration - tail,
          filter: ["bandpass", 680 + i * 250, 0.82], audience: true,
        });
      }
    }
    if (rivalry && highlight && record.type === "score") {
      // Gas-jet ignition on the made basket, above the lower crowd register.
      breath("bandpass", 1260, 0.63, 0.31, 0.49, { delay: 0.018, attack: 0.055, audience: true });
      tone("sine", 140, 50, 0.19, 0.32, { delay: 0.018, attack: 0.012, audience: true });
    }
  }

  function syncWalkout(scene) {
    if (scene !== walkout) {
      for (const source of entranceVoices) {
        if (voices.has(source)) source.stop();
      }
      entranceVoices.length = 0;
      walkout = scene;
      crowdPlayed = jetsPlayed = false;
    }
    if (!scene || !available()) return;
    // Use the same scene clock as the tunnel lights. A skip can cancel every
    // layer, and a late audio unlock never plays a cue that is already over.
    if (!crowdPlayed && scene.age < 0.15) {
      crowdPlayed = true;
      const volume = scene.pyro ? 0.27 : 0.15;
      entranceVoices.push(breath("bandpass", 780, 0.72, 0.64, volume, { attack: 0.22 }));
    }
    const sinceIgnition = scene.age - WALKOUT_PYRO_AT;
    if (!jetsPlayed && scene.pyro && sinceIgnition >= 0 && sinceIgnition < 0.16) {
      jetsPlayed = true;
      entranceVoices.push(
        breath("bandpass", 1580, 0.59, 0.39, 0.34, { attack: 0.05 }),
        tone("sine", 115, 48, 0.18, 0.23),
      );
    }
  }

  function clockTick(kind, digit) {
    if (!available() || voices.size > VOICE_LIMIT - 5) return;
    const hz = (kind === "game" ? 610 : 860) + (5 - digit) * 60;
    tone("sine", hz, hz * .97, digit === 1 ? .17 : .095, .21);
    breath("bandpass", 1890, 1.1, .04, .15);
  }

  function shoveSound(reply) {
    // Cloth, the weight of contact, then rubber catching on the hardwood.
    breath("bandpass", reply ? 1260 : 990, .8, .105, .57, { attack: .003, audience: true });
    tone("triangle", reply ? 206 : 178, 77, .15, .32, { audience: true });
    tone("sine", reply ? 1170 : 810, reply ? 930 : 1320, .135, .105,
      { delay: .045, attack: .015, hold: .05, audience: true });
  }

  let outro = null, lastOutroAge = -Infinity;
  function syncPostgame(scene) {
    if (outro !== scene) {
      stopCrowd();
      outro = scene;
      lastOutroAge = -Infinity;
      if (scene && available() && scene.age < .25) {
        if (crowdBuffer && voices.size < VOICE_LIMIT) {
          const stands = ctx.createBufferSource();
          stands.buffer = crowdBuffer;
          play(stands, 3.35, scene.heated ? .94 : .7,
            { offset: .7, attack: .26, hold: 2.45, audience: true });
        } else {
          breath("bandpass", 830, .8, .66, .25, { attack: .25, audience: true });
        }
      }
    }
    if (!scene) return;
    // Advance even while muted. Unmuting or redrawing a frame should never
    // replay contact, and a stalled tab skips any beats it missed.
    const previous = lastOutroAge;
    lastOutroAge = Math.max(previous, scene.age);
    if (!available()) return;
    const crossed = at => previous < at && scene.age >= at && scene.age < at + .16;
    if (!scene.heated) {
      if (crossed(1.24)) {
        breath("bandpass", 1700, .72, .12, .57, { audience: true });
        tone("triangle", 370, 140, .085, .19, { audience: true });
      }
      return;
    }
    if (crossed(SCUFFLE.shove)) shoveSound(false);
    if (crossed(SCUFFLE.reply)) shoveSound(true);
    if (crossed(SCUFFLE.whistle)) {
      tone("sine", 1810, 1980, .26, .115, { attack: .023, hold: .16, audience: true });
      tone("sine", 1860, 2010, .23, .075, { delay: .014, hold: .155, audience: true });
    }
  }

  function resetDribble() {
    dribbleCatch = -1;
    lastFrameAt = -Infinity;
    lastBounceAt = null;
    floorContact = false;
  }

  function syncDribble(state) {
    if (
      !state.ball?.holder ||
      state.phase !== "live" ||
      state.shotPower != null ||
      state.releaseCue
    ) {
      resetDribble();
      return false;
    }
    const { elapsed, catchId, bounceAt } = state;
    // A guest can paint the same snapshot more than once. Hold its pose without
    // playing another sound. Never catch up an old bounce on a stalled link.
    if (dribbleCatch === catchId && elapsed === lastFrameAt) return floorContact;
    floorContact =
      dribbleCatch === catchId &&
      elapsed - lastFrameAt <= 0.15 &&
      Number.isFinite(bounceAt) &&
      bounceAt !== lastBounceAt &&
      bounceAt > lastFrameAt &&
      elapsed - bounceAt <= 0.08;
    dribbleCatch = catchId;
    lastFrameAt = elapsed;
    lastBounceAt = bounceAt;
    if (floorContact && available() && voices.size <= VOICE_LIMIT - 6) {
      tone("sine", 142, 55, 0.16, 0.37);
      breath("lowpass", 680, 0.6, 0.045, 0.18);
    }
    return floorContact;
  }

  // A short floor tap for moving through the menu. Tipoff answers it
  // with a higher, softer note. No hover noise or idle soundtrack.
  function menu(tipoff) {
    if (!available() || voices.size > VOICE_LIMIT - 4) return;
    if (ctx.currentTime - (lastCue.get("menu") ?? -Infinity) < 0.065) return;
    lastCue.set("menu", ctx.currentTime);
    tone("sine", 214, 84, 0.08, 0.17);
    breath("bandpass", 1300, 1.6, 0.035, 0.12);
    if (tipoff) {
      tone("triangle", 392, 392, 0.13, 0.09, { delay: 0.025 });
      tone("sine", 587, 587, 0.19, 0.08, { delay: 0.085 });
    }
  }

  function event(record, { highlight = false, rivalry = false } = {}) {
    if (!record || !available() || !Object.hasOwn(spacing, record.type)) return;
    const now = ctx.currentTime;
    if (now - (lastCue.get(record.type) ?? -Infinity) < spacing[record.type]) return;
    lastCue.set(record.type, now);
    switch (record.type) {
      case "pass":
        if (voices.size <= VOICE_LIMIT - 6) breath("bandpass", 740, 0.8, 0.035, 0.19);
        break;
      case "shot":
        if (record.dunk) {
          // Shoe plant at takeoff. The metal impact waits for a made basket.
          tone("sine", 590, 915, 0.07, 0.095, { attack: 0.015 });
          breath("lowpass", 680, 0.62, 0.055, 0.25);
        } else {
          breath("bandpass", 1840, 1.05, 0.071, 0.21);
          tone("triangle", 268, 156, 0.042, 0.09);
        }
        audienceCue(record, highlight, rivalry);
        break;
      case "score":
        if (record.dunk) {
          // The breakaway rim produces a short metallic ring on top of the thump.
          tone("triangle", 208, 62, 0.22, 0.54);
          tone("sine", 558, 441, 0.11, 0.26, { delay: 0.012 });
          breath("bandpass", 1630, 0.74, 0.105, 0.46);
        } else {
          breath("highpass", 1750, 0.72, 0.135, 0.53, { attack: 0.012 });
        }
        // The net speaks before the stands answer.
        breath("bandpass", 2650, 1.13, 0.15, 0.32, { delay: 0.06, attack: 0.036 });
        audienceCue(record, highlight, rivalry);
        break;
      case "miss":
        audienceCue(record, highlight, rivalry);
        if (record.airball) break;
        tone("triangle", 674, 527, 0.115, 0.3);
        tone("sine", 428, 389, 0.18, 0.25, { delay: 0.012 });
        breath("highpass", 2280, 0.68, 0.037, 0.24);
        break;
      case "block":
        audienceCue(record, highlight, rivalry);
        breath("bandpass", 1620, 0.85, 0.082, 0.53);
        tone("triangle", 231, 96, 0.086, 0.29);
        break;
      case "rebound":
        if (voices.size <= VOICE_LIMIT - 6) breath("lowpass", 1080, 0.55, 0.065, 0.23);
        break;
      case "steal":
        tone("sine", 1000, 640, 0.076, 0.1);
        break;
      case "period":
      case "violation":
      case "final":
        tone("sawtooth", 139, 136, 0.44, 0.2, { filter: ["lowpass", 760, 0.62] });
        break;
    }
  }

  function destroy() {
    syncWalkout(null);
    syncPostgame(null);
    for (const source of voices) {
      try {
        source.stop();
      } catch {
        /* Already stopped. */
      }
    }
    voices.clear();
    crowdVoices.clear();
    lastCue.clear();
    master?.disconnect();
    if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
    ctx = master = noise = crowdBuffer = null;
    resetDribble();
  }
  return { unlock, setEnabled, menu, event, clockTick, syncPostgame, syncDribble, syncWalkout, resetDribble, stopCrowd, destroy };
}
