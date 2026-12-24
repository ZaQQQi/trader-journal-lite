import { primeUiSounds } from '@/uiSounds';

export function playCalendarAlertChime(): void {
  const ctx = primeUiSounds();
  if (!ctx) return;
  const t = ctx.currentTime;

  const first = ctx.createOscillator();
  const firstGain = ctx.createGain();
  first.type = 'sine';
  first.frequency.setValueAtTime(880, t);
  firstGain.gain.setValueAtTime(0.0001, t);
  firstGain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
  firstGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  first.connect(firstGain);
  firstGain.connect(ctx.destination);
  first.start(t);
  first.stop(t + 0.24);

  const second = ctx.createOscillator();
  const secondGain = ctx.createGain();
  second.type = 'triangle';
  second.frequency.setValueAtTime(1174, t + 0.18);
  secondGain.gain.setValueAtTime(0.0001, t + 0.18);
  secondGain.gain.exponentialRampToValueAtTime(0.1, t + 0.2);
  secondGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  second.connect(secondGain);
  secondGain.connect(ctx.destination);
  second.start(t + 0.18);
  second.stop(t + 0.48);
}
