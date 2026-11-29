// Tiny synthesized sounds (WebAudio, no assets): a soft thud when things hit hard,
// a pop for balloons, a boom for bombs, a click for the UI. Created lazily on the
// first pointer gesture, so it never blocks loading; silent when muted or denied.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let lastThud = 0;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    const ac = ensure();
    if (!ac || muted) return;
    try {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ac.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
      g.gain.setValueAtTime(gain, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + dur);
    } catch {
      // audio is garnish: never break the game.
    }
  }

  function noise(dur, gain, low) {
    const ac = ensure();
    if (!ac || muted) return;
    try {
      const len = Math.floor(ac.sampleRate * dur);
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ac.createBufferSource();
      src.buffer = buf;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = low;
      const g = ac.createGain();
      g.gain.value = gain;
      src.connect(filter);
      filter.connect(g);
      g.connect(ac.destination);
      src.start();
    } catch {
      // garnish only.
    }
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    thud(strength) {
      const now = performance.now();
      if (now - lastThud < 70) return;
      lastThud = now;
      const v = Math.min(1, strength / 900);
      tone(90 + v * 60, 0.09, 'sine', 0.12 * v + 0.02, 55);
      noise(0.06, 0.05 * v, 400);
    },
    pop() {
      tone(520, 0.09, 'sine', 0.12, 940);
    },
    boom() {
      noise(0.5, 0.35, 900);
      tone(70, 0.45, 'sine', 0.3, 32);
    },
    click() {
      tone(660, 0.05, 'square', 0.04);
    },
  };
}
