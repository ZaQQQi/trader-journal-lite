let audioContext: AudioContext | null = null;

export function primeUiSounds(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  if (audioContext.state === 'suspended') {
    void audioContext.resume();
  }
  return audioContext;
}

export function playUiClick(): void {
  const ctx = primeUiSounds();
  if (!ctx) return;

  const t = ctx.currentTime;

  const tick = ctx.createOscillator();
  const tickGain = ctx.createGain();
  tick.type = 'sine';
  tick.frequency.setValueAtTime(1400, t);
  tick.frequency.exponentialRampToValueAtTime(700, t + 0.012);
  tickGain.gain.setValueAtTime(0.0001, t);
  tickGain.gain.exponentialRampToValueAtTime(0.09, t + 0.002);
  tickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
  tick.connect(tickGain);
  tickGain.connect(ctx.destination);
  tick.start(t);
  tick.stop(t + 0.04);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(220, t);
  bodyGain.gain.setValueAtTime(0.0001, t);
  bodyGain.gain.exponentialRampToValueAtTime(0.045, t + 0.001);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
  body.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  body.start(t);
  body.stop(t + 0.03);
}
