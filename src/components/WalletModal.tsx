import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  History,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCelebration } from '../context/CelebrationContext';
import { useLanguage } from '../context/LanguageContext';
import { MAX_DEPOSIT, MIN_DEPOSIT } from '../lib/firebase';
import {
  detectTzProvider,
  formatTzDisplayNumber,
  getLocalTzDigits,
  TZ_PROVIDERS,
  type TzProviderInfo,
  type TzProviderKey,
} from '../lib/tanzaniaProviders';
import type { DepositRecord } from '../types/viebet';
import { ProviderBadge } from './ProviderBadge';

interface WalletModalProps {
  open: boolean;
  initialTab?: 'deposit' | 'withdraw';
  onClose: () => void;
}

type MainView = 'online' | 'paybill' | 'withdraw' | 'history';

const MALIPO_BASE_URL = 'https://app.malipopay.co.tz/pay/payviebet';

export function WalletModal({ open, initialTab = 'deposit', onClose }: WalletModalProps) {
  const {
    privateInfo,
    deposits,
    withdrawals,
    initMalipoDeposit,
    checkMalipoDepositStatus,
    requestWithdrawal,
  } = useAuth();
  const { t } = useLanguage();
  const { triggerCelebration } = useCelebration();

  const [activeView, setActiveView] = useState<MainView>(
    initialTab === 'withdraw' ? 'withdraw' : 'online',
  );
  const [showMethodPicker, setShowMethodPicker] = useState(false);

  // Clean form state with NO pre-filled amount and NO preset amount chips
  const [phoneInput, setPhoneInput] = useState('');
  const [isEditingPhone, setIsEditingPhone] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [manualProviderKey, setManualProviderKey] = useState<TzProviderKey | null>(null);

  // Paybill / Lipa Namba guide state
  const [guideProviderKey, setGuideProviderKey] = useState<TzProviderKey>('airtel');
  const [sessionRef, setSessionRef] = useState('');

  // Active Deposit & Auto-Confirmation State
  const [activeDeposit, setActiveDeposit] = useState<{
    depositId: string;
    txRef: string;
    checkoutUrl: string;
    amount: number;
    phone: string;
    provider: TzProviderInfo;
    status: 'pending' | 'successful' | 'failed';
    malipopayRef?: string;
    failureReason?: string;
  } | null>(null);

  // Withdrawal state (no pre-filled amount)
  const [wdAmount, setWdAmount] = useState('');
  const [wdPhone, setWdPhone] = useState('');
  const [withdrawalEnabled, setWithdrawalEnabled] = useState(false);

  const [busy, setBusy] = useState(false);
  const [polling, setPolling] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const phoneInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setActiveView(initialTab === 'withdraw' ? 'withdraw' : 'online');
      setShowMethodPicker(false);
      setFeedback(null);
      setAmountInput('');
      setWdAmount('');
      if (privateInfo?.phone) {
        setPhoneInput(privateInfo.phone);
        setWdPhone(privateInfo.phone);
      }
      const randomPart = Math.random().toString(36).substring(2, 7).toUpperCase();
      setSessionRef(`VIE-${randomPart}`);
    }
  }, [open, initialTab, privateInfo?.phone]);

  useEffect(() => {
    if (!open) return;
    void fetch('/api/payments/malipopay/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg: { withdrawalEnabled?: boolean } | null) => {
        if (cfg) setWithdrawalEnabled(Boolean(cfg.withdrawalEnabled));
      })
      .catch(() => undefined);
  }, [open]);

  const detectedProvider = useMemo(() => {
    if (manualProviderKey && manualProviderKey !== 'unknown') {
      return TZ_PROVIDERS[manualProviderKey];
    }
    const detected = detectTzProvider(phoneInput);
    if (detected.key === 'unknown') {
      return TZ_PROVIDERS.airtel;
    }
    return detected;
  }, [phoneInput, manualProviderKey]);

  const detectedWdProvider = useMemo(() => {
    const detected = detectTzProvider(wdPhone);
    return detected.key === 'unknown' ? TZ_PROVIDERS.vodacom : detected;
  }, [wdPhone]);

  useEffect(() => {
    if (!open || !activeDeposit) return;

    const synced = deposits.find(
      (d) => d.id === activeDeposit.depositId || d.txRef === activeDeposit.txRef,
    );
    if (synced) {
      const norm = synced.status === 'completed' ? 'successful' : synced.status;
      if (norm !== activeDeposit.status) {
        setActiveDeposit((prev) =>
          prev
            ? {
                ...prev,
                status: norm,
                malipopayRef: synced.malipopayRef || prev.malipopayRef,
                failureReason: synced.failureReason || prev.failureReason,
              }
            : prev,
        );
        if (norm === 'successful') {
          triggerCelebration({
            kind: 'deposit_completed',
            title: 'Malipo Yamethibitishwa!',
            subtitle: `TSH ${activeDeposit.amount.toLocaleString()} zimeingizwa kwenye pochi yako`,
            amount: activeDeposit.amount,
          });
        }
      }
    }

    if (activeDeposit.status !== 'pending') return;

    const targetDep: DepositRecord = synced ?? {
      id: activeDeposit.depositId,
      uid: privateInfo?.uid || '',
      amount: activeDeposit.amount,
      method: 'Malipo PayWay',
      phone: activeDeposit.phone,
      txRef: activeDeposit.txRef,
      bonusGranted: 0,
      status: 'pending',
    };

    const verifyNow = () => {
      void checkMalipoDepositStatus(targetDep).then((res) => {
        if (res.status === 'successful') {
          triggerCelebration({
            kind: 'deposit_completed',
            title: 'Malipo Yamethibitishwa!',
            subtitle: `TSH ${res.amount.toLocaleString()} zimeingizwa kwenye pochi yako`,
            amount: res.amount,
          });
        }
        setActiveDeposit((prev) =>
          prev && prev.txRef === res.txRef
            ? {
                ...prev,
                status: res.status,
                malipopayRef: res.malipopayRef,
                failureReason: res.failureReason,
              }
            : prev,
        );
      });
    };

    const timer = window.setInterval(verifyNow, 2500);
    const onFocus = () => {
      if (document.visibilityState === 'visible') verifyNow();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [open, activeDeposit, deposits, privateInfo?.uid, checkMalipoDepositStatus, triggerCelebration]);

  if (!open || !privateInfo) return null;

  const numAmount = Math.round(Number(amountInput) || 0);
  const canSubmitDeposit = !busy && numAmount >= MIN_DEPOSIT && numAmount <= MAX_DEPOSIT;
  const totalBalance =
    (privateInfo?.cashBalance ?? 0) +
    (privateInfo?.bonusBalance ?? 0) +
    (privateInfo?.giftBalance ?? 0);

  const copyToClipboard = (text: string, key: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleStartDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (numAmount < MIN_DEPOSIT || numAmount > MAX_DEPOSIT) {
      setFeedback({
        type: 'err',
        text: t(
          `Kiasi lazima kiwe kati ya TSH ${MIN_DEPOSIT.toLocaleString()} na TSH ${MAX_DEPOSIT.toLocaleString()}.`,
          `Amount must be between TSh ${MIN_DEPOSIT.toLocaleString()} and TSh ${MAX_DEPOSIT.toLocaleString()}.`,
        ),
      });
      return;
    }

    const cleanDigits = getLocalTzDigits(phoneInput);
    if (cleanDigits.length < 9) {
      setFeedback({
        type: 'err',
        text: t(
          'Tafadhali ingiza namba sahihi ya simu ya Tanzania (tarakimu 9).',
          'Please enter a valid Tanzanian mobile number (9 digits).',
        ),
      });
      return;
    }

    const cleanFormattedPhone = `+255${cleanDigits.slice(-9)}`;

    setBusy(true);
    try {
      const init = await initMalipoDeposit({
        amount: numAmount,
        phone: cleanFormattedPhone,
      });

      const checkoutUrl =
        init.checkoutUrl ||
        `${MALIPO_BASE_URL}?reference=${encodeURIComponent(init.txRef)}&amount=${init.amount}&phone=${encodeURIComponent(cleanFormattedPhone)}`;

      try {
        window.open(checkoutUrl, '_blank', 'noopener,noreferrer');
      } catch {
        // user can tap direct checkout link on waiting screen
      }

      setActiveDeposit({
        depositId: init.depositId,
        txRef: init.txRef,
        checkoutUrl,
        amount: init.amount,
        phone: cleanFormattedPhone,
        provider: detectedProvider,
        status: 'pending',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kuanzisha malipo ya Malipo PayWay.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleManualCheckStatus = async () => {
    if (!activeDeposit) return;
    setPolling(true);
    setFeedback(null);
    try {
      const targetDep: DepositRecord = deposits.find((d) => d.txRef === activeDeposit.txRef) ?? {
        id: activeDeposit.depositId,
        uid: privateInfo.uid,
        amount: activeDeposit.amount,
        method: 'Malipo PayWay',
        phone: activeDeposit.phone,
        txRef: activeDeposit.txRef,
        bonusGranted: 0,
        status: 'pending',
      };
      const res = await checkMalipoDepositStatus(targetDep);
      setActiveDeposit((prev) =>
        prev
          ? {
              ...prev,
              status: res.status,
              malipopayRef: res.malipopayRef,
              failureReason: res.failureReason,
            }
          : prev,
      );
      if (res.status === 'successful') {
        triggerCelebration({
          kind: 'deposit_completed',
          title: 'Malipo Yamethibitishwa!',
          subtitle: `TSH ${res.amount.toLocaleString()} zimeingizwa kwenye pochi yako`,
          amount: res.amount,
        });
        setFeedback({
          type: 'ok',
          text: t(
            `Malipo ya TSH ${res.amount.toLocaleString()} yamethibitishwa na kuingizwa kwenye pochi!`,
            `Payment of TSh ${res.amount.toLocaleString()} verified and credited to your wallet!`,
          ),
        });
      } else if (res.status === 'failed') {
        setFeedback({
          type: 'err',
          text: res.failureReason || t('Malipo yameshindikana au yamekataliwa.', 'Payment failed or declined.'),
        });
      } else {
        setFeedback({
          type: 'ok',
          text: t(
            'Inasubiri uthibitisho kutoka Malipo PayWay... Pochi itajazwa moja kwa moja!',
            'Waiting for Malipo PayWay confirmation... Wallet credits automatically!',
          ),
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Uhakiki umeshindikana.',
      });
    } finally {
      setPolling(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const numWd = Math.round(Number(wdAmount) || 0);

    if (numWd < 2000 || numWd > MAX_DEPOSIT) {
      setFeedback({
        type: 'err',
        text: t(
          `Kiasi cha kutoa lazima kiwe kati ya TSH 2,000 na TSH ${MAX_DEPOSIT.toLocaleString()}.`,
          `Withdrawal must be between TSh 2,000 and TSh ${MAX_DEPOSIT.toLocaleString()}.`,
        ),
      });
      return;
    }
    if (totalBalance < numWd) {
      setFeedback({
        type: 'err',
        text: t(
          `Salio halitoshi (Unazo TSH ${totalBalance.toLocaleString()}).`,
          `Insufficient balance (TSh ${totalBalance.toLocaleString()} available).`,
        ),
      });
      return;
    }

    const cleanWdDigits = getLocalTzDigits(wdPhone);
    const cleanFormattedPhone = `+255${cleanWdDigits.slice(-9)}`;

    setBusy(true);
    try {
      await requestWithdrawal({
        amount: numWd,
        phone: cleanFormattedPhone,
      });
      setWdAmount('');
      setFeedback({
        type: 'ok',
        text: t(
          `Ombi la kutoa TSH ${numWd.toLocaleString()} limetumwa! Hali: Inasubiri Uidhinishaji wa Malipo.`,
          `Withdrawal request for TSh ${numWd.toLocaleString()} submitted! Status: Waiting Approval.`,
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Ombi la kutoa limeshindikana.',
      });
    } finally {
      setBusy(false);
    }
  };

  const selectedGuideInfo = TZ_PROVIDERS[guideProviderKey];

  return (
    <div className="fixed inset-0 z-[145] flex h-[100dvh] w-full flex-col bg-[#1B1F23] text-white">
      {/* Full-Screen Top Header matching BetPawa */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#252A2D] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="font-display text-xl font-extrabold tracking-tight text-white">
            vie<span className="text-[#9CE800]">Bet</span>
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded-full bg-[#353B3F] px-3 py-1.5 font-mono text-xs font-extrabold text-white">
            <Wallet className="h-3.5 w-3.5 text-[#9CE800]" />
            <span>TSH {totalBalance.toLocaleString()}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 hover:text-white cursor-pointer"
            aria-label="Close payments"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Sub-navigation bar: "< Tumia njia nyingine ya kuweka pesa" */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#1B1F23] px-4 py-3 sm:px-6">
        {showMethodPicker ? (
          <button
            type="button"
            onClick={() => setShowMethodPicker(false)}
            className="flex items-center gap-2 text-xs font-bold text-[#9CE800] hover:underline cursor-pointer sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t('Rudi kwenye amana ya mtandaoni', 'Back to online deposit')}</span>
          </button>
        ) : activeDeposit ? (
          <button
            type="button"
            onClick={() => {
              setActiveDeposit(null);
              setFeedback(null);
            }}
            className="flex items-center gap-2 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t('Weka amana nyingine', 'Start new deposit')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowMethodPicker(true)}
            className="flex items-center gap-2 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t('Tumia njia nyingine ya kuweka pesa', 'Use another payment method')}</span>
          </button>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveView('withdraw');
              setShowMethodPicker(false);
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
              activeView === 'withdraw'
                ? 'bg-[#9CE800] text-[#1B2023]'
                : 'bg-white/10 text-zinc-200 hover:bg-white/15'
            }`}
          >
            <ArrowUpRight className="h-3 w-3" />
            <span>{t('Toa Pesa', 'Withdraw')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveView('history');
              setShowMethodPicker(false);
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
              activeView === 'history'
                ? 'bg-[#9CE800] text-[#1B2023]'
                : 'bg-white/10 text-zinc-200 hover:bg-white/15'
            }`}
          >
            <History className="h-3 w-3" />
            <span>{t('Miamala', 'History')}</span>
          </button>
        </div>
      </div>

      {/* Exact 2-Tab Underline Bar matching BetPawa screenshot (NO truncation) */}
      {(activeView === 'online' || activeView === 'paybill') && !showMethodPicker && (
        <div className="grid grid-cols-2 border-b border-white/10 bg-[#1B1F23]">
          <button
            type="button"
            onClick={() => {
              setActiveView('online');
              setFeedback(null);
            }}
            className={`relative py-3.5 text-center text-xs font-bold transition cursor-pointer sm:text-sm ${
              activeView === 'online' ? 'font-black text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span>{t('Amana ya mtandaoni', 'Online Deposit')}</span>
            {activeView === 'online' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-white" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('paybill');
              setFeedback(null);
            }}
            className={`relative py-3.5 text-center text-xs font-bold transition cursor-pointer sm:text-sm ${
              activeView === 'paybill' ? 'font-black text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span>{t('Lipa Namba & Miongozo', 'Paybill & Guide')}</span>
            {activeView === 'paybill' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-white" />
            )}
          </button>
        </div>
      )}

      {/* Full-Screen Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto w-full max-w-xl space-y-5">
          {showMethodPicker ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-black text-white sm:text-xl">
                  {t('Chagua Mtandao wa Malipo', 'Select Payment Network')}
                </h2>
                <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
                  {t(
                    'Chagua mtandao wako wa simu au badilisha kwenda kutoa pesa.',
                    'Choose your mobile money network or switch to withdrawal.',
                  )}
                </p>
              </div>

              <div className="space-y-2.5">
                {(['airtel', 'vodacom', 'tigo', 'halotel'] as TzProviderKey[]).map((key) => {
                  const p = TZ_PROVIDERS[key];
                  const isSelected = detectedProvider.key === key && activeView === 'online';
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setManualProviderKey(key);
                        setActiveView('online');
                        setShowMethodPicker(false);
                        if (!phoneInput) setPhoneInput(p.sampleNumber);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition cursor-pointer ${
                        isSelected
                          ? 'border-[#9CE800] bg-[#9CE800]/10'
                          : 'border-white/10 bg-[#23282D] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <ProviderBadge provider={key} size="md" />
                        <div>
                          <div className="text-sm font-black text-white">{p.name}</div>
                          <div className="font-mono text-xs text-zinc-400">
                            {p.prefixes.slice(0, 4).join(', ')} · Malipo PayWay
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-zinc-400" />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : activeView === 'online' ? (
            !activeDeposit ? (
              <div className="space-y-5">
                {/* Headline & Subtext matching Screenshot 1 */}
                <div>
                  <h1 className="text-xl font-black tracking-tight text-white">
                    {t(detectedProvider.swTitle, detectedProvider.enTitle)}
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-200">
                    {t(
                      'Ingiza tu kiasi cha kuweka cha chini. Hakikisha kuwa una akaunti ya pesa ya simu na pesa za kutosha kuweka amana.',
                      'Simply enter your deposit amount. Make sure you have a mobile money account with sufficient balance to complete the deposit.',
                    )}
                  </p>
                </div>

                {/* Inner Form Card matching Screenshot 1 */}
                <form
                  onSubmit={handleStartDeposit}
                  className="rounded-xl border border-white/10 bg-[#23282C] p-4 space-y-4"
                >
                  {/* Auto Verify Number & Provider Box */}
                  <div className="rounded-lg border border-white/10 bg-[#1B1F23] p-3.5">
                    <div className="flex items-center gap-3">
                      <ProviderBadge provider={detectedProvider.key} size="lg" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-zinc-400">
                            {t('Namba Yako ya Simu', 'Your Phone Number')}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#9CE800]/15 px-2 py-0.5 text-[10px] font-black text-[#9CE800]">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>{detectedProvider.brandName}</span>
                          </span>
                        </div>

                        {isEditingPhone ? (
                          <div className="mt-1.5 flex items-center gap-2">
                            <input
                              ref={phoneInputRef}
                              type="tel"
                              value={phoneInput}
                              onChange={(e) => {
                                setPhoneInput(e.target.value);
                                setManualProviderKey(null);
                              }}
                              onBlur={() => setIsEditingPhone(false)}
                              placeholder="+255 780 470 905"
                              className="w-full rounded-lg border border-[#9CE800] bg-[#14171A] px-2.5 py-1.5 font-mono text-sm font-bold text-white focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => setIsEditingPhone(false)}
                              className="rounded-lg bg-[#9CE800] px-3 py-1.5 text-xs font-black text-[#1B2023] cursor-pointer"
                            >
                              {t('Sawa', 'OK')}
                            </button>
                          </div>
                        ) : (
                          <div className="mt-1 flex items-center justify-between">
                            <span className="font-mono text-base font-bold text-white tracking-wide">
                              {formatTzDisplayNumber(phoneInput || privateInfo.phone)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setIsEditingPhone(true);
                                setTimeout(() => phoneInputRef.current?.focus(), 50);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-bold text-zinc-400 hover:text-[#9CE800] cursor-pointer"
                            >
                              <Edit2 className="h-3 w-3" />
                              <span>{t('Badilisha', 'Edit')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Amount Input (NO pre-amounts, NO preset buttons) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="dep-amount-input" className="font-bold text-white">
                        {t('Weka Kiasi', 'Enter Amount')}
                      </label>
                      <span className="text-zinc-300">
                        {t('Ada za mtandao wa simu zitatumika', 'Mobile network fees will apply')}
                      </span>
                    </div>

                    <div className="flex overflow-hidden rounded-lg border border-white/15 bg-[#1B1F23] focus-within:border-[#9CE800]">
                      <div className="flex items-center justify-center border-r border-white/15 bg-[#202428] px-3.5 font-mono text-sm font-bold text-zinc-300">
                        TSh
                      </div>
                      <input
                        id="dep-amount-input"
                        type="number"
                        min={MIN_DEPOSIT}
                        max={MAX_DEPOSIT}
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        className="w-full bg-transparent px-3.5 py-3 font-mono text-base font-bold text-white focus:outline-none"
                      />
                    </div>

                    <div className="text-xs font-medium text-zinc-400">
                      Min: {MIN_DEPOSIT.toLocaleString()}.00, Max: {MAX_DEPOSIT.toLocaleString()}.00
                    </div>
                  </div>

                  {/* WEKA PESA Button (Clean state matching Screenshot 1) */}
                  <button
                    type="submit"
                    disabled={!canSubmitDeposit}
                    className={`flex w-full items-center justify-center gap-2 rounded-lg py-3.5 text-sm font-black uppercase tracking-wider transition ${
                      canSubmitDeposit
                        ? 'bg-[#9CE800] text-[#1B2023] hover:brightness-105 cursor-pointer'
                        : 'bg-[#353A3F] text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    {busy ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>{t('Inafungua Malipo PayWay...', 'Connecting to Malipo PayWay...')}</span>
                      </>
                    ) : (
                      <span>{t('WEKA PESA', 'DEPOSIT')}</span>
                    )}
                  </button>
                </form>

                {/* Bottom Notes matching Screenshot 1 */}
                <div className="space-y-3 text-sm leading-relaxed text-zinc-300">
                  <p>
                    <strong className="text-white">
                      {t('Nini kitatokea baadaye?', 'What happens next?')}
                    </strong>{' '}
                    {t(
                      'Thibitisha ombi la kuweka pesa kwenye simu yako ili kukamilisha mchakato wa kuweka pesa.',
                      'Confirm the deposit prompt on your phone to complete the deposit process.',
                    )}
                  </p>
                  <p>
                    <strong className="text-white">{t('Kumbuka:', 'Note:')}</strong>{' '}
                    {t(
                      'Hakikisha kizuizi chochote cha kuzuia viibukizi kimezimwa.',
                      'Make sure any popup blocker is turned off.',
                    )}
                  </p>
                </div>
              </div>
            ) : (
              /* Auto-Redirect & Live Confirmation Waiting Screen */
              <div className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-[#23282C] p-6 text-center space-y-4">
                  <div className="flex justify-center">
                    {activeDeposit.status === 'successful' ? (
                      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#9CE800]/20 text-[#9CE800]">
                        <CheckCircle2 className="h-10 w-10 text-[#9CE800]" />
                      </div>
                    ) : activeDeposit.status === 'failed' ? (
                      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-500/20 text-rose-500">
                        <XCircle className="h-10 w-10 text-rose-500" />
                      </div>
                    ) : (
                      <div className="relative flex h-16 w-16 items-center justify-center">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#9CE800]/30 opacity-75" />
                        <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[#9CE800] text-[#1B2023]">
                          <RefreshCw className="h-7 w-7 animate-spin" />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <h2 className="text-lg font-black text-white">
                      {activeDeposit.status === 'successful'
                        ? t('Malipo Yamethibitishwa Kikamilifu!', 'Payment Confirmed & Credited!')
                        : activeDeposit.status === 'failed'
                          ? t('Malipo Yameshindikana', 'Payment Failed')
                          : t('Inasubiri Uthibitisho wa Malipo PayWay...', 'Waiting for Malipo PayWay Confirmation...')}
                    </h2>
                    <p className="mt-1 text-xs text-zinc-300">
                      {activeDeposit.status === 'successful'
                        ? t(
                            `Kiasi cha TSH ${activeDeposit.amount.toLocaleString()} kimeongezwa kwenye pochi yako.`,
                            `TSh ${activeDeposit.amount.toLocaleString()} has been added to your wallet.`,
                          )
                        : activeDeposit.status === 'failed'
                          ? activeDeposit.failureReason ||
                            t('Muamala haukukamilika.', 'Transaction failed or was cancelled.')
                          : t(
                              'Kamilisha malipo kwenye ukurasa wa Malipo PayWay; pochi itajazwa moja kwa moja.',
                              'Complete checkout on Malipo PayWay; your wallet updates automatically.',
                            )}
                    </p>
                  </div>

                  <div className="flex items-center justify-between rounded-lg bg-[#1B1F23] p-3.5 text-left">
                    <div className="flex items-center gap-2.5">
                      <ProviderBadge provider={activeDeposit.provider.key} size="sm" />
                      <div>
                        <div className="text-xs font-bold text-white">{activeDeposit.provider.name}</div>
                        <div className="font-mono text-[11px] text-zinc-400">{activeDeposit.phone}</div>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-sm font-black text-[#9CE800]">
                        TSH {activeDeposit.amount.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-zinc-400">{activeDeposit.status}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#1B1F23] px-3.5 py-2.5 text-xs">
                    <div className="text-left">
                      <span className="text-[10px] font-bold uppercase text-zinc-400">
                        Reference ID
                      </span>
                      <div className="font-mono font-black text-white">{activeDeposit.txRef}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(activeDeposit.txRef, 'txRef')}
                      className="inline-flex items-center gap-1 rounded bg-white/10 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/20 cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{copiedKey === 'txRef' ? t('Imenakiliwa', 'Copied') : t('Nakili', 'Copy')}</span>
                    </button>
                  </div>

                  {activeDeposit.status === 'pending' ? (
                    <div className="space-y-2">
                      <a
                        href={activeDeposit.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#9CE800] py-3 text-xs font-black text-[#1B2023] hover:brightness-105"
                      >
                        <span>{t('Fungua Malipo PayWay', 'Open Malipo PayWay Checkout')}</span>
                        <ExternalLink className="h-4 w-4" />
                      </a>

                      <button
                        type="button"
                        disabled={polling}
                        onClick={() => void handleManualCheckStatus()}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-zinc-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${polling ? 'animate-spin' : ''}`} />
                        <span>{t('Hakiki Hali Sasa', 'Verify Status Now')}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (activeDeposit.status === 'successful') {
                          onClose();
                        } else {
                          setActiveDeposit(null);
                          setFeedback(null);
                        }
                      }}
                      className="w-full rounded-lg bg-[#9CE800] py-3 text-xs font-black text-[#1B2023] hover:brightness-105 cursor-pointer"
                    >
                      {activeDeposit.status === 'successful'
                        ? t('Endelea Kubeti / Funga', 'Continue Betting')
                        : t('Jaribu Tena', 'Try Again')}
                    </button>
                  )}
                </div>
              </div>
            )
          ) : activeView === 'paybill' ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-black text-white">
                  {t('Lipa Namba ya Kampuni & Miongozo', 'Paybill Number & Guide')}
                </h2>
                <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
                  {t(
                    'Lipa moja kwa moja kwa namba ya kampuni ya Malipo PayWay na namba yako ya kumbukumbu.',
                    'Pay directly using the Malipo PayWay business number and your unique reference.',
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#23282C] p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-zinc-400">
                      {t('Namba ya Kampuni (Paybill)', 'Business Number')}
                    </span>
                    <div className="font-mono text-xl font-black text-[#9CE800]">
                      {selectedGuideInfo.defaultPaybill}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(selectedGuideInfo.defaultPaybill, 'paybill')}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/20 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copiedKey === 'paybill' ? t('Imenakiliwa', 'Copied') : t('Nakili', 'Copy')}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-zinc-400">
                      {t('Namba ya Kumbukumbu', 'Reference Code')}
                    </span>
                    <div className="font-mono text-base font-black text-white">{sessionRef}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(sessionRef, 'ref')}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/20 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copiedKey === 'ref' ? t('Imenakiliwa', 'Copied') : t('Nakili', 'Copy')}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['airtel', 'vodacom', 'tigo', 'halotel'] as TzProviderKey[]).map((key) => {
                  const p = TZ_PROVIDERS[key];
                  const active = guideProviderKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setGuideProviderKey(key)}
                      className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'border-[#9CE800] bg-[#9CE800]/15 text-white'
                          : 'border-white/10 bg-[#23282C] text-zinc-400 hover:text-white'
                      }`}
                    >
                      <ProviderBadge provider={key} size="sm" />
                      <span className="truncate">{p.brandName}</span>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#23282C] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-white">
                    {selectedGuideInfo.name} ({selectedGuideInfo.ussdCode})
                  </span>
                  <a
                    href={`tel:${encodeURIComponent(selectedGuideInfo.ussdCode)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#9CE800] px-3 py-1.5 font-mono text-xs font-black text-[#1B2023]"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>{selectedGuideInfo.ussdCode}</span>
                  </a>
                </div>

                <div className="space-y-2.5">
                  {selectedGuideInfo.steps.map((st) => (
                    <div key={st.step} className="flex items-start gap-2.5 text-xs">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono text-[11px] font-bold text-[#9CE800]">
                        {st.step}
                      </span>
                      <p className="leading-relaxed text-zinc-300">{t(st.sw, st.en)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : activeView === 'withdraw' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-black text-white">{t('Kutoa Pesa', 'Withdraw Funds')}</h2>
                <button
                  type="button"
                  onClick={() => setActiveView('online')}
                  className="text-xs font-bold text-[#9CE800] hover:underline cursor-pointer"
                >
                  {t('Rudi kwenye Amana', 'Back to Deposit')}
                </button>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <div className="font-black text-amber-300">
                    {withdrawalEnabled
                      ? t('Kutoa Pesa Papo Hapo (Malipo PayWay)', 'Instant Malipo PayWay Payouts')
                      : t('Foleni ya Uidhinishaji wa Kutoa Pesa', 'Withdrawal Approval Queue')}
                  </div>
                  <p className="mt-0.5 opacity-90">
                    {t(
                      'Pesa zitatumwa kwenye namba yako ya simu kupitia Malipo PayWay.',
                      'Funds will be transferred directly to your mobile money number.',
                    )}
                  </p>
                </div>
              </div>

              <form onSubmit={handleWithdraw} className="rounded-xl border border-white/10 bg-[#23282C] p-4 space-y-4">
                <div className="flex items-center justify-between rounded-lg bg-[#1B1F23] p-3">
                  <div className="flex items-center gap-3">
                    <ProviderBadge provider={detectedWdProvider.key} size="md" />
                    <div>
                      <div className="text-xs text-zinc-400">{t('Mtandao wa Kupokelea', 'Receiving Network')}</div>
                      <div className="text-sm font-black text-white">{detectedWdProvider.name}</div>
                    </div>
                  </div>
                  <ShieldCheck className="h-4 w-4 text-[#9CE800]" />
                </div>

                <div className="space-y-1">
                  <label htmlFor="wd-phone-input" className="block text-xs font-bold text-zinc-200">
                    {t('Namba ya Kupokea Pesa', 'Receiving Phone Number')}
                  </label>
                  <input
                    id="wd-phone-input"
                    type="tel"
                    value={wdPhone}
                    onChange={(e) => setWdPhone(e.target.value)}
                    placeholder="+255 780 470 905"
                    className="w-full rounded-lg border border-white/15 bg-[#1B1F23] px-3.5 py-2.5 font-mono text-sm text-white focus:border-[#9CE800] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="wd-amount-input" className="font-bold text-zinc-200">
                      {t('Kiasi cha Kutoa (TSH)', 'Withdrawal Amount (TSH)')}
                    </label>
                    <span className="font-mono text-zinc-400">
                      {t('Salio', 'Available')}: TSH {totalBalance.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex overflow-hidden rounded-lg border border-white/15 bg-[#1B1F23] focus-within:border-[#9CE800]">
                    <div className="flex items-center justify-center border-r border-white/15 bg-[#202428] px-3.5 font-mono text-sm font-bold text-zinc-300">
                      TSh
                    </div>
                    <input
                      id="wd-amount-input"
                      type="number"
                      min={2000}
                      max={Math.max(2000, Math.min(MAX_DEPOSIT, totalBalance))}
                      value={wdAmount}
                      onChange={(e) => setWdAmount(e.target.value)}
                      className="w-full bg-transparent px-3.5 py-3 font-mono text-base font-bold text-white focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy || totalBalance < 2000}
                  className="w-full rounded-lg bg-[#9CE800] py-3.5 text-sm font-black uppercase tracking-wider text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? t('Inatuma Ombi...', 'Submitting...') : t('TOA PESA', 'WITHDRAW')}
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-black text-white">
                  {t('Historia ya Malipo', 'Payment History')} ({deposits.length + withdrawals.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveView('online')}
                  className="text-xs font-bold text-[#9CE800] hover:underline cursor-pointer"
                >
                  {t('Rudi kwenye Amana', 'Back to Deposit')}
                </button>
              </div>

              {deposits.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#23282C] p-6 text-center text-xs text-zinc-400">
                  {t('Bado huna muamala wowote wa malipo.', 'No payment transactions yet.')}
                </div>
              ) : (
                <div className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
                  {deposits.slice(0, 12).map((d) => {
                    const normStatus = d.status === 'completed' ? 'successful' : d.status;
                    const pInfo = detectTzProvider(d.phone);
                    return (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-3 bg-[#23282C] px-4 py-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ProviderBadge provider={pInfo.key} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-white">
                              {pInfo.name} · {d.txRef || d.id}
                            </div>
                            <div className="font-mono text-[11px] text-zinc-400">{d.phone}</div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right font-mono">
                            <div className="font-black text-white">TSH {d.amount.toLocaleString()}</div>
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                                normStatus === 'successful'
                                  ? 'bg-[#9CE800]/20 text-[#9CE800]'
                                  : normStatus === 'failed'
                                    ? 'bg-rose-500/20 text-rose-400'
                                    : 'bg-amber-500/20 text-amber-400'
                              }`}
                            >
                              {normStatus}
                            </span>
                          </div>
                          {normStatus === 'pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveDeposit({
                                  depositId: d.id,
                                  txRef: d.txRef || d.id,
                                  checkoutUrl: `${MALIPO_BASE_URL}?reference=${encodeURIComponent(d.txRef || d.id)}&amount=${d.amount}&phone=${encodeURIComponent(d.phone)}`,
                                  amount: d.amount,
                                  phone: d.phone,
                                  provider: pInfo,
                                  status: 'pending',
                                });
                                setActiveView('online');
                              }}
                              className="rounded-lg border border-white/10 p-1.5 hover:bg-white/10 cursor-pointer"
                              title={t('Fungua / Hakiki', 'Open / Verify')}
                            >
                              <RefreshCw className="h-3.5 w-3.5 text-[#9CE800]" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                feedback.type === 'ok'
                  ? 'border-[#9CE800]/40 bg-[#9CE800]/15 text-[#9CE800]'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
