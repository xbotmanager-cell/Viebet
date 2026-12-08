import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Unlock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface PredictorWebsiteViewProps {
  onExitToSite: () => void;
}

interface PredictorGameEndpoint {
  id: string;
  category: string;
  getPath: string;
  postPath: string;
  description: string;
}

interface AviatorPrediction {
  game: 'aviator';
  serverTime: number;
  currentRound: {
    roundId: number;
    phase: 'betting' | 'flying' | 'crashed';
    countdownMs: number;
    currentMultiplier: number;
    predictedCrashPoint: number;
    seedHash: string;
    seed: string;
  };
  nextRound?: {
    roundId: number;
    offset: number;
    crashPoint: number;
    seedHash: string;
    seed: string;
  };
  upcomingRounds: {
    roundId: number;
    offset: number;
    crashPoint: number;
    seedHash: string;
    seed: string;
  }[];
  recentHistory: {
    roundId: number;
    crashPoint: number;
    seedHash: string;
  }[];
}

interface SportsPredictionItem {
  matchId: string;
  leagueName: string;
  sport: string;
  status: string;
  clockLabel: string;
  kickoffAt: number;
  homeTeam: string;
  awayTeam: string;
  currentScore: string;
  predictedFinalScore: string;
  predictedHomeScore: number;
  predictedAwayScore: number;
  predicted1X2: string;
  predictedDoubleChance: string;
  predictedBTTS: string;
  predictedTotal25: string;
  seedHash: string;
}

interface JackpotPredictionItem {
  jackpotId: string;
  title: string;
  entryFee: number;
  pool: number;
  status: string;
  predictedPicks: Record<string, '1' | 'X' | '2'>;
  matches: {
    matchId: string;
    label: string;
    predicted1X2: '1' | 'X' | '2';
    predictedScore: string | null;
  }[];
}

interface PredictorSnapshot {
  accessMode: 'public' | 'api_key' | 'admin';
  predictorPublic: boolean;
  aviator: AviatorPrediction;
  sports: {
    game: 'sports';
    count: number;
    predictions: SportsPredictionItem[];
  };
  jackpots: {
    game: 'jackpots';
    jackpots: JackpotPredictionItem[];
  };
  games: PredictorGameEndpoint[];
}

interface ApiDocsResponse {
  name: string;
  version: string;
  baseUrl: string;
  authentication: {
    header: string;
    bearerAlternative: string;
    note: string;
  };
  endpoints: PredictorGameEndpoint[];
}

type WorkspaceSection = 'aviator' | 'games' | 'sports' | 'docs';

const API_KEY_STORAGE_KEY = 'viebet_predictor_api_key';

export function PredictorWebsiteView({ onExitToSite }: PredictorWebsiteViewProps) {
  const { firebaseUser, isAdmin, signInWithGoogle, setPredictorVisibility } = useAuth();
  const [section, setSection] = useState<WorkspaceSection>('aviator');
  const [apiKeyInput, setApiKeyInput] = useState<string>(() => {
    try {
      return localStorage.getItem(API_KEY_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [activeApiKey, setActiveApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(API_KEY_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [predictorPublic, setPredictorPublic] = useState<boolean>(true);
  const [snapshot, setSnapshot] = useState<PredictorSnapshot | null>(null);
  const [docs, setDocs] = useState<ApiDocsResponse | null>(null);
  const [lockedError, setLockedError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [togglingVisibility, setTogglingVisibility] = useState<boolean>(false);

  const [selectedGameId, setSelectedGameId] = useState<string>('aviator');
  const [minesCount, setMinesCount] = useState<number>(3);
  const [towerDifficulty, setTowerDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [sportFilter, setSportFilter] = useState<string>('all');
  const [gameResult, setGameResult] = useState<Record<string, unknown> | null>(null);
  const [gameBusy, setGameBusy] = useState<boolean>(false);
  const [gameError, setGameError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [aviatorBusy, setAviatorBusy] = useState<boolean>(false);

  const copyText = (id: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const buildHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (activeApiKey.trim()) {
      headers['x-api-key'] = activeApiKey.trim();
    }
    if (firebaseUser) {
      try {
        const token = await firebaseUser.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        // ignore token fetch issue
      }
    }
    return headers;
  }, [activeApiKey, firebaseUser]);

  const fetchSnapshot = useCallback(async () => {
    try {
      const [cfgRes, docsRes] = await Promise.all([
        fetch('/api/predictor/config'),
        fetch('/api/v1/docs'),
      ]);
      if (cfgRes.ok) {
        const cfgData = (await cfgRes.json()) as { predictorPublic?: boolean };
        if (typeof cfgData.predictorPublic === 'boolean') {
          setPredictorPublic(cfgData.predictorPublic);
        }
      }
      if (docsRes.ok) {
        setDocs((await docsRes.json()) as ApiDocsResponse);
      }

      const headers = await buildHeaders();
      const snapRes = await fetch('/api/predictor/snapshot', { headers });
      if (snapRes.status === 401 || snapRes.status === 403) {
        const errBody = (await snapRes.json().catch(() => ({}))) as { error?: string };
        setLockedError(
          errBody.error ||
            'Predictor website is Private. Enter a valid Admin API key or sign in as Admin.',
        );
        setSnapshot(null);
        return;
      }
      if (!snapRes.ok) return;
      const data = (await snapRes.json()) as PredictorSnapshot;
      setSnapshot(data);
      setPredictorPublic(data.predictorPublic);
      setLockedError(null);
    } finally {
      setLoading(false);
    }
  }, [buildHeaders]);

  useEffect(() => {
    void fetchSnapshot();
    const timer = window.setInterval(() => {
      void fetchSnapshot();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [fetchSnapshot]);

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = apiKeyInput.trim();
    try {
      if (cleaned) localStorage.setItem(API_KEY_STORAGE_KEY, cleaned);
      else localStorage.removeItem(API_KEY_STORAGE_KEY);
    } catch {
      // ignore storage issue
    }
    setActiveApiKey(cleaned);
    setLoading(true);
  };

  const handleClearApiKey = () => {
    setApiKeyInput('');
    setActiveApiKey('');
    try {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    } catch {
      // ignore storage issue
    }
  };

  const handleToggleVisibility = async () => {
    if (!isAdmin || togglingVisibility) return;
    setTogglingVisibility(true);
    try {
      const next = !predictorPublic;
      await setPredictorVisibility(next);
      setPredictorPublic(next);
      await fetchSnapshot();
    } finally {
      setTogglingVisibility(false);
    }
  };

  const runGamePredict = useCallback(
    async (reseed: boolean, overrideGameId?: string) => {
      const targetId = overrideGameId ?? selectedGameId;
      setGameBusy(true);
      setGameError(null);
      try {
        const headers = await buildHeaders();
        const res = await fetch('/api/predictor/game', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            gameId: targetId,
            reseed,
            minesCount,
            difficulty: towerDifficulty,
            sport: sportFilter,
            limit: 20,
          }),
        });
        const data = (await res.json()) as Record<string, unknown> & { error?: string };
        if (!res.ok) {
          setGameError(data.error || 'Failed to fetch prediction.');
          return;
        }
        setGameResult(data);
        if (targetId === 'aviator') {
          await fetchSnapshot();
        }
      } catch (err) {
        setGameError(err instanceof Error ? err.message : 'Request failed.');
      } finally {
        setGameBusy(false);
      }
    },
    [buildHeaders, fetchSnapshot, minesCount, selectedGameId, sportFilter, towerDifficulty],
  );

  const handleReseedAviator = async () => {
    setAviatorBusy(true);
    try {
      const headers = await buildHeaders();
      const res = await fetch('/api/predictor/game', {
        method: 'POST',
        headers,
        body: JSON.stringify({ gameId: 'aviator', reseed: true }),
      });
      if (res.ok) {
        await fetchSnapshot();
      }
    } finally {
      setAviatorBusy(false);
    }
  };

  useEffect(() => {
    if (section === 'games' && snapshot && !lockedError) {
      void runGamePredict(false, selectedGameId);
    }
  }, [section, selectedGameId, snapshot, lockedError, runGamePredict]);

  const gamesCatalog = useMemo(() => {
    return snapshot?.games ?? docs?.endpoints ?? [];
  }, [docs?.endpoints, snapshot?.games]);

  const selectedEndpoint = useMemo(() => {
    return gamesCatalog.find((g) => g.id === selectedGameId) ?? gamesCatalog[0];
  }, [gamesCatalog, selectedGameId]);

  const baseUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      return window.location.origin;
    }
    return docs?.baseUrl || 'https://your-viebet-domain';
  }, [docs?.baseUrl]);

  const sampleKeyDisplay = activeApiKey.trim() || 'vb_live_YOUR_ADMIN_API_KEY';

  // --- Full-Page Private Access Gate ---
  if (lockedError && !snapshot) {
    return (
      <div className="min-h-screen bg-[#0B0F13] text-slate-100 flex flex-col">
        <div className="border-b border-white/10 bg-[#13181E] px-4 sm:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="font-display text-xl font-extrabold tracking-tight text-white">
              vie<span className="text-[#9CE800]">Bet</span> Predictor
            </span>
            <span className="text-xs font-semibold text-amber-400">Private Mode</span>
          </div>
          <button
            type="button"
            onClick={onExitToSite}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-[#9CE800] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to VieBet
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#13181E] p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-white">
                  VieBet Predictor Website Locked
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {lockedError}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveApiKey} className="space-y-3">
              <label className="block text-xs font-bold text-slate-300">
                Enter Admin API Key (`x-api-key`)
              </label>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="vb_live_..."
                className="w-full rounded-md border border-white/15 bg-[#0B0F13] px-3 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-[#9CE800] focus:outline-none"
              />
              <button
                type="submit"
                className="w-full rounded-md bg-[#9CE800] hover:bg-[#ADFA0D] px-4 py-2.5 text-xs font-extrabold text-[#14181B] cursor-pointer transition-colors"
              >
                Unlock Predictor Website
              </button>
            </form>

            <div className="border-t border-white/10 pt-4 flex flex-col sm:flex-row gap-2">
              {!firebaseUser && (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white hover:border-[#9CE800] cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-[#9CE800]" />
                  Sign In as Admin
                </button>
              )}
              <button
                type="button"
                onClick={onExitToSite}
                className="flex-1 rounded-md border border-white/15 bg-transparent px-3 py-2 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Back to Sportsbook
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const av = snapshot?.aviator;
  const countdownSec = av ? (av.currentRound.countdownMs / 1000).toFixed(1) : '0.0';

  return (
    <div className="min-h-screen bg-[#0B0F13] text-slate-100 flex flex-col">
      {/* Standalone Top Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#13181E]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white whitespace-nowrap">
              vie<span className="text-[#9CE800]">Bet</span> Predictor
            </span>
            <span
              className={`hidden sm:inline text-xs font-bold ${
                predictorPublic ? 'text-[#9CE800]' : 'text-amber-400'
              }`}
            >
              {predictorPublic ? 'Public Website' : 'Private (API Key / Admin)'}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            {(
              [
                { id: 'aviator', label: 'Aviator Crash' },
                { id: 'games', label: 'All 24 Games' },
                { id: 'sports', label: 'Sports & Jackpots' },
                { id: 'docs', label: 'API Docs' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  section === tab.id
                    ? 'bg-[#9CE800] text-[#111518]'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => void handleToggleVisibility()}
                disabled={togglingVisibility}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-[#9CE800] cursor-pointer disabled:opacity-50"
              >
                {predictorPublic ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Set Private</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-[#9CE800]" />
                    <span className="hidden sm:inline">Set Public</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onExitToSite}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1C222A] px-3 py-1.5 text-xs font-bold text-white hover:border-[#9CE800] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>VieBet Site</span>
            </button>
          </div>
        </div>

        {/* Mobile sub-navigation */}
        <div className="md:hidden border-t border-white/10 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'aviator', label: 'Aviator' },
              { id: 'games', label: 'All Games' },
              { id: 'sports', label: 'Sports & Jackpots' },
              { id: 'docs', label: 'API Docs' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer ${
                section === tab.id
                  ? 'bg-[#9CE800] text-[#111518]'
                  : 'bg-white/5 text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
        {/* Compact API Key Connection Bar */}
        <div className="rounded-lg border border-white/10 bg-[#13181E] p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <KeyRound className="w-4 h-4 text-[#9CE800] shrink-0" />
            <span>
              Unified Pre-Seed Engine: One Admin API key authenticates every game via{' '}
              <code className="font-mono text-[#9CE800]">x-api-key</code> with dedicated{' '}
              <code className="font-mono text-white">GET</code> and{' '}
              <code className="font-mono text-white">POST</code> routes.
            </span>
          </div>
          <form onSubmit={handleSaveApiKey} className="flex items-center gap-2 shrink-0">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Optional vb_live_... API key"
              className="w-56 sm:w-64 rounded-md border border-white/15 bg-[#0B0F13] px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-[#9CE800] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              Apply
            </button>
            {activeApiKey && (
              <button
                type="button"
                onClick={handleClearApiKey}
                className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs font-bold text-slate-400 hover:text-rose-400 cursor-pointer"
              >
                Clear
              </button>
            )}
          </form>
        </div>

        {loading && !snapshot ? (
          <div className="rounded-lg border border-white/10 bg-[#13181E] p-12 text-center text-sm font-semibold text-slate-400">
            Connecting to VieBet pre-seed stream...
          </div>
        ) : section === 'aviator' && av ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Primary Pre-Crash Readout */}
            <section className="lg:col-span-7 rounded-xl border border-white/10 bg-[#13181E] p-5 sm:p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h1 className="text-lg font-extrabold text-white">
                    Aviator Pre-Crash Prediction Engine
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Reads the deterministic seed chain before crash happens on VieBet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleReseedAviator()}
                  disabled={aviatorBusy}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#9CE800] hover:bg-[#ADFA0D] px-3.5 py-2 text-xs font-extrabold text-[#111518] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${aviatorBusy ? 'animate-spin' : ''}`} />
                  Re-Seed Upcoming Round
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg border border-white/10 bg-[#0B0F13] p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                    <span>Round #{av.currentRound.roundId}</span>
                    <span className="uppercase text-white">
                      {av.currentRound.phase === 'betting'
                        ? `Betting (${countdownSec}s)`
                        : av.currentRound.phase === 'flying'
                          ? `Flying @ ${av.currentRound.currentMultiplier.toFixed(2)}x`
                          : 'Crashed'}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-400 pt-1">
                    Predicted Crash Point (Pre-Crash)
                  </div>
                  <div className="font-mono tabular-nums text-5xl font-black text-[#9CE800]">
                    {av.currentRound.predictedCrashPoint.toFixed(2)}x
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#0B0F13] p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                    <span>Next Queued Round</span>
                    <span className="font-mono text-white">
                      #{av.nextRound?.roundId ?? av.currentRound.roundId + 1}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-400 pt-1">
                    Next Pre-Seeded Crash
                  </div>
                  <div className="font-mono tabular-nums text-5xl font-black text-white">
                    {(av.nextRound?.crashPoint ?? 1).toFixed(2)}x
                  </div>
                </div>
              </div>

              {/* Cryptographic Seed Proof */}
              <div className="rounded-lg border border-white/10 bg-[#0B0F13] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-400">Active Round Seed</span>
                  <button
                    type="button"
                    onClick={() => copyText('active-seed', av.currentRound.seed)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#9CE800] hover:underline cursor-pointer"
                  >
                    {copiedId === 'active-seed' ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy Seed
                      </>
                    )}
                  </button>
                </div>
                <div className="font-mono text-[11px] text-slate-200 break-all bg-black/40 rounded px-2.5 py-2 border border-white/5">
                  {av.currentRound.seed}
                </div>
                <div className="text-xs font-bold text-slate-400">SHA-256 Seed Hash</div>
                <div className="font-mono text-[11px] text-slate-400 break-all bg-black/40 rounded px-2.5 py-2 border border-white/5">
                  {av.currentRound.seedHash}
                </div>
              </div>

              {/* Recent Settled Crashes */}
              <div>
                <div className="text-xs font-bold text-slate-400 mb-2">
                  Recent Verified Crash Rounds
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {av.recentHistory.slice(0, 6).map((h) => (
                    <div
                      key={h.roundId}
                      className="rounded-md border border-white/10 bg-[#0B0F13] px-2.5 py-2 text-center"
                    >
                      <div className="font-mono text-[10px] text-slate-500">#{h.roundId}</div>
                      <div
                        className={`font-mono tabular-nums text-xs font-extrabold mt-0.5 ${
                          h.crashPoint >= 2 ? 'text-[#9CE800]' : 'text-slate-200'
                        }`}
                      >
                        {h.crashPoint.toFixed(2)}x
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Queued Future Rounds Table */}
            <section className="lg:col-span-5 rounded-xl border border-white/10 bg-[#13181E] p-5 sm:p-6 space-y-4">
              <div className="border-b border-white/10 pb-3">
                <h2 className="text-base font-extrabold text-white">
                  Upcoming Seed Queue (Next 6 Flights)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Committed in advance. Click Re-Seed Upcoming Round to rotate Round #
                  {av.nextRound?.roundId ?? av.currentRound.roundId + 1}.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="py-2 pr-2 font-bold">Round</th>
                      <th className="py-2 px-2 font-bold">Crash Point</th>
                      <th className="py-2 pl-2 font-bold">Seed Hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {av.upcomingRounds.map((item) => (
                      <tr key={item.roundId} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-2 font-mono tabular-nums text-slate-300 font-bold">
                          #{item.roundId}
                        </td>
                        <td
                          className={`py-2.5 px-2 font-mono tabular-nums font-extrabold ${
                            item.crashPoint >= 5
                              ? 'text-[#9CE800]'
                              : item.crashPoint >= 2
                                ? 'text-emerald-400'
                                : 'text-white'
                          }`}
                        >
                          {item.crashPoint.toFixed(2)}x
                        </td>
                        <td className="py-2.5 pl-2 font-mono text-[11px] text-slate-400">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate max-w-[140px]">{item.seedHash}</span>
                            <button
                              type="button"
                              onClick={() => copyText(`seed-${item.roundId}`, item.seed)}
                              className="text-[11px] font-bold text-slate-300 hover:text-[#9CE800] cursor-pointer shrink-0"
                            >
                              {copiedId === `seed-${item.roundId}` ? 'Copied' : 'Seed'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0B0F13] p-3.5 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Direct API Routes (Same Key)</div>
                <div className="font-mono text-[11px] text-[#9CE800]">
                  GET /api/v1/aviator/next-crash
                </div>
                <div className="font-mono text-[11px] text-sky-400">
                  POST /api/v1/aviator/predict
                </div>
              </div>
            </section>
          </div>
        ) : section === 'games' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Game List */}
            <aside className="lg:col-span-4 rounded-xl border border-white/10 bg-[#13181E] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <h2 className="text-sm font-extrabold text-white">
                  All Games ({gamesCatalog.length})
                </h2>
                <span className="text-[11px] font-mono text-slate-400">Pre-Seeded</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5 max-h-[540px] overflow-y-auto pr-1">
                {gamesCatalog.map((g) => {
                  const active = g.id === selectedGameId;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedGameId(g.id)}
                      className={`rounded-md border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#9CE800] bg-[#9CE800]/15 text-white'
                          : 'border-white/10 bg-[#0B0F13] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-extrabold uppercase truncate">{g.id}</div>
                      <div className="text-[10px] text-slate-400 truncate">{g.category}</div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Selected Game Pre-Seed Inspector */}
            <section className="lg:col-span-8 rounded-xl border border-white/10 bg-[#13181E] p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h2 className="text-lg font-extrabold text-white uppercase">
                    {selectedEndpoint?.id || selectedGameId} Pre-Seed Predictor
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {selectedEndpoint?.description || 'Pre-commits the exact seed before round play.'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void runGamePredict(false)}
                    disabled={gameBusy}
                    className="rounded-md border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                  >
                    Inspect Queued (GET)
                  </button>
                  <button
                    type="button"
                    onClick={() => void runGamePredict(true)}
                    disabled={gameBusy}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#9CE800] hover:bg-[#ADFA0D] px-3.5 py-2 text-xs font-extrabold text-[#111518] cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${gameBusy ? 'animate-spin' : ''}`} />
                    Seed New Next Round (POST)
                  </button>
                </div>
              </div>

              {/* Conditional Game Parameters */}
              {(selectedGameId === 'mines' ||
                selectedGameId === 'tower' ||
                selectedGameId === 'sports') && (
                <div className="flex flex-wrap items-center gap-4 rounded-lg border border-white/10 bg-[#0B0F13] p-3 text-xs">
                  {selectedGameId === 'mines' && (
                    <label className="flex items-center gap-2 font-bold text-slate-300">
                      Mines Count:
                      <select
                        value={minesCount}
                        onChange={(e) => setMinesCount(Number(e.target.value))}
                        className="rounded border border-white/15 bg-[#13181E] px-2 py-1 text-white"
                      >
                        {[1, 2, 3, 5, 7, 10, 12].map((n) => (
                          <option key={n} value={n}>
                            {n} Mines
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {selectedGameId === 'tower' && (
                    <label className="flex items-center gap-2 font-bold text-slate-300">
                      Tower Difficulty:
                      <select
                        value={towerDifficulty}
                        onChange={(e) =>
                          setTowerDifficulty(e.target.value as 'easy' | 'medium' | 'hard')
                        }
                        className="rounded border border-white/15 bg-[#13181E] px-2 py-1 text-white"
                      >
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                      </select>
                    </label>
                  )}
                  {selectedGameId === 'sports' && (
                    <label className="flex items-center gap-2 font-bold text-slate-300">
                      Sport Filter:
                      <select
                        value={sportFilter}
                        onChange={(e) => setSportFilter(e.target.value)}
                        className="rounded border border-white/15 bg-[#13181E] px-2 py-1 text-white"
                      >
                        <option value="all">All Sports</option>
                        <option value="football">Football</option>
                        <option value="basketball">Basketball</option>
                        <option value="tennis">Tennis</option>
                      </select>
                    </label>
                  )}
                </div>
              )}

              {/* Route Paths Banner */}
              {selectedEndpoint && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-md border border-white/10 bg-[#0B0F13] px-3 py-2">
                    <div className="text-[10px] font-bold text-slate-400">GET Endpoint</div>
                    <div className="font-mono text-[#9CE800] truncate">
                      {selectedEndpoint.getPath}
                    </div>
                  </div>
                  <div className="rounded-md border border-white/10 bg-[#0B0F13] px-3 py-2">
                    <div className="text-[10px] font-bold text-slate-400">POST Endpoint</div>
                    <div className="font-mono text-sky-400 truncate">
                      {selectedEndpoint.postPath}
                    </div>
                  </div>
                </div>
              )}

              {gameError && (
                <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300">
                  {gameError}
                </div>
              )}

              {/* Structured Pre-Seed Payload Output */}
              {gameResult && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">
                      Live Pre-Seed Prediction Payload
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('game-json', JSON.stringify(gameResult, null, 2))}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#9CE800] hover:underline cursor-pointer"
                    >
                      {copiedId === 'game-json' ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Copied JSON
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy JSON
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="rounded-lg border border-white/10 bg-[#0B0F13] p-4 font-mono text-xs text-emerald-300 overflow-x-auto max-h-[420px]">
                    {JSON.stringify(gameResult, null, 2)}
                  </pre>
                </div>
              )}
            </section>
          </div>
        ) : section === 'sports' && snapshot ? (
          <div className="space-y-6">
            {/* Sportsbook Exact Scoreline Predictions */}
            <section className="rounded-xl border border-white/10 bg-[#13181E] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-white">
                    Sportsbook Committed Match Predictions
                  </h2>
                  <p className="text-xs text-slate-400">
                    Exact scorelines, 1X2 winners, Double Chance, BTTS & O/U 2.5 from server match seeds.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#9CE800]">
                  GET / POST /api/v1/sports/predict
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="py-2 pr-3 font-bold">Match</th>
                      <th className="py-2 px-2 font-bold">Status</th>
                      <th className="py-2 px-2 font-bold">Current</th>
                      <th className="py-2 px-2 font-bold">Predicted FT</th>
                      <th className="py-2 px-2 font-bold">1X2</th>
                      <th className="py-2 px-2 font-bold">DC</th>
                      <th className="py-2 px-2 font-bold">BTTS</th>
                      <th className="py-2 pl-2 font-bold">Total 2.5</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {snapshot.sports.predictions.map((m) => (
                      <tr key={m.matchId} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-3">
                          <div className="font-bold text-white">
                            {m.homeTeam} vs {m.awayTeam}
                          </div>
                          <div className="text-[11px] text-slate-400">{m.leagueName}</div>
                        </td>
                        <td className="py-2.5 px-2 text-slate-300 uppercase font-mono text-[11px]">
                          {m.status === 'live' ? m.clockLabel : m.status}
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-slate-300">
                          {m.currentScore}
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums font-extrabold text-[#9CE800]">
                          {m.predictedFinalScore}
                        </td>
                        <td className="py-2.5 px-2 font-mono font-bold text-white">
                          {m.predicted1X2}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-slate-300">
                          {m.predictedDoubleChance}
                        </td>
                        <td className="py-2.5 px-2 text-slate-300">{m.predictedBTTS}</td>
                        <td className="py-2.5 pl-2 text-slate-300">{m.predictedTotal25}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Open Jackpots Predictions */}
            <section className="rounded-xl border border-white/10 bg-[#13181E] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-white">
                    Daily Jackpots Full-Slip Predictions
                  </h2>
                  <p className="text-xs text-slate-400">
                    Complete 1X2 slip picks and exact scores across active daily jackpots.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#9CE800]">
                  GET / POST /api/v1/jackpots/predict
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {snapshot.jackpots.jackpots.map((jp) => (
                  <div
                    key={jp.jackpotId}
                    className="rounded-lg border border-white/10 bg-[#0B0F13] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <div className="text-sm font-extrabold text-white">{jp.title}</div>
                      <div className="font-mono text-xs font-bold text-[#9CE800]">
                        Pool TSh {jp.pool.toLocaleString()}
                      </div>
                    </div>
                    <div className="space-y-1.5 text-xs">
                      {jp.matches.map((leg, i) => (
                        <div
                          key={leg.matchId}
                          className="flex items-center justify-between gap-2 py-1 border-b border-white/5 last:border-0"
                        >
                          <span className="text-slate-300 truncate">
                            {i + 1}. {leg.label}
                          </span>
                          <span className="font-mono font-extrabold text-[#9CE800] shrink-0">
                            {leg.predicted1X2}
                            {leg.predictedScore ? ` (${leg.predictedScore})` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          /* API Documentation Section */
          <div className="space-y-6">
            <section className="rounded-xl border border-white/10 bg-[#13181E] p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Code2 className="w-5 h-5 text-[#9CE800] shrink-0 mt-0.5" />
                <div>
                  <h1 className="text-lg font-extrabold text-white">
                    VieBet Unified All-Games Predictor API Documentation
                  </h1>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    Any external website or bot can integrate VieBet predictions across all{' '}
                    <span className="font-bold text-white">{gamesCatalog.length}</span> games using a
                    single Admin-generated API key. Send the same key in the{' '}
                    <code className="font-mono text-[#9CE800]">x-api-key</code> header, while targeting
                    each game&apos;s dedicated <code className="font-mono text-white">GET</code> or{' '}
                    <code className="font-mono text-white">POST</code> route. CORS is enabled on{' '}
                    <code className="font-mono text-[#9CE800]">/api/v1/*</code> for browser apps.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                <div className="rounded-lg border border-white/10 bg-[#0B0F13] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                      <Terminal className="w-3.5 h-3.5 text-[#9CE800]" />
                      cURL Example (Aviator Pre-Crash GET + POST)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'curl-doc',
                          `# GET upcoming pre-seeded crash point\ncurl -H "x-api-key: ${sampleKeyDisplay}" "${baseUrl}/api/v1/aviator/next-crash"\n\n# POST to re-seed next round & get crash prediction\ncurl -X POST -H "x-api-key: ${sampleKeyDisplay}" -H "Content-Type: application/json" -d '{"reseedNext":true,"count":5}' "${baseUrl}/api/v1/aviator/predict"`,
                        )
                      }
                      className="text-xs font-bold text-[#9CE800] hover:underline cursor-pointer"
                    >
                      {copiedId === 'curl-doc' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="font-mono text-[11px] text-slate-300 overflow-x-auto leading-relaxed">
                    {`# GET current + upcoming crash points\ncurl -H "x-api-key: ${sampleKeyDisplay}" \\\n  "${baseUrl}/api/v1/aviator/next-crash"\n\n# POST to re-seed next round cleanly\ncurl -X POST -H "x-api-key: ${sampleKeyDisplay}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"reseedNext":true,"count":5}' \\\n  "${baseUrl}/api/v1/aviator/predict"`}
                  </pre>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#0B0F13] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                      <Code2 className="w-3.5 h-3.5 text-sky-400" />
                      JavaScript Website Fetch Example
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'js-doc',
                          `const API_KEY = "${sampleKeyDisplay}";\nconst res = await fetch("${baseUrl}${selectedEndpoint?.getPath || '/api/v1/aviator/next-crash'}", {\n  headers: { "x-api-key": API_KEY }\n});\nconst prediction = await res.json();\nconsole.log(prediction);`,
                        )
                      }
                      className="text-xs font-bold text-[#9CE800] hover:underline cursor-pointer"
                    >
                      {copiedId === 'js-doc' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="font-mono text-[11px] text-emerald-300 overflow-x-auto leading-relaxed">
                    {`const API_KEY = "${sampleKeyDisplay}";\n\n// Works for any game using the exact same API key\nconst res = await fetch("${baseUrl}${selectedEndpoint?.postPath || '/api/v1/aviator/predict'}", {\n  method: "POST",\n  headers: {\n    "Content-Type": "application/json",\n    "x-api-key": API_KEY\n  },\n  body: JSON.stringify({ gameId: "${selectedEndpoint?.id || 'aviator'}", reseedNext: true })\n});\nconst data = await res.json();`}
                  </pre>
                </div>
              </div>
            </section>

            {/* Full Endpoint Matrix Table */}
            <section className="rounded-xl border border-white/10 bg-[#13181E] p-5 sm:p-6 space-y-3">
              <h2 className="text-base font-extrabold text-white">
                All-Games GET & POST Endpoint Reference
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="py-2.5 pr-3 font-bold">Game ID</th>
                      <th className="py-2.5 px-2 font-bold">Category</th>
                      <th className="py-2.5 px-2 font-bold">GET Endpoint (Inspect)</th>
                      <th className="py-2.5 px-2 font-bold">POST Endpoint (Seed & Predict)</th>
                      <th className="py-2.5 pl-2 font-bold">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {gamesCatalog.map((ep) => (
                      <tr key={ep.id} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-3 font-mono font-extrabold text-white uppercase">
                          {ep.id}
                        </td>
                        <td className="py-2.5 px-2 text-slate-300 whitespace-nowrap">
                          {ep.category}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-[#9CE800] whitespace-nowrap">
                          {ep.getPath}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-sky-400 whitespace-nowrap">
                          {ep.postPath}
                        </td>
                        <td className="py-2.5 pl-2 text-slate-400">{ep.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
