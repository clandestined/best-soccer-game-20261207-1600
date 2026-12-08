// All sound is synthesised with WebAudio: no audio files, no network. The context is
// created lazily on the first user gesture (browsers block audio before one), and every
// call is a no-op when audio is unavailable, so headless runs stay silent and safe.

export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
      const length = Math.floor(ctx.sampleRate * 1.2);
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
    }
    return ctx;
  }

  /** Resume (and create) the context from a user gesture. Call on keydown / pointerdown. */
  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c || !master) return;
    try {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, c.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), c.currentTime + dur);
      gain.gain.setValueAtTime(vol, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(c.currentTime + dur);
    } catch {
      // A sound failing must never break the game.
    }
  }

  function noise(dur, vol, filterFreq) {
    const c = ensure();
    if (!c || !master || !noiseBuffer) return;
    try {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;
      filter.Q.value = 0.6;
      const gain = c.createGain();
      gain.gain.setValueAtTime(vol, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
      src.stop(c.currentTime + dur);
    } catch {
      // A sound failing must never break the game.
    }
  }

  return {
    unlock,
    /** A boot kicked: low thump. */
    kick() {
      tone(140, 0.12, 'sine', 0.7, 55);
      noise(0.06, 0.25, 900);
    },
    /** A pass struck: short soft thock. */
    pass() {
      tone(210, 0.07, 'triangle', 0.4, 120);
    },
    /** A whistle blast: `count` short peeps (1 kickoff, 3 full time). */
    whistle(count) {
      for (let i = 0; i < count; i += 1) {
        const at = i * 0.28;
        setTimeout(() => tone(2350, 0.22, 'square', 0.16), at * 1000);
      }
    },
    /** The crowd erupts: rising noise plus a low horn. */
    cheer() {
      noise(2.2, 0.55, 800);
      tone(220, 1.1, 'sawtooth', 0.12, 180);
      tone(277, 1.1, 'sawtooth', 0.1, 220);
    },
    /** A click on a menu: tiny blip. */
    click() {
      tone(660, 0.05, 'sine', 0.25);
    },
  };
}
