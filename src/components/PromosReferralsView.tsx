import { useState } from 'react';
import { Award, Check, Copy, Gift, Share2, ShieldCheck, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { REFERRAL_REWARD_AMOUNT } from '../lib/firebase';

interface PromosReferralsViewProps {
  onOpenWallet: () => void;
}

export function PromosReferralsView({ onOpenWallet }: PromosReferralsViewProps) {
  const { firebaseUser, account, privateInfo, referrals, signInWithGoogle, claimReferralRewards } = useAuth();
  const [copiedRef, setCopiedRef] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimMsg, setClaimMsg] = useState('');

  const refUrl = account
    ? `${window.location.origin}/?ref=${account.referralCode}`
    : `${window.location.origin}/?ref=VIEBET`;

  const pendingCount = referrals.filter((r) => r.status === 'pending').length;

  const handleCopyRef = async () => {
    await navigator.clipboard.writeText(refUrl);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  };

  const handleClaim = async () => {
    setClaiming(true);
    setClaimMsg('');
    try {
      const amt = await claimReferralRewards();
      setClaimMsg(amt > 0 ? `Claimed +${amt.toLocaleString()} TZS to your Wallet Balance!` : 'No pending referral rewards.');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-5">
      {/* Cover Banner */}
      <section className="relative rounded-lg overflow-hidden border border-[#252A2D] bg-[#252A2D] shadow-sm">
        <img
          src="/src/assets/images/banner_first_deposit_1796360719399.jpg"
          alt="First deposit bonus and referrals"
          referrerPolicy="no-referrer"
          className="w-full h-44 sm:h-52 object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1B2023]/92 via-[#1B2023]/78 to-transparent" />
        <div className="absolute inset-y-0 left-0 p-5 sm:p-6 flex flex-col justify-center max-w-xl space-y-2.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#9CE800]">
            Bonuses &amp; Referrals
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white [text-wrap:balance]">
            100% First Deposit Bonus &amp; {REFERRAL_REWARD_AMOUNT.toLocaleString()} TZS Per Friend
          </h1>
          <div>
            <button
              type="button"
              onClick={firebaseUser ? onOpenWallet : () => void signInWithGoogle()}
              className="px-4 py-2 rounded bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-xs font-extrabold cursor-pointer"
            >
              {firebaseUser ? 'Open Deposit Wallet' : 'Join Now & Claim 100%'}
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Automatic Platform Bonuses (No Codes Needed) */}
        <div className="lg:col-span-7 space-y-3">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#252A2D] dark:text-white">
            Active Automatic Bonuses
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-lg bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 space-y-2.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-[#252A2D] text-[#9CE800] text-[11px] font-extrabold">
                  WELCOME 100%
                </span>
                <Gift className="w-4 h-4 text-[#497B00] dark:text-[#9CE800]" />
              </div>
              <h3 className="text-sm font-extrabold text-[#252A2D] dark:text-white">100% First Deposit Match</h3>
              <p className="text-xs text-[#6F7679] dark:text-slate-400 leading-relaxed">
                Automatically credited on your first Malipo PayWay deposit between 1,000 and 500,000 TZS — no code required.
              </p>
              <button
                type="button"
                onClick={firebaseUser ? onOpenWallet : () => void signInWithGoogle()}
                className="w-full py-2 rounded bg-[#9CE800] hover:bg-[#ADFA0D] text-xs font-extrabold text-[#1B2023] cursor-pointer"
              >
                Deposit &amp; Claim Automatically
              </button>
            </div>

            <div className="p-4 rounded-lg bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 space-y-2.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-[#252A2D] text-[#9CE800] text-[11px] font-extrabold">
                  UP TO +1250%
                </span>
                <TrendingUp className="w-4 h-4 text-[#497B00] dark:text-[#9CE800]" />
              </div>
              <h3 className="text-sm font-extrabold text-[#252A2D] dark:text-white">Multi-Bet Win Bonus</h3>
              <p className="text-xs text-[#6F7679] dark:text-slate-400 leading-relaxed">
                Build an Express ticket with 3+ legs across any sport to boost winning payouts automatically up to 1250%.
              </p>
              <div className="text-[11px] font-mono-num text-[#497B00] dark:text-[#9CE800] font-bold">
                3 legs: +3% · 5 legs: +10% · 10 legs: +35% · 15 legs: +100%
              </div>
            </div>

            <div className="p-4 rounded-lg bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 space-y-2.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-[#252A2D] text-[#9CE800] text-[11px] font-extrabold">
                  1UP &amp; 2UP
                </span>
                <ShieldCheck className="w-4 h-4 text-[#497B00] dark:text-[#9CE800]" />
              </div>
              <h3 className="text-sm font-extrabold text-[#252A2D] dark:text-white">Early Goal Lead Payout</h3>
              <p className="text-xs text-[#6F7679] dark:text-slate-400 leading-relaxed">
                Back 1UP (1-goal lead) or 2UP (2-goal lead) in the sportsbook filter — wins immediately if your team takes the lead at any minute!
              </p>
            </div>

            <div className="p-4 rounded-lg bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 space-y-2.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-[#252A2D] text-[#9CE800] text-[11px] font-extrabold">
                  JACKPOTS
                </span>
                <Award className="w-4 h-4 text-[#497B00] dark:text-[#9CE800]" />
              </div>
              <h3 className="text-sm font-extrabold text-[#252A2D] dark:text-white">Daily &amp; Mega Jackpot Pools</h3>
              <p className="text-xs text-[#6F7679] dark:text-slate-400 leading-relaxed">
                Enter weekly multi-match pools starting at 500 TZS for a shot at millions in prize pools.
              </p>
            </div>
          </div>
        </div>

        {/* Referral Tracking & Rewards */}
        <div className="lg:col-span-5 bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 rounded-lg p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[#E2E5DF] dark:border-white/10">
            <h2 className="text-sm font-extrabold text-[#252A2D] dark:text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#497B00] dark:text-[#9CE800]" />
              <span>Refer &amp; Earn</span>
            </h2>
            <span className="text-xs font-mono-num font-extrabold text-[#497B00] dark:text-[#9CE800]">
              +{REFERRAL_REWARD_AMOUNT.toLocaleString()} TZS / Friend
            </span>
          </div>

          <p className="text-xs text-[#6F7679] dark:text-slate-400 leading-relaxed">
            Share your personal invite link. When a friend joins and accepts terms using your invite, earn {REFERRAL_REWARD_AMOUNT.toLocaleString()} TZS straight into your Wallet Balance.
          </p>

          <div className="p-2.5 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#D4D8D2] dark:border-white/15 flex items-center justify-between gap-2">
            <span className="text-xs font-mono-num font-bold text-[#252A2D] dark:text-white truncate">{refUrl}</span>
            <button
              type="button"
              onClick={() => void handleCopyRef()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#252A2D] text-[#9CE800] text-xs font-extrabold shrink-0 cursor-pointer"
            >
              {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedRef ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {privateInfo && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#E2E5DF] dark:border-white/10">
                <div className="text-[#6F7679] dark:text-slate-400">Referred Friends</div>
                <div className="text-lg font-extrabold text-[#252A2D] dark:text-white font-mono-num">{referrals.length}</div>
              </div>
              <div className="p-3 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#E2E5DF] dark:border-white/10">
                <div className="text-[#6F7679] dark:text-slate-400">Referral Earnings</div>
                <div className="text-lg font-extrabold text-[#497B00] dark:text-[#9CE800] font-mono-num">
                  {privateInfo.referralEarnings.toLocaleString()} TZS
                </div>
              </div>
            </div>
          )}

          {pendingCount > 0 && (
            <button
              type="button"
              disabled={claiming}
              onClick={() => void handleClaim()}
              className="w-full py-2.5 rounded bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Gift className="w-4 h-4" />
              <span>
                {claiming
                  ? 'Claiming...'
                  : `Claim ${(pendingCount * REFERRAL_REWARD_AMOUNT).toLocaleString()} TZS Rewards`}
              </span>
            </button>
          )}

          {claimMsg && (
            <div className="text-xs font-semibold text-[#1B2023] dark:text-[#9CE800] bg-[#E9F9C4] dark:bg-[#9CE800]/15 border border-[#9CE800] rounded px-3 py-2">
              {claimMsg}
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-[#E2E5DF] dark:border-white/10">
            <h3 className="text-xs font-bold text-[#252A2D] dark:text-white">Referral History</h3>
            {referrals.length === 0 ? (
              <p className="text-xs text-[#6F7679] dark:text-slate-400">No referred users yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-44 overflow-y-auto text-xs">
                {referrals.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between py-2 px-3 rounded bg-[#F4F5F0] dark:bg-[#1F2428]"
                  >
                    <span className="font-bold text-[#252A2D] dark:text-white">{r.referredName}</span>
                    <span className={`font-mono-num font-bold ${r.status === 'rewarded' ? 'text-[#497B00] dark:text-[#9CE800]' : 'text-amber-600 dark:text-amber-400'}`}>
                      {r.status === 'rewarded' ? `+${r.rewardAmount.toLocaleString()} TZS` : 'Pending Claim'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
