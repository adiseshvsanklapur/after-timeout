// Original court and arena sound effects, synthesized after the first user gesture.
export function createAudio() {
  let ctx = null,
    master = null,
    noise = null,
    enabled = true,
    lastBounce = -1;
  const voices = new Set();

  function unlock() {
    if (!enabled) return;
    try {
      if (!ctx) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return;
        ctx = new Audio();
        master = ctx.createGain();
        master.gain.value = 0.27;
        master.connect(ctx.destination);
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.7), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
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
      master.gain.setTargetAtTime(enabled ? 0.27 : 0, ctx.currentTime, 0.015);
    }
  }

  function play(source, duration, volume, { delay = 0, filter, attack = 0.004, pitch } = {}) {
    const now = ctx.currentTime + delay;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + attack);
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
    source.onended = () => {
      for (const node of nodes) node.disconnect();
      voices.delete(source);
    };
    source.start(now);
    source.stop(now + duration + 0.01);
  }

  function tone(type, hz, endHz, duration, volume, options = {}) {
    const osc = ctx.createOscillator();
    osc.type = type;
    play(osc, duration, volume, { ...options, pitch: [hz, endHz] });
  }

  function breath(type, hz, q, duration, volume, options = {}) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    play(source, duration, volume, { ...options, filter: [type, hz, q] });
  }

  function available() {
    return enabled && ctx?.state === "running" && voices.size < 18;
  }

  function dribble() {
    if (!available() || ctx.currentTime - lastBounce < 0.18) return;
    lastBounce = ctx.currentTime;
    tone("sine", 142, 55, 0.16, 0.37);
    breath("lowpass", 680, 0.6, 0.045, 0.18);
  }

  function event(record) {
    if (!record || !available()) return;
    switch (record.type) {
      case "score":
        breath("highpass", 1450, 0.7, 0.21, 0.32);
        if (record.dunk) tone("triangle", 188, 68, 0.19, 0.36);
        breath("bandpass", 630, 0.7, 0.6, 0.18, { delay: 0.04, attack: 0.15 });
        break;
      case "miss":
        tone("triangle", 615, 505, 0.085, 0.18);
        tone("sine", 415, 381, 0.13, 0.14, { delay: 0.012 });
        break;
      case "block":
      case "rebound":
        breath("lowpass", 1080, 0.55, 0.065, 0.23);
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
    for (const source of voices) {
      try {
        source.stop();
      } catch {
        /* Already stopped. */
      }
    }
    voices.clear();
    master?.disconnect();
    if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
    ctx = master = noise = null;
    lastBounce = -1;
  }
  return { unlock, setEnabled, event, dribble, destroy };
}
