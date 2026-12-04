import { useEffect, useState } from 'react';
import { Shuffle, Trophy } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { JackpotPool, PublicMatch } from '../types/viebet';

export function JackpotsView({ matches }: { matches: PublicMatch[] }) {
  const {
    firebaseUser,
    privateInfo,
    jackpots,
    jackpotEntries,
    signInWithGoogle,
    seedInitialJackpots,
    enterJackpot,
  } = useAuth();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<string, '1' | 'X' | '2'>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (firebaseUser && jackpots.length === 0 && matches.length >= 6) {
      const upcoming = matches
        .filter((m) => m.status !== 'finished' && m.sport === 'football')
        .slice(0, 12)
        .map((m) => ({ matchId: m.matchId, label: `${m.home.name} vs ${m.away.name}` }));
      if (upcoming.length >= 6) {
        void seedInitialJackpots(upcoming);
      }
    }
  }, [firebaseUser, jackpots.length, matches, seedInitialJackpots]);

  const activePool: JackpotPool | null =
    jackpots.find((j) => j.id === selectedId) ?? jackpots[0] ?? null;

  const handleAutoPick = () => {
    if (!activePool) return;
    const opts: ('1' | 'X' | '2')[] = ['1', 'X', '2'];
    const next: Record<string, '1' | 'X' | '2'> = {};
    activePool.matchIds.forEach((id) => {
      next[id] = opts[Math.floor(Math.random() * 3)];
    });
    setPicks(next);
  };

  const handleSubmit = async () => {
    if (!activePool) return;
    setMsg(null);
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    setBusy(true);
    try {
      await enterJackpot({ jackpot: activePool, picks });
      setMsg({ ok: true, text: `Jackpot ticket submitted for ${activePool.title}!` });
      setPicks({});
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to enter jackpot.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-5">
      {/* Jackpot Cover */}
      <section className="relative rounded-lg overflow-hidden border border-[#252A2D] bg-[#252A2D] shadow-sm">
        <img
          src="/src/assets/images/betpawa_jackpot_cover_1796363666899.jpg"
          alt="Championship gold trophy cover"
          referrerPolicy="no-referrer"
          className="w-full h-44 sm:h-52 object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1B2023]/92 via-[#1B2023]/75 to-transparent" />
        <div className="absolute inset-y-0 left-0 p-5 sm:p-6 flex flex-col justify-center max-w-xl space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#9CE800]">
            VieBet Pick-1X2 Mega Jackpots
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white [text-wrap:balance]">
            Predict 1X2 Outcomes &amp; Win Multi-Million TZS Pools
          </h1>
          <p className="text-xs text-slate-200">
            75% of every ticket entry adds straight into the live prize pool. Enter from 500 TZS.
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Pools List */}
        <div className="lg:col-span-4 space-y-2.5">
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-[#252A2D] dark:text-white">
            Active Jackpot Pools ({jackpots.length})
          </h2>
          {jackpots.length === 0 ? (
            <div className="p-6 rounded-lg bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 text-xs text-[#6F7679] dark:text-slate-400">
              {firebaseUser
                ? 'Seeding initial jackpot pools...'
                : 'Login to seed and enter Jackpot pools.'}
            </div>
          ) : (
            jackpots.map((jp) => {
              const selected = activePool?.id === jp.id;
              return (
                <button
                  key={jp.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(jp.id);
                    setPicks({});
                    setMsg(null);
                  }}
                  className={`w-full text-left p-4 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                    selected
                      ? 'bg-[#252A2D] border-[#252A2D] dark:border-[#9CE800] text-white'
                      : 'bg-white dark:bg-[#171B1E] border-[#E2E5DF] dark:border-white/10 hover:border-[#252A2D] dark:hover:border-[#9CE800] text-[#252A2D] dark:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold flex items-center gap-1.5 truncate">
                      <Trophy className={`w-4 h-4 shrink-0 ${selected ? 'text-[#9CE800]' : 'text-[#497B00] dark:text-[#9CE800]'}`} />
                      <span className="truncate">{jp.title}</span>
                    </span>
                    <span className={`text-[11px] font-extrabold uppercase shrink-0 ${selected ? 'text-[#9CE800]' : 'text-[#497B00] dark:text-[#9CE800]'}`}>
                      {jp.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono-num">
                    <span className={`font-extrabold text-base ${selected ? 'text-[#9CE800]' : 'text-[#497B00] dark:text-[#9CE800]'}`}>
                      {jp.pool.toLocaleString()} TZS
                    </span>
                    <span className={selected ? 'text-slate-300' : 'text-[#6F7679] dark:text-slate-400'}>
                      Entry: {jp.entryFee.toLocaleString()} · {jp.matchIds.length} legs
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Ticket Builder */}
        <div className="lg:col-span-5 bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 rounded-lg p-4 space-y-4 shadow-xs">
          {activePool ? (
            <>
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E5DF] dark:border-white/10">
                <div>
                  <h3 className="text-sm font-extrabold text-[#252A2D] dark:text-white">{activePool.title}</h3>
                  <p className="text-xs text-[#6F7679] dark:text-slate-400 font-mono-num">
                    Pool: {activePool.pool.toLocaleString()} TZS · Entry: {activePool.entryFee.toLocaleString()} TZS
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAutoPick}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#D4D8D2] dark:border-white/15 hover:border-[#252A2D] dark:hover:border-[#9CE800] text-xs font-bold text-[#252A2D] dark:text-white cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Lucky Dip</span>
                </button>
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {activePool.matchIds.map((mId, idx) => {
                  const lbl = activePool.matchLabels[idx] || `Match ${idx + 1}`;
                  const currentPick = picks[mId];
                  const officialRes = activePool.results?.[mId];

                  return (
                    <div
                      key={mId}
                      className="p-2.5 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#E2E5DF] dark:border-white/10 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#252A2D] dark:text-white truncate">
                          {idx + 1}. {lbl}
                        </div>
                        {officialRes && (
                          <div className="text-[11px] text-[#497B00] dark:text-[#9CE800] font-bold font-mono-num">
                            Result: {officialRes}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {(['1', 'X', '2'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            disabled={activePool.status !== 'open'}
                            onClick={() => setPicks((prev) => ({ ...prev, [mId]: opt }))}
                            className={`w-9 h-8 rounded text-xs font-extrabold font-mono-num transition-colors cursor-pointer border ${
                              currentPick === opt
                                ? 'bg-[#9CE800] border-[#88CC00] text-[#1B2023]'
                                : 'bg-white dark:bg-[#171B1E] border-[#D4D8D2] dark:border-white/15 text-[#252A2D] dark:text-white hover:border-[#252A2D] dark:hover:border-[#9CE800]'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {privateInfo && activePool.status === 'open' && (
                <div className="px-3 py-2 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#E2E5DF] dark:border-white/10 flex items-center justify-between text-xs">
                  <span className="font-bold text-[#6F7679] dark:text-slate-400">Wallet Balance</span>
                  <span className="font-mono-num font-extrabold text-[#252A2D] dark:text-white">
                    {(privateInfo.cashBalance + privateInfo.bonusBalance + privateInfo.giftBalance).toLocaleString()} TZS
                  </span>
                </div>
              )}

              {msg && (
                <div
                  className={`px-3 py-2 rounded text-xs font-semibold border ${
                    msg.ok
                      ? 'bg-[#E9F9C4] dark:bg-[#9CE800]/15 border-[#9CE800] text-[#1B2023] dark:text-[#9CE800]'
                      : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {msg.text}
                </div>
              )}

              <button
                type="button"
                disabled={busy || activePool.status !== 'open'}
                onClick={() => void handleSubmit()}
                className="w-full py-3 rounded bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-50 text-[#1B2023] text-sm font-extrabold cursor-pointer"
              >
                {!firebaseUser
                  ? 'Login to Enter Jackpot'
                  : busy
                    ? 'Submitting...'
                    : `Place Jackpot Ticket (${Object.keys(picks).length}/${activePool.matchIds.length}) · ${activePool.entryFee.toLocaleString()} TZS`}
              </button>
            </>
          ) : (
            <p className="text-xs text-[#6F7679] dark:text-slate-400">Select a jackpot pool to build your ticket.</p>
          )}
        </div>

        {/* User Entries */}
        <div className="lg:col-span-3 bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 rounded-lg p-4 space-y-3 shadow-xs">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#252A2D] dark:text-white">
            Your Jackpot Tickets ({jackpotEntries.length})
          </h3>
          {jackpotEntries.length === 0 ? (
            <p className="text-xs text-[#6F7679] dark:text-slate-400">No jackpot tickets yet.</p>
          ) : (
            <div className="space-y-2">
              {jackpotEntries.map((e) => (
                <div key={e.id} className="p-3 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#E2E5DF] dark:border-white/10 space-y-1 text-xs">
                  <div className="flex items-center justify-between font-bold text-[#252A2D] dark:text-white">
                    <span>Pool {e.jackpotId}</span>
                    <span className="uppercase text-[#497B00] dark:text-[#9CE800]">{e.status}</span>
                  </div>
                  <div className="text-[#6F7679] dark:text-slate-400 font-mono-num">
                    Entry: {e.entryFee.toLocaleString()} TZS · {Object.keys(e.picks).length} picks
                  </div>
                  {e.payout > 0 && (
                    <div className="text-[#497B00] dark:text-[#9CE800] font-extrabold font-mono-num">
                      Payout: +{e.payout.toLocaleString()} TZS
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
