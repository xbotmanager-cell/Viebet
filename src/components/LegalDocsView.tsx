import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Lock,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_VERSION,
  PRIVACY_POLICY_TOPICS,
  TERMS_AND_CONDITIONS_TOPICS,
  type LegalTopic,
} from '../lib/legalContent';

export type LegalDocMode = 'terms' | 'privacy' | 'all';

interface LegalDocsViewProps {
  initialMode?: LegalDocMode;
  onBack?: () => void;
  isModal?: boolean;
  onCloseModal?: () => void;
}

export function LegalDocsView({
  initialMode = 'terms',
  onBack,
  isModal = false,
  onCloseModal,
}: LegalDocsViewProps) {
  const { lang, t } = useLanguage();
  const [docMode, setDocMode] = useState<LegalDocMode>(initialMode);
  const [query, setQuery] = useState('');

  const topicsToShow = useMemo(() => {
    let list: { category: 'terms' | 'privacy'; item: LegalTopic }[] = [];
    if (docMode === 'terms' || docMode === 'all') {
      list = list.concat(
        TERMS_AND_CONDITIONS_TOPICS.map((item) => ({ category: 'terms' as const, item })),
      );
    }
    if (docMode === 'privacy' || docMode === 'all') {
      list = list.concat(
        PRIVACY_POLICY_TOPICS.map((item) => ({ category: 'privacy' as const, item })),
      );
    }
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(({ item }) => {
      return (
        item.titleEn.toLowerCase().includes(q) ||
        item.titleSw.toLowerCase().includes(q) ||
        item.paragraphs.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [docMode, query]);

  const scrollToTopic = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const fullScreenBody = (
    <div className="flex min-h-full w-full flex-col bg-[#F4F5F0] text-zinc-900 dark:bg-[#0D1012] dark:text-zinc-100">
      {/* Full-Width Top Navigation Bar */}
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/95 px-4 py-4 backdrop-blur-md dark:border-white/10 dark:bg-[#14171A]/95 sm:px-8">
        <div className="mx-auto max-w-5xl space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                {onBack && !isModal && (
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 font-bold text-zinc-800 hover:border-[#9CE800] dark:border-white/15 dark:bg-[#202428] dark:text-white cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{t('Back to Sportsbook', 'Rudi Kwenye Michezo')}</span>
                  </button>
                )}
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-black text-[#497B00] dark:text-[#9CE800]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{LEGAL_VERSION}</span>
                </span>
                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t('Effective:', 'Inaanza kutumika:')} {LEGAL_EFFECTIVE_DATE}
                </span>
              </div>

              <h1 className="font-display text-xl font-extrabold tracking-tight text-zinc-950 dark:text-white sm:text-2xl">
                {docMode === 'terms'
                  ? t('VieBet Terms & Conditions', 'Masharti na Vigezo vya VieBet')
                  : docMode === 'privacy'
                    ? t('VieBet Privacy Policy', 'Sera ya Faragha ya VieBet')
                    : t(
                        'VieBet Terms & Conditions and Privacy Policy',
                        'Masharti na Vigezo pamoja na Sera ya Faragha ya VieBet',
                      )}
              </h1>
            </div>

            {isModal && onCloseModal && (
              <button
                type="button"
                onClick={onCloseModal}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-zinc-800 hover:bg-zinc-300 dark:bg-white/10 dark:text-white dark:hover:bg-white/20 cursor-pointer"
                aria-label="Close legal reader"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex flex-wrap gap-1.5 rounded-xl bg-zinc-100 p-1 dark:bg-[#1C2024]">
              <button
                type="button"
                onClick={() => setDocMode('terms')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition cursor-pointer ${
                  docMode === 'terms'
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{t('Terms & Conditions', 'Masharti na Vigezo')}</span>
              </button>

              <button
                type="button"
                onClick={() => setDocMode('privacy')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition cursor-pointer ${
                  docMode === 'privacy'
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{t('Privacy Policy', 'Sera ya Faragha')}</span>
              </button>

              <button
                type="button"
                onClick={() => setDocMode('all')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition cursor-pointer ${
                  docMode === 'all'
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t('Read Both Together', 'Soma Vyote Pamoja')}</span>
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Search text (e.g. Malipo, 18+, VAT)...', 'Tafuta maelezo...')}
                className="w-full rounded-xl border border-zinc-300 bg-white py-2 pl-9 pr-3 text-xs font-semibold text-zinc-900 focus:border-[#9CE800] focus:outline-none dark:border-white/15 dark:bg-[#1C2024] dark:text-white"
              />
            </div>
          </div>
        </div>
      </header>

      {/* Main Full-Screen Prose Document */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Quick Jump Index */}
          <aside className="lg:col-span-4">
            <div className="sticky top-40 max-h-[70vh] overflow-y-auto border-l-2 border-zinc-200 pl-4 dark:border-white/10 space-y-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400 pb-1">
                {t('Jump to Topic', 'Ruka hadi Mada')}
              </div>
              {topicsToShow.map(({ item }) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToTopic(item.id)}
                  className="block w-full py-1.5 text-left text-xs font-semibold text-zinc-700 transition hover:text-[#497B00] dark:text-zinc-300 dark:hover:text-[#9CE800] cursor-pointer leading-snug"
                >
                  {lang === 'sw' ? item.titleSw : item.titleEn}
                </button>
              ))}
            </div>
          </aside>

          {/* Continuous Pure Paragraphs — No Articles, No Boxes */}
          <div className="lg:col-span-8 space-y-10">
            <p className="border-b border-zinc-200 pb-6 text-sm leading-7 text-zinc-600 dark:border-white/10 dark:text-zinc-400">
              {t(
                'VieBet Gaming Limited operates in accordance with Gaming Board of Tanzania License References SBI00013049677294 & DCI02764892664. Below is the complete, unabridged text written in full paragraphs so every player can read our entire terms and privacy commitments from start to finish.',
                'VieBet Gaming Limited inafanya kazi chini ya leseni za Bodi ya Michezo ya Kubahatisha Tanzania SBI00013049677294 na DCI02764892664. Hapa chini kuna maelezo kamili yaliyoandikwa kwa aya ndefu ili kila mchezaji asome masharti yote na sera ya faragha kikamilifu.',
              )}
            </p>

            {topicsToShow.length === 0 ? (
              <div className="py-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
                {t('No paragraphs match your search.', 'Hakuna maelezo yanayolingana na utafutaji wako.')}
              </div>
            ) : (
              topicsToShow.map(({ category, item }, idx) => (
                <section
                  id={item.id}
                  key={item.id}
                  className={`scroll-mt-44 space-y-4 ${
                    idx > 0 ? 'border-t border-zinc-200 pt-8 dark:border-white/10' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#497B00] dark:text-[#9CE800]">
                      {category === 'terms'
                        ? t('Terms & Conditions', 'Masharti na Vigezo')
                        : t('Privacy Policy', 'Sera ya Faragha')}
                    </div>
                    <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white sm:text-xl">
                      {item.titleEn}
                    </h2>
                    {item.titleSw !== item.titleEn && (
                      <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                        {item.titleSw}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4 text-sm leading-7 text-zinc-800 dark:text-zinc-200 sm:text-[15px] sm:leading-8">
                    {item.paragraphs.map((para, pIdx) => (
                      <p key={pIdx}>{para}</p>
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>
        </div>
      </main>
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 z-[160] h-[100dvh] w-full overflow-y-auto bg-[#F4F5F0] dark:bg-[#0D1012]">
        {fullScreenBody}
      </div>
    );
  }

  return <div className="min-h-screen w-full">{fullScreenBody}</div>;
}
