import { useEffect, useState } from 'react';
import { ChevronUp, Smartphone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import type { AppTab } from '../types/viebet';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface FooterProps {
  onNavigate: (tab: AppTab) => void;
  onOpenWallet: () => void;
}

export function Footer({ onNavigate, onOpenWallet }: FooterProps) {
  const { isAdmin, effectiveLimits } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installTip, setInstallTip] = useState<string | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const handleInstallApp = async (platform: 'ios' | 'android' | 'pwa') => {
    if (deferredPrompt && platform !== 'ios') {
      try {
        await deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        setDeferredPrompt(null);
        return;
      } catch {
        // fall through to inline guidance
      }
    }
    const msg =
      platform === 'ios'
        ? t(
            'On iPhone/iPad Safari, tap Share → "Add to Home Screen" to install vieBet (@viebet).',
            'Kwenye iPhone/iPad Safari, gusa Share → "Add to Home Screen" kuweka vieBet.',
          )
        : t(
            'Open your browser menu (⋮) and tap "Install App" or "Add to Home screen" for vieBet.',
            'Fungua menyu ya kivinjari (⋮) kisha gusa "Install App" au "Weka kwenye skrini ya mwanzo".',
          );
    setInstallTip(msg);
    window.setTimeout(() => setInstallTip(null), 5000);
  };

  return (
    <footer className="mt-8 border-t border-black/30 bg-[#1B1F22] text-slate-300 dark:border-white/10 dark:bg-[#14171A]">
      <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 space-y-6">
        {/* Quick Links Columns matching Screenshot 3 */}
        <div className="grid grid-cols-2 gap-6 border-b border-white/10 pb-6 sm:grid-cols-4">
          <div className="space-y-2 text-xs">
            <div className="font-extrabold text-white">{t('Sportsbook', 'Michezo')}</div>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('sports');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Sports', 'Michezo')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('live');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Live Now', 'Mubashara')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('jackpots');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  Jackpots
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('mybets');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('My Bets', 'Beti Zangu')}
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <div className="font-extrabold text-white">{t('Games', 'Michezo ya Kasino')}</div>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('crash');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Casino', 'Kasino')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('crash');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Live Casino', 'Live Kasino')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('sports');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  Virtuals
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('crash');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Crash Games', 'Michezo ya Crash')}
                </button>
              </li>
              {(effectiveLimits.predictorPublic || isAdmin) && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('predictor');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="font-bold text-[#9CE800] hover:underline cursor-pointer"
                  >
                    VieBet Predictor & API
                  </button>
                </li>
              )}
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <div className="font-extrabold text-white">{t('My Account', 'Akaunti')}</div>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('account');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('My Account', 'Akaunti yangu')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('promos');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Refer & Bonus', 'Alika & Bonasi')}
                </button>
              </li>
              {isAdmin && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('admin');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="font-bold text-[#9CE800] hover:underline cursor-pointer"
                  >
                    Admin Console
                  </button>
                </li>
              )}
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <div className="font-extrabold text-white">{t('Support & Legal', 'Msaada na Sheria')}</div>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <span className="font-mono font-bold text-[#9CE800]">
                  {t('24/7 Live Support', 'Msaada wa Masaa 24/7')}
                </span>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenWallet}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Malipo PayWay Deposit', 'Weka Pesa Malipo PayWay')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('terms');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Terms & Conditions', 'Masharti na Vigezo')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('privacy');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#9CE800] cursor-pointer"
                >
                  {t('Privacy Policy', 'Sera ya Faragha')}
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Social Links (@viebet) + Payment Methods Row (Screenshot 3) */}
        <div className="flex flex-col gap-5 border-b border-white/10 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
              <span>{t('Follow Us', 'Pata taarifa zaidi')}</span>
              <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#9CE800]">
                @viebet
              </span>
            </div>
            <div className="flex items-center gap-4">
              {/* Facebook -> @viebet */}
              <a
                href="https://facebook.com/viebet"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook @viebet"
                title="Facebook @viebet"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 text-white hover:bg-[#9CE800] hover:text-[#1B2023] transition-colors"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5H16.8V5c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3V11H7.5v3h2.6v8h3.4Z" />
                </svg>
              </a>

              {/* X (Twitter) -> @viebet */}
              <a
                href="https://x.com/viebet"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X @viebet"
                title="X @viebet"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 text-white hover:bg-[#9CE800] hover:text-[#1B2023] transition-colors"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.244 2H21.5l-7.11 8.127L22.75 22h-6.545l-5.127-6.705L5.21 22H1.95l7.605-8.693L1.5 2h6.71l4.634 6.127L18.244 2Zm-1.148 18h1.805L7.23 3.896H5.293L17.096 20Z" />
                </svg>
              </a>

              {/* Instagram -> @viebet */}
              <a
                href="https://instagram.com/viebet"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram @viebet"
                title="Instagram @viebet"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 text-white hover:bg-[#9CE800] hover:text-[#1B2023] transition-colors"
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
              </a>
            </div>
          </div>

          {/* Payment Method: Malipo PayWay ONLY */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-300">
              {t('Payment Methods', 'Njia ya Malipo')}
            </div>
            <button
              type="button"
              onClick={onOpenWallet}
              className="flex items-center gap-2.5 rounded-lg bg-white/5 px-3 py-2 border border-white/10 hover:border-[#9CE800] transition-colors cursor-pointer"
            >
              <span className="rounded bg-[#9CE800] px-2.5 py-1 text-xs font-black text-[#1B2023]">
                Malipo PayWay
              </span>
              <span className="text-[11px] text-slate-400">
                TSh 1,000 – 2,000,000
              </span>
            </button>
          </div>
        </div>

        {/* Language Toggle Row matching Screenshot 3 */}
        <div className="flex items-center justify-between border-b border-white/10 pb-5">
          <span className="text-xs font-bold text-slate-300">
            {t('Change Language', 'Badilisha Lugha')}
          </span>
          <div className="inline-flex items-center rounded-full bg-[#2A2F33] p-1">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold transition-colors cursor-pointer ${
                lang === 'en' ? 'bg-[#3C4348] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <span aria-hidden="true">🇬🇧</span>
              <span>EN</span>
            </button>
            <button
              type="button"
              onClick={() => setLang('sw')}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold transition-colors cursor-pointer ${
                lang === 'sw' ? 'bg-[#3C4348] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <span aria-hidden="true">🇹🇿</span>
              <span>SW</span>
            </button>
          </div>
        </div>

        {/* Regulatory License & 18+ Copy matching Screenshot 3 */}
        <div className="space-y-3 text-xs leading-relaxed text-slate-400">
          <p>
            {t(
              'Your bets and payouts are processed by VieBet Gaming Limited, licensed and regulated by the Gaming Board of Tanzania.',
              'Dau na malipo yako yanachakatwa na VieBet Gaming Limited, ambayo imepewa leseni na kusimamiwa na Bodi ya Michezo ya Kubahatisha Tanzania.',
            )}
          </p>
          <p className="font-mono font-bold text-slate-300">
            {t(
              'License No. SBI00013049677294 & DCI02764892664',
              'Leseni No. SBI00013049677294 na DCI02764892664',
            )}
          </p>
          <p>
            {t(
              'All sports fixtures, results, and Casino games on vieBet (@viebet) are 100% computer-simulated. You must be 18 or older to bet. Gambling is addictive and can be psychologically harmful.',
              'Mechi zote, matokeo, na michezo ya Kasino kwenye vieBet (@viebet) inaendeshwa na kompyuta. Lazima uwe na umri wa miaka 18 na zaidi ili kuweka kamari. Kuweka kamari kunalevya na kunaweza kudhuru kisaikolojia.',
            )}
          </p>
        </div>

        {/* Mobile Apps / PWA Install Row matching Screenshot 3 */}
        <div className="space-y-3 pt-1">
          <div>
            <div className="text-xs font-extrabold text-white">
              {t('Mobile Apps', 'App za Simu')}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {t(
                'Enjoy vieBet wherever you are, via our Web App for iOS and Android, or add vieBet to your home screen.',
                'Furahia vieBet popote ulipo, kupitia App zetu za iOS na Android, au weka vieBet kwenye skrini yako ya mwanzo.',
              )}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void handleInstallApp('ios')}
              className="flex items-center gap-2 rounded-lg border border-white/20 bg-[#121518] px-2.5 py-2 text-left text-white hover:border-[#9CE800] cursor-pointer"
            >
              <Smartphone className="h-4 w-4 shrink-0 text-white" />
              <div className="min-w-0 leading-tight">
                <div className="text-[9px] text-slate-400 truncate">Download on the</div>
                <div className="text-[11px] font-black truncate">App Store</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handleInstallApp('android')}
              className="flex items-center gap-2 rounded-lg border border-white/20 bg-[#121518] px-2.5 py-2 text-left text-white hover:border-[#9CE800] cursor-pointer"
            >
              <Smartphone className="h-4 w-4 shrink-0 text-[#9CE800]" />
              <div className="min-w-0 leading-tight">
                <div className="text-[9px] text-slate-400 truncate">Download our</div>
                <div className="text-[11px] font-black truncate">Android App</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handleInstallApp('pwa')}
              className="flex items-center gap-2 rounded-lg border border-white/20 bg-[#121518] px-2.5 py-2 text-left text-white hover:border-[#9CE800] cursor-pointer"
            >
              <span className="text-[10px] font-black text-[#9CE800] shrink-0">PWA</span>
              <div className="min-w-0 leading-tight">
                <div className="text-[9px] text-slate-400 truncate">Install</div>
                <div className="text-[11px] font-black truncate">Web App</div>
              </div>
            </button>
          </div>

          {installTip && (
            <div className="rounded-lg border border-[#9CE800]/40 bg-[#9CE800]/10 px-3 py-2 text-xs font-semibold text-[#9CE800]">
              {installTip}
            </div>
          )}
        </div>

        {/* Centered Back to top matching Screenshot 3 */}
        <div className="pt-2 text-center">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-white hover:text-[#9CE800] cursor-pointer"
          >
            <ChevronUp className="h-4 w-4" />
            <span>{t('Back to top', 'Kurudi juu')}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
