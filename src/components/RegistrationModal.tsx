import React, { useEffect, useState } from 'react';
import { BookOpen, Phone, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TERMS_VERSION } from '../lib/firebase';
import { LegalDocsView } from './LegalDocsView';

function formatReadableAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Registration failed.';
  try {
    const parsed = JSON.parse(raw) as { error?: string; path?: string };
    if (parsed?.error) {
      return `Account setup error (${parsed.path || 'database'}): ${parsed.error}`;
    }
  } catch {
    // not JSON
  }
  return raw;
}

export function RegistrationModal() {
  const { firebaseUser, needsOnboarding, pendingRefCode, completeRegistration, signOutUser } =
    useAuth();
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [phone, setPhone] = useState('+255 ');
  const [referralCodeInput, setReferralCodeInput] = useState(pendingRefCode);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [legalReaderMode, setLegalReaderMode] = useState<'terms' | 'privacy' | 'all' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (firebaseUser?.displayName && !displayName) {
      setDisplayName(firebaseUser.displayName);
    }
  }, [firebaseUser?.displayName, displayName]);

  useEffect(() => {
    if (pendingRefCode && !referralCodeInput) {
      setReferralCodeInput(pendingRefCode);
    }
  }, [pendingRefCode, referralCodeInput]);

  if (!needsOnboarding || !firebaseUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await completeRegistration({
        displayName,
        phone,
        referralCodeInput,
        termsAccepted,
      });
    } catch (err) {
      setError(formatReadableAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-[150] flex h-[100dvh] w-full flex-col bg-[#F4F5F0] dark:bg-[#121518] text-[#252A2D] dark:text-white">
        <div className="border-b border-white/10 bg-[#252A2D] px-4 py-4 text-white sm:px-6 shrink-0">
          <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-display text-lg font-extrabold tracking-tight">
                vie<span className="text-[#9CE800]">Bet</span> · Complete Your Registration
              </div>
              <p className="text-xs text-slate-300">
                Signed in as {firebaseUser.email}. Add your phone number and accept our Terms &amp; Privacy Policy.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="shrink-0 rounded-lg border border-white/20 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/10 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto w-full max-w-xl space-y-5">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#252A2D] dark:text-white" htmlFor="reg-name">
                Full Name / Display Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                minLength={2}
                maxLength={64}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Alex Mwanza"
                className="w-full px-3.5 py-3 rounded-lg bg-white dark:bg-[#1A1E22] border border-[#D4D8D2] dark:border-white/15 text-sm font-semibold text-[#252A2D] dark:text-white focus:outline-none focus:border-[#252A2D] dark:focus:border-[#9CE800]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#252A2D] dark:text-white" htmlFor="reg-phone">
                Phone Number (Required for Malipo PayWay &amp; Alerts)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#6F7679] dark:text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  minLength={6}
                  maxLength={24}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+255 712 345 678"
                  className="w-full pl-10 pr-3.5 py-3 rounded-lg bg-white dark:bg-[#1A1E22] border border-[#D4D8D2] dark:border-white/15 text-sm font-bold text-[#252A2D] dark:text-white font-mono-num focus:outline-none focus:border-[#252A2D] dark:focus:border-[#9CE800]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#252A2D] dark:text-white" htmlFor="reg-ref">
                Referral Code (Optional)
              </label>
              <input
                id="reg-ref"
                type="text"
                maxLength={24}
                value={referralCodeInput}
                onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                placeholder="e.g. VIE-ABCD12"
                className="w-full px-3.5 py-3 rounded-lg bg-white dark:bg-[#1A1E22] border border-[#D4D8D2] dark:border-white/15 text-sm font-bold text-[#252A2D] dark:text-white font-mono-num uppercase focus:outline-none focus:border-[#252A2D] dark:focus:border-[#9CE800]"
              />
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#1A1E22] border border-[#D4D8D2] dark:border-white/15 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[#497B00] dark:text-[#9CE800] shrink-0 mt-0.5" />
                <div className="text-xs text-[#252A2D] dark:text-slate-200 leading-relaxed">
                  <strong>Simulated Platform Notice ({TERMS_VERSION}):</strong>{' '}
                  All leagues, teams, matches, scores, and Casino rounds on VieBet are 100% computer-simulated.
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setLegalReaderMode('terms')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F4F5F0] dark:bg-[#24292E] border border-[#D4D8D2] dark:border-white/10 px-3 py-2 text-xs font-bold text-[#497B00] dark:text-[#9CE800] hover:border-[#9CE800] cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Read Terms &amp; Conditions</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLegalReaderMode('privacy')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F4F5F0] dark:bg-[#24292E] border border-[#D4D8D2] dark:border-white/10 px-3 py-2 text-xs font-bold text-[#497B00] dark:text-[#9CE800] hover:border-[#9CE800] cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Read Privacy Policy</span>
                </button>
              </div>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-[#D4D8D2] text-[#252A2D]"
                />
                <span className="text-xs font-semibold text-[#252A2D] dark:text-white leading-relaxed">
                  I confirm I am 18+ and accept the{' '}
                  <button
                    type="button"
                    onClick={() => setLegalReaderMode('all')}
                    className="underline text-[#497B00] dark:text-[#9CE800] font-bold cursor-pointer"
                  >
                    Terms &amp; Conditions and Privacy Policy
                  </button>
                  , acknowledging that all matches and casino games are simulated.
                </span>
              </label>
            </div>

            {error && (
              <p className="text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2 break-words">
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="px-5 py-3 rounded-lg bg-white dark:bg-[#1F2428] border border-[#D4D8D2] dark:border-white/15 text-xs font-bold text-[#252A2D] dark:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !termsAccepted}
                className="flex-1 py-3 px-4 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-50 text-[#1B2023] text-sm font-extrabold transition-colors cursor-pointer"
              >
                {submitting ? 'Creating Account...' : 'Accept Terms & Create Account'}
              </button>
            </div>

            <div className="pt-3 border-t border-[#E2E5DF] dark:border-white/10 flex items-center justify-between text-xs text-[#6F7679] dark:text-slate-400">
              <span>Need help?</span>
              <span className="font-mono-num font-bold text-[#252A2D] dark:text-[#9CE800]">
                24/7 Live Support
              </span>
            </div>
          </div>
        </form>
      </div>

      {legalReaderMode && (
        <LegalDocsView
          isModal
          initialMode={legalReaderMode}
          onCloseModal={() => setLegalReaderMode(null)}
        />
      )}
    </>
  );
}
