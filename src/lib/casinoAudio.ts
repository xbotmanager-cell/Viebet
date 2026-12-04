let sharedCtx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function isCasinoSoundMuted(): boolean {
  return muted;
}

export function setCasinoSoundMuted(next: boolean): void {
  muted = next;
}

function tone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.06,
  delaySec = 0,
  endFreq?: number,
) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export const casinoSfx = {
  tick: () => tone(920, 0.045, 'triangle', 0.035),
  chip: () => tone(1280, 0.038, 'sine', 0.04, 0, 1620),
  card: () => tone(340, 0.06, 'triangle', 0.045, 0, 560),
  plinkoPeg: (row = 0) => tone(520 + row * 48, 0.055, 'sine', 0.038, 0, 740 + row * 40),
  scratch: () => tone(260, 0.035, 'sawtooth', 0.018, 0, 410),
  kick: () => tone(180, 0.12, 'triangle', 0.08, 0, 70),
  goal: () => {
    tone(440, 0.12, 'triangle', 0.065, 0);
    tone(554.37, 0.14, 'triangle', 0.065, 0.09);
    tone(659.25, 0.24, 'sine', 0.075, 0.18);
  },
  reelStop: (idx: number) => tone(240 + idx * 75, 0.09, 'triangle', 0.06, 0, 140),
  flip: () => tone(520, 0.14, 'sine', 0.05, 0, 880),
  dice: () => {
    tone(420, 0.05, 'square', 0.025, 0);
    tone(590, 0.05, 'square', 0.025, 0.07);
    tone(490, 0.06, 'square', 0.025, 0.14);
  },
  gem: (step = 0) => tone(580 + Math.min(8, step) * 65, 0.16, 'sine', 0.06, 0, 920 + step * 50),
  boom: () => tone(150, 0.34, 'sawtooth', 0.08, 0, 42),
  win: () => {
    tone(523.25, 0.14, 'triangle', 0.065, 0);
    tone(659.25, 0.14, 'triangle', 0.065, 0.09);
    tone(783.99, 0.22, 'triangle', 0.075, 0.18);
    tone(1046.5, 0.28, 'sine', 0.07, 0.28);
  },
};
