import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { BetRecord } from '../types/viebet';

export type CelebrationKind =
  | 'bet_won'
  | 'bet_placed'
  | 'deposit_completed'
  | 'cashout_completed'
  | 'jackpot_won'
  | 'bonus_received';

export interface CelebrationPayload {
  id: string;
  kind: CelebrationKind;
  title: string;
  subtitle?: string;
  amount?: number;
  bet?: BetRecord;
}

interface CelebrationContextValue {
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  activeCelebration: CelebrationPayload | null;
  dismissCelebration: () => void;
  triggerCelebration: (payload: Omit<CelebrationPayload, 'id'>) => void;
  onShareWinningTicket?: (bet: BetRecord) => void;
  registerShareHandler: (fn: ((bet: BetRecord) => void) | undefined) => void;
}

const SOUND_KEY = 'viebet_sound_enabled';

const CelebrationContext = createContext<CelebrationContextValue | null>(null);

function playSynthEffect(kind: CelebrationKind) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, dur: number, type: OscillatorType = 'triangle', gainPeak = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    if (kind === 'bet_won' || kind === 'jackpot_won') {
      // Uplifting green & gold championship chord progression
      playTone(523.25, 0.0, 0.16, 'triangle', 0.1);
      playTone(659.25, 0.09, 0.18, 'triangle', 0.1);
      playTone(783.99, 0.18, 0.22, 'triangle', 0.11);
      playTone(1046.5, 0.27, 0.45, 'sine', 0.12);
    } else if (kind === 'cashout_completed' || kind === 'deposit_completed' || kind === 'bonus_received') {
      playTone(587.33, 0.0, 0.12, 'sine', 0.07);
      playTone(880.0, 0.09, 0.25, 'sine', 0.08);
    } else {
      playTone(660, 0.0, 0.1, 'sine', 0.05);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // ignore Web Audio errors
  }
}

export const CelebrationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SOUND_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [activeCelebration, setActiveCelebration] = useState<CelebrationPayload | null>(null);
  const shareHandlerRef = useRef<((bet: BetRecord) => void) | undefined>(undefined);
  const timerRef = useRef<number | null>(null);

  const setSoundEnabled = useCallback((v: boolean) => {
    setSoundEnabledState(v);
    try {
      localStorage.setItem(SOUND_KEY, v ? 'true' : 'false');
    } catch {
      // ignore
    }
  }, []);

  const dismissCelebration = useCallback(() => {
    setActiveCelebration(null);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const triggerCelebration = useCallback(
    (payload: Omit<CelebrationPayload, 'id'>) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setActiveCelebration({ ...payload, id });

      if (soundEnabled) {
        playSynthEffect(payload.kind);
      }

      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
      // Compact notifications auto-dismiss after 4.2s; grand WIN modal stays until user acts or 14s
      const ttl = payload.kind === 'bet_won' || payload.kind === 'jackpot_won' ? 14000 : 4200;
      timerRef.current = window.setTimeout(() => {
        setActiveCelebration((curr) => (curr?.id === id ? null : curr));
      }, ttl);
    },
    [soundEnabled],
  );

  const registerShareHandler = useCallback((fn: ((bet: BetRecord) => void) | undefined) => {
    shareHandlerRef.current = fn;
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <CelebrationContext.Provider
      value={{
        soundEnabled,
        setSoundEnabled,
        activeCelebration,
        dismissCelebration,
        triggerCelebration,
        onShareWinningTicket: shareHandlerRef.current,
        registerShareHandler,
      }}
    >
      {children}
    </CelebrationContext.Provider>
  );
};

export function useCelebration() {
  const ctx = useContext(CelebrationContext);
  if (!ctx) throw new Error('useCelebration must be used within CelebrationProvider');
  return ctx;
}
