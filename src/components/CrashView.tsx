import { useCallback, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  CASINO_CATALOG,
  CasinoGameBottomBar,
  CasinoTileArtwork,
  FlightInstantGame,
  GoldenDiceGame,
  PawaHeroMinesGame,
  Slot777Game,
  WheelOfLuckGame,
  type CasinoGameId,
} from './CasinoGames';
import { AviatorGame } from './AviatorGame';
import { HeadsTailsGame } from './HeadsTailsGame';
import {
  BaccaratGame,
  BlackjackGame,
  HiLoGame,
  RouletteGame,
  VideoPokerGame,
} from './casino/TableGames';
import {
  DragonTowerGame,
  KenoGame,
  LimboGame,
  PenaltyShootoutGame,
  PlinkoGame,
  ScratchCardGame,
  SicBoGame,
} from './casino/ArcadeGames';

type LobbyFilter =
  | 'Home'
  | 'All'
  | 'Popular'
  | 'Hot'
  | 'Crash & Flight'
  | 'Card & Table'
  | 'Arcade & Grid'
  | 'Slots & Scratch';

const FAV_STORAGE_KEY = 'viebet_casino_favorites_v2';

export function CrashView({
  onOpenWallet,
}: {
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
}) {
  const [selectedGame, setSelectedGame] = useState<CasinoGameId | null>(null);
  const [lobbyFilter, setLobbyFilter] = useState<LobbyFilter>('Home');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<CasinoGameId[]>(() => {
    try {
      const saved = localStorage.getItem(FAV_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as CasinoGameId[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage failure
    }
    return [];
  });

  const toggleFavorite = useCallback((id: CasinoGameId) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);



  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CASINO_CATALOG.filter((g) => {
      if (onlyFavorites && !favorites.includes(g.id)) return false;
      if (q && !g.title.toLowerCase().includes(q) && !g.subtitle.toLowerCase().includes(q)) return false;
      if (lobbyFilter === 'Popular') return g.popular;
      if (lobbyFilter === 'Hot') return g.hot;
      if (
        lobbyFilter === 'Crash & Flight' ||
        lobbyFilter === 'Card & Table' ||
        lobbyFilter === 'Arcade & Grid' ||
        lobbyFilter === 'Slots & Scratch'
      ) {
        return g.category === lobbyFilter;
      }
      return true;
    });
  }, [favorites, lobbyFilter, onlyFavorites, searchQuery]);

  const favoriteGames = useMemo(
    () => CASINO_CATALOG.filter((g) => favorites.includes(g.id)),
    [favorites],
  );

  const badgeStyle = (color?: 'amber' | 'lime' | 'purple' | 'rose') => {
    if (color === 'amber') return 'bg-gradient-to-r from-amber-500 to-orange-500 text-white';
    if (color === 'purple') return 'bg-fuchsia-600 text-white';
    if (color === 'rose') return 'bg-rose-600 text-white';
    return 'bg-[#9CE800] text-[#1B2023]';
  };

  const renderGameTile = (game: (typeof CASINO_CATALOG)[number]) => {
    const isFav = favorites.includes(game.id);
    return (
      <div
        key={game.id}
        className="group relative aspect-square rounded-xl overflow-hidden bg-[#1D2225] border border-white/10 hover:border-[#9CE800] transition-all cursor-pointer shadow-md"
        onClick={() => setSelectedGame(game.id)}
      >
        <CasinoTileArtwork id={game.id} title={game.title} />

        {game.badge && (
          <div
            className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-extrabold shadow flex items-center gap-1 ${badgeStyle(game.badgeColor)}`}
          >
            {game.badge === '4x Bets' && <Flame className="w-3 h-3" />}
            <span>{game.badge}</span>
          </div>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleFavorite(game.id);
          }}
          aria-label={`Toggle favorite ${game.title}`}
          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/55 hover:bg-black/80 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Star
            className={`w-4 h-4 ${isFav ? 'text-[#9CE800] fill-[#9CE800]' : 'text-white/80'}`}
          />
        </button>
      </div>
    );
  };

  // --- CASINO LOBBY VIEW (Matches betPawa.co.tz/casino layout) ---
  if (!selectedGame) {
    return (
      <div className="bg-[#121618] text-white min-h-[calc(100vh-140px)]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-5">
          {/* betPawa-Style Dark Filter Pill Ribbon */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search casino games"
              className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border cursor-pointer ${
                searchOpen
                  ? 'bg-[#9CE800] text-[#1B2023] border-[#9CE800]'
                  : 'bg-[#252A2D] text-slate-200 border-white/10 hover:border-white/30'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              aria-label="Filter favorite games"
              className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border cursor-pointer ${
                onlyFavorites
                  ? 'bg-[#9CE800] text-[#1B2023] border-[#9CE800]'
                  : 'bg-[#252A2D] text-slate-200 border-white/10 hover:border-white/30'
              }`}
            >
              <Star className={`w-4 h-4 ${onlyFavorites ? 'fill-[#1B2023]' : ''}`} />
            </button>

            {(
              [
                'Home',
                'All',
                'Popular',
                'Hot',
                'Crash & Flight',
                'Card & Table',
                'Arcade & Grid',
                'Slots & Scratch',
              ] as const
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setLobbyFilter(cat)}
                className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  lobbyFilter === cat
                    ? 'bg-[#6F9F00] text-white border border-[#9CE800]/60'
                    : 'bg-[#252A2D] text-slate-200 border border-white/10 hover:bg-[#32383C]'
                }`}
              >
                {cat === 'Popular' && '💥 '}
                {cat === 'Hot' && '🔥 '}
                {cat}
              </button>
            ))}
          </div>

          {searchOpen && (
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Roulette, Blackjack, Plinko, Penalty, Keno, Aviator..."
                className="w-full pl-9 pr-9 py-2 rounded-lg bg-[#1F2427] border border-white/15 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#9CE800]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Favorites Section */}
          {lobbyFilter === 'Home' && !onlyFavorites && !searchQuery && favoriteGames.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Star className="w-4 h-4 text-slate-300" />
                <h2 className="text-sm sm:text-base font-extrabold text-white">Favorites</h2>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                {favoriteGames.map(renderGameTile)}
              </div>
            </section>
          )}

          {/* Popular in Tanzania / Filtered Casino Grid */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                <span className="inline-block w-4 h-3 rounded-xs bg-gradient-to-br from-emerald-500 via-black to-sky-400 border border-white/20" />
                <span>
                  {onlyFavorites
                    ? 'Your Favorite Games'
                    : lobbyFilter === 'Home'
                      ? 'Popular in Tanzania'
                      : `${lobbyFilter} Games (${filteredGames.length})`}
                </span>
              </h2>
              <span className="text-xs text-slate-400 font-semibold">
                {CASINO_CATALOG.length} Instant Games
              </span>
            </div>

            {filteredGames.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#1D2225] border border-white/10 text-center text-xs text-slate-300">
                No casino games matched your filter.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                {filteredGames.map(renderGameTile)}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // --- ACTIVE GAME VIEW ---
  const currentMeta = CASINO_CATALOG.find((g) => g.id === selectedGame);

  if (selectedGame === 'aviator') {
    return (
      <AviatorGame
        isFavorite={favorites.includes('aviator')}
        onToggleFavorite={() => toggleFavorite('aviator')}
        onCloseGame={() => setSelectedGame(null)}
        onOpenWallet={onOpenWallet}
      />
    );
  }

  return (
    <div className="bg-[#121618] min-h-[calc(100vh-140px)]">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Back to Casino Lobby + Quick Switcher Strip */}
        <div className="bg-[#1E2427] border border-white/10 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setSelectedGame(null)}
              className="px-3 py-1.5 rounded bg-[#252A2D] hover:bg-[#353B3F] text-[#9CE800] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Casino Lobby</span>
            </button>
            <span className="text-xs font-extrabold text-white px-1 shrink-0">
              {currentMeta?.title}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {CASINO_CATALOG.slice(0, 12).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGame(g.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedGame === g.id
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'bg-[#252A2D] text-slate-300 hover:text-white'
                }`}
              >
                {g.title}
              </button>
            ))}
          </div>
        </div>

        {selectedGame === 'heads-tails' ? (
          <div className="space-y-3">
            <HeadsTailsGame onOpenWallet={onOpenWallet} />
            <CasinoGameBottomBar
              title="Heads & Tails"
              rules="Pick Heads or Tails before tossing the 3D coin. Every winning flip pays 1.96x stake straight to your VieBet balance."
              isFavorite={favorites.includes('heads-tails')}
              onToggleFavorite={() => toggleFavorite('heads-tails')}
              onCloseGame={() => setSelectedGame(null)}
              onOpenWallet={() => onOpenWallet('deposit')}
            />
          </div>
        ) : selectedGame === 'slot777' ? (
          <Slot777Game
            isFavorite={favorites.includes('slot777')}
            onToggleFavorite={() => toggleFavorite('slot777')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'wheel' ? (
          <WheelOfLuckGame
            isFavorite={favorites.includes('wheel')}
            onToggleFavorite={() => toggleFavorite('wheel')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'mines' ? (
          <PawaHeroMinesGame
            isFavorite={favorites.includes('mines')}
            onToggleFavorite={() => toggleFavorite('mines')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'dice' ? (
          <GoldenDiceGame
            isFavorite={favorites.includes('dice')}
            onToggleFavorite={() => toggleFavorite('dice')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'roulette' ? (
          <RouletteGame
            isFavorite={favorites.includes('roulette')}
            onToggleFavorite={() => toggleFavorite('roulette')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'blackjack' ? (
          <BlackjackGame
            isFavorite={favorites.includes('blackjack')}
            onToggleFavorite={() => toggleFavorite('blackjack')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'baccarat' ? (
          <BaccaratGame
            isFavorite={favorites.includes('baccarat')}
            onToggleFavorite={() => toggleFavorite('baccarat')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'poker' ? (
          <VideoPokerGame
            isFavorite={favorites.includes('poker')}
            onToggleFavorite={() => toggleFavorite('poker')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'hilo' ? (
          <HiLoGame
            isFavorite={favorites.includes('hilo')}
            onToggleFavorite={() => toggleFavorite('hilo')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'plinko' ? (
          <PlinkoGame
            isFavorite={favorites.includes('plinko')}
            onToggleFavorite={() => toggleFavorite('plinko')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'tower' ? (
          <DragonTowerGame
            isFavorite={favorites.includes('tower')}
            onToggleFavorite={() => toggleFavorite('tower')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'keno' ? (
          <KenoGame
            isFavorite={favorites.includes('keno')}
            onToggleFavorite={() => toggleFavorite('keno')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'scratch' ? (
          <ScratchCardGame
            isFavorite={favorites.includes('scratch')}
            onToggleFavorite={() => toggleFavorite('scratch')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'penalty' ? (
          <PenaltyShootoutGame
            isFavorite={favorites.includes('penalty')}
            onToggleFavorite={() => toggleFavorite('penalty')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'limbo' ? (
          <LimboGame
            isFavorite={favorites.includes('limbo')}
            onToggleFavorite={() => toggleFavorite('limbo')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'sicbo' ? (
          <SicBoGame
            isFavorite={favorites.includes('sicbo')}
            onToggleFavorite={() => toggleFavorite('sicbo')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : selectedGame === 'jetx' ||
          selectedGame === 'air-ace' ||
          selectedGame === 'navigator' ||
          selectedGame === 'fury-flight' ? (
          <FlightInstantGame
            gameId={selectedGame}
            title={currentMeta?.title || 'Flight'}
            subtitle={currentMeta?.subtitle || 'Instant Flight Multiplier'}
            isFavorite={favorites.includes(selectedGame)}
            onToggleFavorite={() => toggleFavorite(selectedGame)}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        ) : (
          <FlightInstantGame
            gameId={selectedGame}
            title={currentMeta?.title || 'Flight'}
            subtitle={currentMeta?.subtitle || 'Instant Flight Multiplier'}
            isFavorite={favorites.includes(selectedGame)}
            onToggleFavorite={() => toggleFavorite(selectedGame)}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={() => onOpenWallet('deposit')}
          />
        )}
      </div>
    </div>
  );
}
