let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Plays a classic 2008-era Messenger-style double-buzz Zumbido alert sound.
 */
export function playNudgeSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const bursts = [0, 0.18, 0.36];

    bursts.forEach((offset) => {
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const master = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(195, now + offset);
      osc.frequency.linearRampToValueAtTime(145, now + offset + 0.14);

      mod.type = 'square';
      mod.frequency.setValueAtTime(34, now + offset);
      modGain.gain.setValueAtTime(45, now + offset);

      mod.connect(modGain);
      modGain.connect(osc.frequency);

      master.gain.setValueAtTime(0.001, now + offset);
      master.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.02);
      master.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);

      osc.connect(master);
      master.connect(ctx.destination);

      osc.start(now + offset);
      mod.start(now + offset);
      osc.stop(now + offset + 0.15);
      mod.stop(now + offset + 0.15);
    });
  } catch {
    // Ignore browser autoplay restrictions when audio context cannot start
  }
}

export function playSoftMessageChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.06);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  } catch {
    // ignore
  }
}
