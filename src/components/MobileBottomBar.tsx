import { ClipboardList, Menu, ReceiptText, Trophy, User } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { AppTab } from '../types/viebet';

interface MobileBottomBarProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  slipCount: number;
  activeBetsCount: number;
  liveCount?: number;
  slipTotalOdds?: number;
  slipBonusAmount?: number;
  onOpenBetslip: () => void;
  onOpenDrawer: () => void;
}

export function MobileBottomBar({
  activeTab,
  setActiveTab,
  slipCount,
  activeBetsCount,
  slipTotalOdds = 1,
  slipBonusAmount = 0,
  onOpenBetslip,
  onOpenDrawer,
}: MobileBottomBarProps) {
  const { t } = useLanguage();

  return (
    <>
      {/* Dynamic Slim Lime Win Bonus Strip matching BetPawa mobile footer */}
      <button
        type="button"
        onClick={onOpenBetslip}
        className="lg:hidden fixed bottom-14 inset-x-0 z-30 w-full bg-[#9CE800] text-[#1B2023] px-3 py-1 text-center text-[11px] font-semibold truncate border-t border-[#84C600] flex items-center justify-center gap-1.5 active:brightness-95 cursor-pointer"
      >
        {slipCount > 0 ? (
          <>
            <span className="font-bold">Odds: {Number(slipTotalOdds || 1).toFixed(2)}</span>
            <span>·</span>
            <span>
              {t('Win bonus:', 'Bonasi ya ushindi:')}{' '}
              <strong className="font-black">
                TSH {Number(slipBonusAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </strong>
            </span>
          </>
        ) : (
          <>
            {t('Add matches to get a', 'Ongeza mechi kupata')}{' '}
            <strong className="font-black">
              {t('1250% Win Bonus.', 'Bonasi ya Ushindi ya 1250%.')}
            </strong>
          </>
        )}
      </button>

      {/* Exact BetPawa 5-Button Mobile Footer: Menu | Sports | Betslip | My Bets | Account */}
      <nav
        aria-label="Mobile app navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#252A2D] dark:bg-[#14171A] text-white border-t border-black/30 dark:border-white/10 grid grid-cols-5 h-14"
      >
        <button
          type="button"
          onClick={onOpenDrawer}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          <Menu className="w-4 h-4" />
          <span>{t('Menu', 'Menyu')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sports')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
            activeTab === 'sports' || activeTab === 'live'
              ? 'text-[#9CE800]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>{t('Sports', 'Michezo')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenBetslip}
          className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          <div className="relative">
            <ReceiptText className="w-4 h-4" />
            {slipCount > 0 && (
              <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#9CE800] px-1 font-mono text-[9px] font-black text-[#1B2023]">
                {slipCount}
              </span>
            )}
          </div>
          <span>{t('Betslip', 'Mkeka')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('mybets')}
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
            activeTab === 'mybets' ? 'text-[#9CE800]' : 'text-slate-300 hover:text-white'
          }`}
        >
          <div className="relative">
            <ClipboardList className="w-4 h-4" />
            {activeBetsCount > 0 && (
              <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#9CE800] px-1 font-mono text-[9px] font-black text-[#1B2023]">
                {activeBetsCount}
              </span>
            )}
          </div>
          <span>{t('My Bets', 'Beti zangu')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('account')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
            activeTab === 'account' || activeTab === 'transactions'
              ? 'text-[#9CE800]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <User className="w-4 h-4" />
          <span>{t('Account', 'Akaunti')}</span>
        </button>
      </nav>
    </>
  );
}
