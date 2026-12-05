import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, onSnapshot } from 'firebase/firestore';
import {
  BadgeCheck,
  Banknote,
  BarChart2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Gift,
  Lock,
  Megaphone,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth, type ReauditResultSummary } from '../context/AuthContext';
import { SPORTS_META } from '../lib/catalog';
import {
  ADMIN_EMAIL,
  DEFAULT_MAX_BET,
  DEFAULT_MAX_WIN,
  MAX_DEPOSIT,
  MAX_WITHDRAWAL,
  MIN_DEPOSIT,
  MIN_WITHDRAWAL,
  OperationType,
  db,
  handleFirestoreError,
} from '../lib/firebase';
import type { SimEvent } from '../lib/sim/types';
import type {
  BetRecord,
  GiftLogRecord,
  PublicMatch,
  UserAccount,
  UserPrivateInfo,
  WithdrawalRecord,
} from '../types/viebet';
import { TeamCrest } from './TeamCrest';

interface AdminTeamMeta {
  id: number;
  name: string;
  shortName: string;
  colors: { primary: string; secondary: string };
  rating: number;
  formation: string | null;
}

interface AdminMatchRow {
  matchId: string;
  leagueId: string;
  leagueName: string;
  country: string;
  sport: string;
  round: number;
  dateStr: string;
  status: 'upcoming' | 'live' | 'finished';
  clockLabel: string;
  kickoffAt: number;
  endsAt: number;
  homeName: string;
  awayName: string;
  home: AdminTeamMeta;
  away: AdminTeamMeta;
  committedHomeScore: number;
  committedAwayScore: number;
  committedWinner: string;
  periods: { label: string; home: number; away: number }[];
  homeRedCards: number;
  awayRedCards: number;
  homeYellowCards: number;
  awayYellowCards: number;
  seedHash: string;
  resultHash: string;
  readOnly: boolean;
}

interface AdminMatchDetail {
  matchId: string;
  leagueId: string;
  leagueName: string;
  country: string;
  sport: string;
  round: number;
  dateStr: string;
  status: 'upcoming' | 'live' | 'finished';
  clockLabel: string;
  kickoffAt: number;
  endsAt: number;
  home: AdminTeamMeta;
  away: AdminTeamMeta;
  committedHomeScore: number;
  committedAwayScore: number;
  committedWinner: string;
  periods: { label: string; home: number; away: number }[];
  stats: Record<string, [number, number]> | null;
  events: SimEvent[];
  redCards: { clock: string; side: string; teamName: string; reason: string }[];
  yellowCards: { clock: string; side: string; teamName: string }[];
  seedHash: string;
  resultHash: string;
  readOnly: boolean;
}

interface AdminUserRow {
  account: UserAccount;
  priv: UserPrivateInfo | null;
}

type AdminTab = 'users' | 'results' | 'pays' | 'gifts';

function formatAdminEvent(ev: SimEvent, homeName: string, awayName: string) {
  const sideName = ev.side === 'home' ? homeName : ev.side === 'away' ? awayName : '';
  switch (ev.t) {
    case 'kickoff':
      return 'Kick-Off';
    case 'halftime':
      return `1st Half Ended (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'fulltime':
      return `Full Time (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'end':
      return `Match Finished (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'goal':
      return `GOAL — ${sideName}${ev.v === 'pen' ? ' (Penalty)' : ev.v === 'og' ? ' (Own Goal)' : ''} [${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0}]`;
    case 'red':
      return `RED CARD — ${sideName} (${ev.v === 'second_yellow' ? '2nd Yellow' : 'Straight Red'})`;
    case 'yellow':
      return `Yellow Card — ${sideName}`;
    case 'penalty':
      return `Penalty Awarded — ${sideName}`;
    case 'pen_miss':
      return `Penalty Missed — ${sideName}`;
    case 'sub':
      return `Substitution — ${sideName}`;
    default:
      return `${ev.t.replace(/_/g, ' ')}${sideName ? ` · ${sideName}` : ''}`;
  }
}

export function AdminView({ upcomingMatches }: { upcomingMatches: PublicMatch[] }) {
  const {
    firebaseUser,
    isAdmin,
    jackpots,
    paymentSettings,
    effectiveLimits,
    sendGiftToUser,
    sendGiftToAllUsers,
    approveWithdrawal,
    rejectWithdrawal,
    updatePaymentSettings,
    reauditSettledBets,
    fetchUserBetsForAdmin,
    adjustUserBalance,
    setUserVerified,
    setUserAdminPower,
    sendAdminAnnouncement,
    createJackpotPool,
    settleJackpotPool,
  } = useAuth();

  const [tab, setTab] = useState<AdminTab>('results');

  // RESULTS state
  const [adminMatches, setAdminMatches] = useState<AdminMatchRow[]>([]);
  const [matchFilter, setMatchFilter] = useState<'all' | 'upcoming' | 'live' | 'finished'>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [matchSearch, setMatchSearch] = useState('');
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [matchDetail, setMatchDetail] = useState<AdminMatchDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // PAYS state
  const [allWithdrawals, setAllWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [wdNote, setWdNote] = useState('Paid via Malipo PayWay');
  const [wdMsg, setWdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // PAYS Settings state
  const [customLimitsOn, setCustomLimitsOn] = useState(paymentSettings.customLimitsEnabled);
  const [minDepInput, setMinDepInput] = useState(String(paymentSettings.minDeposit));
  const [maxDepInput, setMaxDepInput] = useState(String(paymentSettings.maxDeposit));
  const [minWdInput, setMinWdInput] = useState(String(paymentSettings.minWithdrawal));
  const [maxWdInput, setMaxWdInput] = useState(String(paymentSettings.maxWithdrawal));
  const [maxWinInput, setMaxWinInput] = useState(String(paymentSettings.maxWinAmount));
  const [maxBetInput, setMaxBetInput] = useState(String(paymentSettings.maxBetAmount));
  const [blackSysOn, setBlackSysOn] = useState(paymentSettings.blackSystemEnabled);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditResult, setAuditResult] = useState<ReauditResultSummary | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  useEffect(() => {
    setCustomLimitsOn(paymentSettings.customLimitsEnabled);
    setMinDepInput(String(paymentSettings.minDeposit));
    setMaxDepInput(String(paymentSettings.maxDeposit));
    setMinWdInput(String(paymentSettings.minWithdrawal));
    setMaxWdInput(String(paymentSettings.maxWithdrawal));
    setMaxWinInput(String(paymentSettings.maxWinAmount));
    setMaxBetInput(String(paymentSettings.maxBetAmount));
    setBlackSysOn(paymentSettings.blackSystemEnabled);
  }, [paymentSettings]);

  // USERS & INSPECTOR & GIFTS/ANNOUNCEMENTS state
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [inspectedUserUid, setInspectedUserUid] = useState<string | null>(null);
  const [inspectedBets, setInspectedBets] = useState<BetRecord[]>([]);
  const [inspectedBetsFilter, setInspectedBetsFilter] = useState<'all' | 'pending' | 'won' | 'lost' | 'cashed_out'>('all');
  const [loadingUserBets, setLoadingUserBets] = useState(false);
  const [adjMode, setAdjMode] = useState<'credit' | 'deduct'>('credit');
  const [adjAmount, setAdjAmount] = useState('5000');
  const [adjReason, setAdjReason] = useState('');
  const [directMsgTitle, setDirectMsgTitle] = useState('Account Notice');
  const [directMsgBody, setDirectMsgBody] = useState('');
  const [userActionBusy, setUserActionBusy] = useState(false);
  const [userActionMsg, setUserActionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [giftLogs, setGiftLogs] = useState<GiftLogRecord[]>([]);
  const [targetUid, setTargetUid] = useState('');
  const [giftAmount, setGiftAmount] = useState('10000');
  const [giftNote, setGiftNote] = useState('Welcome Gift Bonus');
  const [allGiftAmount, setAllGiftAmount] = useState('5000');
  const [allGiftNote, setAllGiftNote] = useState('Platform Bonus Drop');
  const [annTargetUid, setAnnTargetUid] = useState<string>('all');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [giftMsg, setGiftMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [jpTitle, setJpTitle] = useState('Admin Special 8-Match Jackpot');
  const [jpFee, setJpFee] = useState('1000');
  const [jpSeed, setJpSeed] = useState('10000000');

  const fetchAdminMatches = useCallback(async () => {
    if (!firebaseUser || !isAdmin) return;
    setLoadingMatches(true);
    try {
      const token = await firebaseUser.getIdToken();
      const params = new URLSearchParams({
        limit: '180',
        status: matchFilter,
        date: dateFilter,
      });
      const res = await fetch(`/api/admin/matches?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAdminMatches(data.matches || []);
      }
    } finally {
      setLoadingMatches(false);
    }
  }, [firebaseUser, isAdmin, matchFilter, dateFilter]);

  useEffect(() => {
    if (!firebaseUser || !isAdmin || !selectedMatchId) {
      setMatchDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    const loadDetail = async () => {
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch(`/api/admin/matches/${encodeURIComponent(selectedMatchId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { match: AdminMatchDetail };
        if (active) setMatchDetail(data.match);
      } finally {
        if (active) setLoadingDetail(false);
      }
    };
    void loadDetail();
    return () => {
      active = false;
    };
  }, [firebaseUser, isAdmin, selectedMatchId]);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const snap = await getDocs(collection(db, 'users'));
      const rows: AdminUserRow[] = [];
      for (const u of snap.docs) {
        const acc = u.data() as UserAccount;
        const pSnap = await getDoc(doc(db, 'users', u.id, 'private', 'info'));
        rows.push({
          account: acc,
          priv: pSnap.exists() ? (pSnap.data() as UserPrivateInfo) : null,
        });
      }
      setUsersList(rows);
      if (rows.length > 0 && !targetUid) {
        setTargetUid(rows[0].account.uid);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  }, [isAdmin, targetUid]);

  useEffect(() => {
    if (!isAdmin) return;
    void fetchAdminMatches();
  }, [isAdmin, fetchAdminMatches]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadUsers();
    const unsubGifts = onSnapshot(
      collection(db, 'gift_logs'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as GiftLogRecord);
        list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
        setGiftLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'gift_logs'),
    );
    const unsubWithdrawals = onSnapshot(
      collection(db, 'withdrawals'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as WithdrawalRecord);
        list.sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return String(b.id).localeCompare(String(a.id));
        });
        setAllWithdrawals(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals'),
    );
    return () => {
      unsubGifts();
      unsubWithdrawals();
    };
  }, [isAdmin, loadUsers]);

  const uniqueDates = useMemo(
    () => Array.from(new Set(adminMatches.map((m) => m.dateStr).filter(Boolean))).sort(),
    [adminMatches],
  );

  const filteredMatches = useMemo(() => {
    const q = matchSearch.trim().toLowerCase();
    if (!q) return adminMatches;
    return adminMatches.filter(
      (m) =>
        m.homeName.toLowerCase().includes(q) ||
        m.awayName.toLowerCase().includes(q) ||
        m.leagueName.toLowerCase().includes(q),
    );
  }, [adminMatches, matchSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.account.displayName.toLowerCase().includes(q) ||
        (u.priv?.phone || '').toLowerCase().includes(q) ||
        (u.priv?.email || '').toLowerCase().includes(q),
    );
  }, [usersList, userSearch]);

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <Lock className="w-8 h-8 text-[#252A2D] dark:text-[#9CE800] mx-auto" />
        <h1 className="text-xl font-extrabold text-[#252A2D] dark:text-white">
          Restricted Admin Console
        </h1>
        <p className="text-sm text-[#6F7679] dark:text-slate-400">
          Only verified Admin accounts can access match results, payout approvals, and gift tools.
        </p>
      </div>
    );
  }

  const handleSendSingleGift = async (e: React.FormEvent) => {
    e.preventDefault();
    setGiftMsg(null);
    const chosen = usersList.find((u) => u.account.uid === targetUid);
    if (!chosen) {
      setGiftMsg({ ok: false, text: 'Select a target user.' });
      return;
    }
    setBusy(true);
    try {
      await sendGiftToUser(
        chosen.account.uid,
        `${chosen.account.displayName} (${chosen.priv?.phone || chosen.priv?.email || chosen.account.uid})`,
        Number(giftAmount),
        giftNote,
      );
      setGiftMsg({
        ok: true,
        text: `Sent TSH ${Number(giftAmount).toLocaleString()} Gift to ${chosen.account.displayName}.`,
      });
      await loadUsers();
    } catch (err) {
      setGiftMsg({ ok: false, text: err instanceof Error ? err.message : 'Gift failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSendAllGift = async (e: React.FormEvent) => {
    e.preventDefault();
    setGiftMsg(null);
    setBusy(true);
    try {
      const count = await sendGiftToAllUsers(Number(allGiftAmount), allGiftNote);
      setGiftMsg({
        ok: true,
        text: `Sent TSH ${Number(allGiftAmount).toLocaleString()} Gift to all ${count} registered users!`,
      });
      await loadUsers();
    } catch (err) {
      setGiftMsg({ ok: false, text: err instanceof Error ? err.message : 'Broadcast gift failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveWd = async (w: WithdrawalRecord) => {
    setWdMsg(null);
    setBusy(true);
    try {
      await approveWithdrawal(w, wdNote);
      setWdMsg({
        ok: true,
        text: `Approved & marked paid: TSH ${w.amount.toLocaleString()} to ${w.phone}.`,
      });
    } catch (err) {
      setWdMsg({ ok: false, text: err instanceof Error ? err.message : 'Approval failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRejectWd = async (w: WithdrawalRecord) => {
    setWdMsg(null);
    setBusy(true);
    try {
      await rejectWithdrawal(w, 'Rejected & refunded to Wallet Balance');
      setWdMsg({
        ok: true,
        text: `Rejected & refunded TSH ${w.amount.toLocaleString()} to ${w.displayName}.`,
      });
      await loadUsers();
    } catch (err) {
      setWdMsg({ ok: false, text: err instanceof Error ? err.message : 'Rejection failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg(null);
    setSettingsBusy(true);
    try {
      await updatePaymentSettings({
        customLimitsEnabled: customLimitsOn,
        minDeposit: Math.round(Number(minDepInput) || MIN_DEPOSIT),
        maxDeposit: Math.round(Number(maxDepInput) || MAX_DEPOSIT),
        minWithdrawal: Math.round(Number(minWdInput) || MIN_WITHDRAWAL),
        maxWithdrawal: Math.round(Number(maxWdInput) || MAX_WITHDRAWAL),
        maxWinAmount: Math.round(Number(maxWinInput) || DEFAULT_MAX_WIN),
        maxBetAmount: Math.round(Number(maxBetInput) || DEFAULT_MAX_BET),
        blackSystemEnabled: blackSysOn,
        blackSystemPct: 30,
      });
      setSettingsMsg({
        ok: true,
        text: 'Payment limits, largest win cap, max bet, and 30% clearance settings saved & synced live.',
      });
    } catch (err) {
      setSettingsMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to update settings.',
      });
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleResetDefaultLimits = () => {
    setMinDepInput(String(MIN_DEPOSIT));
    setMaxDepInput(String(MAX_DEPOSIT));
    setMinWdInput(String(MIN_WITHDRAWAL));
    setMaxWdInput(String(MAX_WITHDRAWAL));
    setMaxWinInput(String(DEFAULT_MAX_WIN));
    setMaxBetInput(String(DEFAULT_MAX_BET));
  };

  const handleGlobalReaudit = async () => {
    setAuditError(null);
    setAuditBusy(true);
    try {
      const summary = await reauditSettledBets('all');
      setAuditResult(summary);
      if (summary.corrected > 0) {
        await loadUsers();
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Bet re-audit failed.');
    } finally {
      setAuditBusy(false);
    }
  };

  const handleCreateJackpot = async (e: React.FormEvent) => {
    e.preventDefault();
    const poolMatches = upcomingMatches
      .filter((m) => m.status !== 'finished')
      .slice(0, 8)
      .map((m) => ({ matchId: m.matchId, label: `${m.home.name} vs ${m.away.name}` }));
    if (poolMatches.length < 4) return;
    await createJackpotPool(jpTitle, Number(jpFee), Number(jpSeed), poolMatches);
  };

  const handleSettleOpenJackpot = async (jp: (typeof jackpots)[number]) => {
    const results: Record<string, '1' | 'X' | '2'> = {};
    try {
      const res = await fetch('/api/jackpots/resolve-matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchIds: jp.matchIds, matchLabels: jp.matchLabels }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Record<string, '1' | 'X' | '2'>;
        };
        if (data.results) {
          for (const mId of jp.matchIds) {
            const r = data.results[mId];
            if (r === '1' || r === 'X' || r === '2') {
              results[mId] = r;
            }
          }
        }
      }
    } catch {
      // fallback to adminMatches below
    }

    jp.matchIds.forEach((mId) => {
      if (results[mId]) return;
      const m = adminMatches.find((x) => x.matchId === mId);
      if (m) {
        results[mId] =
          m.committedWinner === 'home' ? '1' : m.committedWinner === 'away' ? '2' : 'X';
      } else {
        results[mId] = 'X';
      }
    });
    await settleJackpotPool(jp, results);
  };

  const handleOpenInspectUser = async (uid: string) => {
    setInspectedUserUid(uid);
    setInspectedBetsFilter('all');
    setUserActionMsg(null);
    setAdjReason('');
    setDirectMsgBody('');
    setLoadingUserBets(true);
    try {
      const rows = await fetchUserBetsForAdmin(uid);
      setInspectedBets(rows);
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to load user bets.' });
      setInspectedBets([]);
    } finally {
      setLoadingUserBets(false);
    }
  };

  const handleAdjustBalance = async (e: React.FormEvent, row: AdminUserRow) => {
    e.preventDefault();
    setUserActionMsg(null);
    const raw = Math.round(Number(adjAmount) || 0);
    if (raw <= 0) {
      setUserActionMsg({ ok: false, text: 'Enter a valid adjustment amount above 0.' });
      return;
    }
    const delta = adjMode === 'credit' ? raw : -raw;
    setUserActionBusy(true);
    try {
      const newBal = await adjustUserBalance({
        targetUid: row.account.uid,
        targetName: row.account.displayName,
        delta,
        reason: adjReason,
      });
      setUserActionMsg({
        ok: true,
        text: `${delta > 0 ? 'Credited' : 'Deducted'} TSh ${raw.toLocaleString()}. New balance: TSh ${newBal.toLocaleString()}.`,
      });
      setAdjReason('');
      await loadUsers();
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Balance adjustment failed.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleToggleVerified = async (row: AdminUserRow) => {
    setUserActionMsg(null);
    setUserActionBusy(true);
    const next = !(row.account.verified === true);
    try {
      await setUserVerified({ targetUid: row.account.uid, verified: next });
      setUserActionMsg({
        ok: true,
        text: `${row.account.displayName} is now ${next ? 'Verified' : 'Unverified'}.`,
      });
      await loadUsers();
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to update verification.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleToggleAdminPower = async (row: AdminUserRow) => {
    setUserActionMsg(null);
    setUserActionBusy(true);
    const nextGrant = row.account.role !== 'admin';
    try {
      await setUserAdminPower({
        targetUid: row.account.uid,
        targetEmail: row.priv?.email,
        targetName: row.account.displayName,
        targetPhone: row.priv?.phone,
        grant: nextGrant,
      });
      setUserActionMsg({
        ok: true,
        text: nextGrant
          ? `Granted Admin Console power to ${row.account.displayName}.`
          : `Revoked Admin Console power from ${row.account.displayName}.`,
      });
      await loadUsers();
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to update admin role.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent, row: AdminUserRow) => {
    e.preventDefault();
    setUserActionMsg(null);
    setUserActionBusy(true);
    try {
      await sendAdminAnnouncement({
        targetUid: row.account.uid,
        title: directMsgTitle,
        message: directMsgBody,
      });
      setUserActionMsg({ ok: true, text: `Message sent to ${row.account.displayName}'s My Account Inbox.` });
      setDirectMsgBody('');
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to send message.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setGiftMsg(null);
    setBusy(true);
    try {
      const count = await sendAdminAnnouncement({
        targetUid: annTargetUid,
        title: annTitle,
        message: annBody,
      });
      setGiftMsg({
        ok: true,
        text: `Announcement delivered to ${count} user${count === 1 ? '' : 's'}' My Account Messages.`,
      });
      setAnnTitle('');
      setAnnBody('');
    } catch (err) {
      setGiftMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to send announcement.' });
    } finally {
      setBusy(false);
    }
  };

  const inspectedUserRow = inspectedUserUid
    ? usersList.find((u) => u.account.uid === inspectedUserUid) ?? null
    : null;
  const filteredInspectedBets = inspectedBets.filter(
    (b) => inspectedBetsFilter === 'all' || b.status === inspectedBetsFilter,
  );

  const pendingWithdrawalsCount = allWithdrawals.filter((w) => w.status === 'pending').length;

  return (
    <div className="mx-auto max-w-4xl px-3 py-3 sm:px-5 space-y-3.5 pb-20 lg:pb-6">
      {/* Compact BetPawa-Style Admin Header */}
      <div className="rounded-xl border border-zinc-200 bg-[#1B2023] p-4 text-white flex flex-wrap items-center justify-between gap-3 dark:border-white/10">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-black text-[#9CE800]">
            <ShieldCheck className="h-4 w-4" />
            <span>vieBet ADMIN CONSOLE</span>
          </div>
          <div className="text-xs text-zinc-400">
            Read-Only Results &amp; Stats · Malipo PayWay Pays · Gifts
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-[#2B3135] px-3 py-1.5 font-mono text-[11px] font-bold text-[#9CE800]">
            System Online
          </span>
        </div>
      </div>

      {/* Desktop Top Nav Mirroring Admin Bottom Nav */}
      <div className="hidden lg:grid grid-cols-4 gap-2 rounded-xl border border-zinc-200 bg-white p-1.5 dark:border-white/10 dark:bg-[#171A1D]">
        {(
          [
            { id: 'users' as const, label: `USERS (${usersList.length})`, Icon: Users },
            { id: 'results' as const, label: 'RESULTS', Icon: Trophy },
            { id: 'pays' as const, label: `PAYS (${pendingWithdrawalsCount})`, Icon: Banknote },
            { id: 'gifts' as const, label: 'GIFTS', Icon: Gift },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                if (id !== 'results') setSelectedMatchId(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-black transition cursor-pointer ${
                active
                  ? 'bg-[#9CE800] text-[#1B2023]'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* =====================================================================
       * TAB 1: USERS (Directory + Full Account Inspector, Bets, Balance Adjust, Verified, Admin Power)
       * ===================================================================== */}
      {tab === 'users' && inspectedUserRow && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setInspectedUserUid(null);
                setUserActionMsg(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-black text-zinc-800 hover:text-[#497B00] dark:text-white dark:hover:text-[#9CE800] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to All Users</span>
            </button>

            <button
              type="button"
              onClick={() => void handleOpenInspectUser(inspectedUserRow.account.uid)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-3 py-1.5 text-[11px] font-black text-[#1B2023] cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${loadingUserBets ? 'animate-spin' : ''}`} />
              <span>Refresh Account</span>
            </button>
          </div>

          {userActionMsg && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                userActionMsg.ok
                  ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                  : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              {userActionMsg.text}
            </div>
          )}

          {/* Profile & Power Header */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-black text-zinc-900 dark:text-white">
                    {inspectedUserRow.account.displayName}
                  </h2>
                  {inspectedUserRow.account.verified && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#9CE800]/20 px-2 py-0.5 text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  )}
                  {inspectedUserRow.account.role === 'admin' && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Admin
                    </span>
                  )}
                </div>
                <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {inspectedUserRow.priv?.phone || 'No phone'} · {inspectedUserRow.priv?.email || inspectedUserRow.account.uid}
                </div>
                <div className="font-mono text-[11px] text-zinc-400">
                  UID: {inspectedUserRow.account.uid} · Ref: {inspectedUserRow.account.referralCode}
                </div>
              </div>

              <div className="text-right font-mono">
                <div className="text-[11px] font-bold uppercase text-zinc-400">Total Balance</div>
                <div className="text-xl font-black text-[#497B00] dark:text-[#9CE800]">
                  TSH{' '}
                  {(
                    (inspectedUserRow.priv?.cashBalance ?? 0) +
                    (inspectedUserRow.priv?.bonusBalance ?? 0) +
                    (inspectedUserRow.priv?.giftBalance ?? 0)
                  ).toLocaleString()}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Deposited: {(inspectedUserRow.priv?.totalDeposited ?? 0).toLocaleString()} · Won:{' '}
                  {(inspectedUserRow.priv?.totalWon ?? 0).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Role & Verification Controls */}
            <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3 dark:border-white/10">
              <button
                type="button"
                disabled={userActionBusy}
                onClick={() => void handleToggleVerified(inspectedUserRow)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                  inspectedUserRow.account.verified
                    ? 'border border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200 dark:border-white/15 dark:bg-[#2B3135] dark:text-white'
                    : 'bg-[#9CE800] text-[#1B2023] hover:brightness-105'
                }`}
              >
                <BadgeCheck className="h-3.5 w-3.5" />
                <span>{inspectedUserRow.account.verified ? 'Remove Verified' : 'Verify Account'}</span>
              </button>

              {inspectedUserRow.account.uid !== firebaseUser?.uid &&
                inspectedUserRow.priv?.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase() && (
                  <button
                    type="button"
                    disabled={userActionBusy}
                    onClick={() => void handleToggleAdminPower(inspectedUserRow)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                      inspectedUserRow.account.role === 'admin'
                        ? 'bg-[#E53935] text-white hover:brightness-105'
                        : 'bg-[#252A2D] text-[#9CE800] hover:brightness-110 dark:bg-amber-500/20 dark:text-amber-300'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>
                      {inspectedUserRow.account.role === 'admin' ? 'Revoke Admin Power' : 'Grant Admin Power'}
                    </span>
                  </button>
                )}
            </div>
          </div>

          {/* Adjust Balance (+/- with Mandatory Reason) + Direct Message */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <form
              onSubmit={(e) => void handleAdjustBalance(e, inspectedUserRow)}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <Wallet className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Adjust Wallet Balance</span>
                </h3>
                <div className="inline-flex rounded-lg bg-[#F4F5F0] p-0.5 dark:bg-[#14171A]">
                  <button
                    type="button"
                    onClick={() => setAdjMode('credit')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-black cursor-pointer ${
                      adjMode === 'credit'
                        ? 'bg-[#9CE800] text-[#1B2023]'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <PlusCircle className="h-3 w-3" />
                    Credit (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjMode('deduct')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-black cursor-pointer ${
                      adjMode === 'deduct'
                        ? 'bg-[#E53935] text-white'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <MinusCircle className="h-3 w-3" />
                    Deduct (-)
                  </button>
                </div>
              </div>

              <input
                type="number"
                min={1}
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                placeholder="Amount (TSH)"
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-sm font-black dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <input
                type="text"
                maxLength={240}
                required
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Mandatory reason (sent to user's Messages & Statements)..."
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={userActionBusy}
                className={`w-full rounded-xl py-2.5 text-xs font-black cursor-pointer disabled:opacity-50 ${
                  adjMode === 'credit'
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'bg-[#E53935] text-white'
                }`}
              >
                {userActionBusy
                  ? 'Updating...'
                  : adjMode === 'credit'
                    ? `Credit +TSh ${(Number(adjAmount) || 0).toLocaleString()}`
                    : `Deduct -TSh ${(Number(adjAmount) || 0).toLocaleString()}`}
              </button>
            </form>

            <form
              onSubmit={(e) => void handleSendDirectMessage(e, inspectedUserRow)}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white flex items-center gap-1.5">
                <Megaphone className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Send Message to {inspectedUserRow.account.displayName}</span>
              </h3>
              <input
                type="text"
                maxLength={100}
                required
                value={directMsgTitle}
                onChange={(e) => setDirectMsgTitle(e.target.value)}
                placeholder="Subject / Title"
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <textarea
                rows={2}
                maxLength={400}
                required
                value={directMsgBody}
                onChange={(e) => setDirectMsgBody(e.target.value)}
                placeholder="Write a message directly to this user's My Account Messages inbox..."
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={userActionBusy}
                className="w-full rounded-xl bg-[#252A2D] py-2.5 text-xs font-black text-[#9CE800] dark:bg-[#9CE800] dark:text-[#1B2023] cursor-pointer disabled:opacity-50"
              >
                Send Direct Message
              </button>
            </form>
          </div>

          {/* Inspected User's Sportsbook Bets History */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white flex items-center gap-1.5">
                <ClipboardList className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>User Bets History ({inspectedBets.length})</span>
              </h3>
              <div className="flex flex-wrap gap-1">
                {(['all', 'pending', 'won', 'lost', 'cashed_out'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setInspectedBetsFilter(f)}
                    className={`rounded-md px-2.5 py-1 text-[10px] font-black uppercase cursor-pointer ${
                      inspectedBetsFilter === f
                        ? 'bg-[#9CE800] text-[#1B2023]'
                        : 'bg-[#F4F5F0] text-zinc-600 dark:bg-[#14171A] dark:text-zinc-400'
                    }`}
                  >
                    {f.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            {loadingUserBets ? (
              <p className="py-6 text-center text-xs text-zinc-500">Loading bets...</p>
            ) : filteredInspectedBets.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No bets found in this filter.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {filteredInspectedBets.map((bet) => (
                  <div
                    key={bet.id}
                    className="rounded-xl border border-zinc-200 bg-[#F4F5F0] p-3 space-y-2 dark:border-white/10 dark:bg-[#14171A]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-black text-zinc-900 dark:text-white">
                          {bet.id}
                        </span>
                        <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-black uppercase text-zinc-700 dark:bg-[#2B3135] dark:text-zinc-300">
                          {bet.betType}
                        </span>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                          bet.status === 'won'
                            ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
                            : bet.status === 'lost'
                              ? 'bg-rose-500/15 text-rose-500'
                              : bet.status === 'cashed_out'
                                ? 'bg-sky-500/15 text-sky-400'
                                : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {bet.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                      <div>
                        <span className="text-zinc-500">Stake:</span>{' '}
                        <span className="font-black text-zinc-900 dark:text-white">
                          TSH {bet.stake.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Odds:</span>{' '}
                        <span className="font-black text-zinc-900 dark:text-white">
                          {bet.totalOdds.toFixed(2)}x
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-zinc-500">
                          {bet.status === 'pending' ? 'Max Win:' : 'Payout:'}
                        </span>{' '}
                        <span className="font-black text-[#497B00] dark:text-[#9CE800]">
                          TSH{' '}
                          {(bet.status === 'pending'
                            ? bet.potentialPayout
                            : bet.payout
                          ).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1 border-t border-zinc-200 pt-2 dark:border-white/10">
                      {bet.selections.map((sel, i) => (
                        <div
                          key={`${bet.id}_${i}`}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-zinc-800 dark:text-zinc-200 truncate block">
                              {sel.matchLabel}
                            </span>
                            <span className="text-zinc-500 dark:text-zinc-400">
                              {sel.marketLabel}: <strong className="text-zinc-900 dark:text-white">{sel.selectionLabel}</strong> @ {sel.odds.toFixed(2)}
                              {sel.liveScore ? ` (${sel.liveScore})` : ''}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-[10px] font-black uppercase shrink-0 ${
                              sel.result === 'won'
                                ? 'text-[#497B00] dark:text-[#9CE800]'
                                : sel.result === 'lost'
                                  ? 'text-rose-500'
                                  : 'text-zinc-400'
                            }`}
                          >
                            {sel.result || 'pending'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'users' && !inspectedUserRow && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#1E2326]">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user by name, phone, email..."
                className="w-full rounded-lg border border-zinc-200 bg-[#F4F5F0] pl-9 pr-3 py-2 text-xs text-zinc-900 focus:border-[#9CE800] focus:outline-none dark:border-white/10 dark:bg-[#14171A] dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadUsers()}
              className="rounded-lg bg-[#9CE800] px-3 py-2 text-xs font-black text-[#1B2023] cursor-pointer"
            >
              Refresh
            </button>
          </div>

          <div className="space-y-2">
            {filteredUsers.map((u) => {
              const bal =
                (u.priv?.cashBalance ?? 0) +
                (u.priv?.bonusBalance ?? 0) +
                (u.priv?.giftBalance ?? 0);
              return (
                <div
                  key={u.account.uid}
                  className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#1E2326] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-black text-zinc-900 dark:text-white truncate">
                        {u.account.displayName}
                      </span>
                      {u.account.verified && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-[#9CE800]/20 px-1.5 py-0.5 text-[10px] font-black text-[#497B00] dark:text-[#9CE800]">
                          <BadgeCheck className="h-3 w-3" />
                          Verified
                        </span>
                      )}
                      {u.account.role === 'admin' && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black text-amber-600 dark:text-amber-400">
                          ADMIN
                        </span>
                      )}
                      <span className="rounded bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-700 dark:bg-[#2B3135] dark:text-zinc-300">
                        {u.account.referralCode}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {u.priv?.phone || 'No phone'} · {u.priv?.email || u.account.uid}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-400">
                      Deposited: TSH {(u.priv?.totalDeposited ?? 0).toLocaleString()} · Won: TSH{' '}
                      {(u.priv?.totalWon ?? 0).toLocaleString()}
                    </div>
                  </div>

                  <div className="shrink-0 text-right space-y-1.5">
                    <div className="font-mono text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                      TSH {bal.toLocaleString()}
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenInspectUser(u.account.uid)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-2.5 py-1 text-[11px] font-black text-[#1B2023] hover:brightness-105 cursor-pointer"
                      >
                        <ClipboardList className="h-3 w-3" />
                        <span>Inspect / Bets</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetUid(u.account.uid);
                          setTab('gifts');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1 text-[11px] font-black hover:border-[#9CE800] dark:border-white/15 cursor-pointer"
                      >
                        <Gift className="h-3 w-3 text-[#497B00] dark:text-[#9CE800]" />
                        <span>Gift</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 2: RESULTS (BetPawa-Style Match List -> Detailed Stats/Red Cards/Halves)
       * ===================================================================== */}
      {tab === 'results' && selectedMatchId && (
        <div className="space-y-3">
          {/* Top Back + Read-Only Pill */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedMatchId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-black text-zinc-800 hover:text-[#497B00] dark:text-white dark:hover:text-[#9CE800] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to Results</span>
            </button>

            <span className="inline-flex items-center gap-1 rounded-full bg-[#9CE800]/15 px-3 py-1 text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
              <Lock className="h-3 w-3" />
              Read-Only Locked
            </span>
          </div>

          {loadingDetail || !matchDetail ? (
            <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#1E2326] dark:text-zinc-400">
              Loading full team statistics, cards &amp; half-time breakdown...
            </div>
          ) : (
            <div className="space-y-3">
              {/* Scoreboard Header + 1st Half / 2nd Half / Full Time */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-4">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>
                    {SPORTS_META.find((s) => s.key === matchDetail.sport)?.label ||
                      matchDetail.sport}{' '}
                    / {matchDetail.country} / {matchDetail.leagueName}
                  </span>
                  <span className="font-mono font-bold">
                    {matchDetail.dateStr}{' '}
                    {new Date(matchDetail.kickoffAt).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <div className="grid grid-cols-3 items-center gap-3 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <TeamCrest
                      shortName={matchDetail.home.shortName}
                      colors={matchDetail.home.colors}
                      size={32}
                    />
                    <div className="text-sm font-black text-zinc-900 dark:text-white">
                      {matchDetail.home.name}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
                      Full Time ({matchDetail.status})
                    </div>
                    <div className="font-mono text-3xl font-black text-zinc-900 dark:text-white">
                      {matchDetail.committedHomeScore} : {matchDetail.committedAwayScore}
                    </div>
                    <div className="text-[11px] font-bold capitalize text-zinc-500 dark:text-zinc-400">
                      Winner: {matchDetail.committedWinner}
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-1.5">
                    <TeamCrest
                      shortName={matchDetail.away.shortName}
                      colors={matchDetail.away.colors}
                      size={32}
                    />
                    <div className="text-sm font-black text-zinc-900 dark:text-white">
                      {matchDetail.away.name}
                    </div>
                  </div>
                </div>

                {/* 1st Half, 2nd Half & Full Time Period Scores */}
                <div className="space-y-1.5 border-t border-zinc-200 pt-3 dark:border-white/10">
                  <div className="text-[11px] font-black uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                    1st Half &amp; Full Time Breakdown
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {matchDetail.periods.map((p, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-zinc-200 bg-[#F4F5F0] px-3 py-2 text-center dark:border-white/10 dark:bg-[#14171A]"
                      >
                        <div className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400">
                          {p.label}
                        </div>
                        <div className="font-mono text-base font-black text-zinc-900 dark:text-white">
                          {p.home} : {p.away}
                        </div>
                      </div>
                    ))}
                    <div className="rounded-lg border border-[#9CE800]/50 bg-[#9CE800]/10 px-3 py-2 text-center">
                      <div className="text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
                        Full Time Score
                      </div>
                      <div className="font-mono text-base font-black text-[#497B00] dark:text-[#9CE800]">
                        {matchDetail.committedHomeScore} : {matchDetail.committedAwayScore}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* All Red Cards & Yellow Cards */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white">
                    All Red Cards &amp; Discipline
                  </h3>
                  <div className="flex items-center gap-2 font-mono text-xs font-black">
                    <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-500">
                      🟥 {matchDetail.redCards.length} Red
                    </span>
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-500">
                      🟨 {matchDetail.yellowCards.length} Yellow
                    </span>
                  </div>
                </div>

                {matchDetail.redCards.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No red cards issued in this match.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {matchDetail.redCards.map((rc, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-[#E53935]" />
                          <span className="font-black text-zinc-900 dark:text-white">
                            {rc.teamName}
                          </span>
                          <span className="text-[11px] text-rose-500 font-semibold">
                            ({rc.reason})
                          </span>
                        </div>
                        <span className="font-mono font-black text-rose-500">{rc.clock}</span>
                      </div>
                    ))}
                  </div>
                )}

                {matchDetail.yellowCards.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {matchDetail.yellowCards.map((yc, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200"
                      >
                        <span className="inline-block h-3 w-2 rounded-[1px] bg-amber-400" />
                        <span>{yc.clock}</span>
                        <span>{yc.teamName}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Team Statistics */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white">
                  Team Statistics
                </h3>
                {matchDetail.stats ? (
                  <div className="space-y-2.5">
                    {Object.entries(matchDetail.stats).map(([key, [hv, av]]) => {
                      const total = Math.max(1, hv + av);
                      const pct = Math.round((hv / total) * 100);
                      return (
                        <div key={key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="font-black text-[#497B00] dark:text-[#9CE800]">
                              {hv}
                            </span>
                            <span className="capitalize font-sans text-zinc-500 dark:text-zinc-400">
                              {key.replace(/_/g, ' ')}
                            </span>
                            <span className="font-black text-[#FF7A00]">{av}</span>
                          </div>
                          <div className="flex h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                            <div className="h-full bg-[#9CE800]" style={{ width: `${pct}%` }} />
                            <div className="h-full flex-1 bg-[#FF7A00]" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No extended team statistics recorded for this sport.
                  </p>
                )}
              </div>

              {/* Minute-by-Minute Events Timeline */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white">
                  Full Match Events ({matchDetail.events.length})
                </h3>
                <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/5">
                  {matchDetail.events.map((ev, i) => (
                    <div key={i} className="flex items-start gap-2.5 py-2 text-xs">
                      <span className="w-11 shrink-0 font-mono font-black text-[#497B00] dark:text-[#9CE800]">
                        {ev.c}
                      </span>
                      <span className="text-zinc-800 dark:text-zinc-200">
                        {formatAdminEvent(ev, matchDetail.home.name, matchDetail.away.name)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-zinc-200 pt-2 font-mono text-[10px] text-zinc-400 dark:border-white/10 break-all">
                  Seed Hash: {matchDetail.seedHash}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'results' && !selectedMatchId && (
        <div className="space-y-3">
          {/* Global Settled Bet Bypass & Re-Audit Panel */}
          <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#1E2326] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-black text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Bypass &amp; Re-Audit All Settled Bets</span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Re-check all finished tickets across every customer against official displayed scores and credit any missing payouts.
                </p>
              </div>
              <button
                type="button"
                disabled={auditBusy}
                onClick={() => void handleGlobalReaudit()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9CE800] px-3.5 py-2 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${auditBusy ? 'animate-spin' : ''}`} />
                <span>{auditBusy ? 'Auditing All Bets...' : 'Audit & Credit All Bets'}</span>
              </button>
            </div>

            {auditError && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                {auditError}
              </div>
            )}

            {auditResult && (
              <div className="rounded-lg border border-[#9CE800]/40 bg-[#9CE800]/10 px-3 py-2.5 text-xs space-y-1.5">
                <div className="font-black text-[#497B00] dark:text-[#9CE800]">
                  Scanned {auditResult.scanned} settled bet{auditResult.scanned === 1 ? '' : 's'} · Fixed{' '}
                  {auditResult.corrected} · Credited TSh {auditResult.totalCredited.toLocaleString()}
                </div>
                {auditResult.items.length > 0 && (
                  <div className="max-h-36 overflow-y-auto space-y-1 font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                    {auditResult.items.map((item) => (
                      <div key={item.betId} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {item.betId}: {item.oldStatus.toUpperCase()} -&gt; {item.newStatus.toUpperCase()}
                        </span>
                        <span className="font-bold text-[#497B00] dark:text-[#9CE800] shrink-0">
                          {item.credited > 0 ? `+TSh ${item.credited.toLocaleString()}` : 'Legs synced'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Filters Row */}
          <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#1E2326] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(['all', 'upcoming', 'live', 'finished'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setMatchFilter(f)}
                    className={`rounded-full border px-3 py-1 text-xs font-black uppercase cursor-pointer ${
                      matchFilter === f
                        ? 'border-[#9CE800] bg-[#9CE800] text-[#1B2023]'
                        : 'border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-white/15 dark:bg-[#14171A] dark:text-zinc-300'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="rounded-full border border-zinc-300 bg-zinc-50 px-3 py-1 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                >
                  <option value="all">All Dates</option>
                  {uniqueDates.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void fetchAdminMatches()}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#9CE800] text-[#1B2023] cursor-pointer"
                  title="Refresh"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingMatches ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={matchSearch}
                onChange={(e) => setMatchSearch(e.target.value)}
                placeholder="Search team or league in Results..."
                className="w-full rounded-lg border border-zinc-200 bg-[#F4F5F0] pl-8 pr-3 py-1.5 text-xs dark:border-white/10 dark:bg-[#14171A] dark:text-white"
              />
            </div>
          </div>

          {/* BetPawa-Style Match List Cards (Click any match for Team Stats, Red Cards & Halves) */}
          <div className="space-y-2.5">
            {filteredMatches.map((m) => {
              const kickoffTime = new Date(m.kickoffAt).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              });
              const sportLabel = SPORTS_META.find((s) => s.key === m.sport)?.label || m.sport;
              const firstHalf = m.periods?.[0];
              const totalReds = (m.homeRedCards || 0) + (m.awayRedCards || 0);

              return (
                <div
                  key={m.matchId}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedMatchId(m.matchId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMatchId(m.matchId);
                    }
                  }}
                  className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs transition hover:border-[#9CE800] dark:border-white/10 dark:bg-[#1E2326] dark:hover:border-[#9CE800]/60 cursor-pointer space-y-2.5"
                >
                  {/* Row 1: Time · Date | Stats Icon */}
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-zinc-500 dark:text-zinc-400">
                      {m.status === 'live'
                        ? `LIVE ${m.clockLabel}`
                        : m.status === 'finished'
                          ? `FT · ${m.dateStr}`
                          : `${kickoffTime} · ${m.dateStr} (${m.status.toUpperCase()})`}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-black text-zinc-600 dark:border-white/15 dark:bg-[#2B3135] dark:text-zinc-300">
                      <BarChart2 className="h-3 w-3" />
                      <span>STATS</span>
                    </span>
                  </div>

                  {/* Row 2: Stacked Teams + Scores (Exactly like Sportsbook Match Cards) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <TeamCrest
                          shortName={m.home.shortName}
                          colors={m.home.colors}
                          size={16}
                        />
                        <span className="truncate text-sm font-black text-zinc-900 dark:text-white">
                          {m.homeName}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                        {m.committedHomeScore}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <TeamCrest
                          shortName={m.away.shortName}
                          colors={m.away.colors}
                          size={16}
                        />
                        <span className="truncate text-sm font-black text-zinc-900 dark:text-white">
                          {m.awayName}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                        {m.committedAwayScore}
                      </span>
                    </div>
                  </div>

                  {/* Row 3: Sport / Country / League */}
                  <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {sportLabel} / {m.country} / {m.leagueName} · Round {m.round}
                  </div>

                  {/* Row 4: Quick Read-Only Pills (1H, FT, Red Cards) + > Chevron */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono font-bold">
                      {firstHalf && (
                        <span className="rounded bg-zinc-100 px-2 py-0.5 text-zinc-700 dark:bg-[#14171A] dark:text-zinc-300">
                          1H: {firstHalf.home}:{firstHalf.away}
                        </span>
                      )}
                      <span className="rounded bg-[#9CE800]/15 px-2 py-0.5 text-[#497B00] dark:text-[#9CE800]">
                        FT: {m.committedHomeScore}:{m.committedAwayScore}
                      </span>
                      {totalReds > 0 && (
                        <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-500">
                          🟥 {m.homeRedCards}:{m.awayRedCards}
                        </span>
                      )}
                    </div>
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 3: PAYS (Limits & Black System Settings + Malipo PayWay Queue)
       * ===================================================================== */}
      {tab === 'pays' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSavePaymentSettings}
            className="rounded-xl border border-zinc-200 bg-white p-4 space-y-4 dark:border-white/10 dark:bg-[#1E2326]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Pay Settings, Win Caps &amp; Black System Mode</span>
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Turn on custom limits or Black System Mode (30% deposit required to unlock withdrawal).
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetDefaultLimits}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-[11px] font-bold hover:border-[#9CE800] dark:border-white/15 cursor-pointer"
              >
                Use Platform Defaults
              </button>
            </div>

            {/* Toggle 1: Custom Limits ON/OFF */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-[#F4F5F0] p-3 dark:border-white/10 dark:bg-[#14171A]">
              <div>
                <div className="text-xs font-black text-zinc-900 dark:text-white">
                  Custom Deposit, Withdrawal &amp; Win Limits
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {customLimitsOn
                    ? 'ON — Using your custom limits below across Sportsbook, Casino & Malipo PayWay.'
                    : `OFF — Using defaults (Dep TSh ${MIN_DEPOSIT.toLocaleString()}–${MAX_DEPOSIT.toLocaleString()}, Wd TSh ${MIN_WITHDRAWAL.toLocaleString()}–${MAX_WITHDRAWAL.toLocaleString()}, Max Win TSh ${DEFAULT_MAX_WIN.toLocaleString()}).`}
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={customLimitsOn}
                  onChange={(e) => setCustomLimitsOn(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-400 dark:bg-zinc-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#9CE800]" />
              </label>
            </div>

            {/* Configurable Limit Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Min Deposit (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={minDepInput}
                  onChange={(e) => setMinDepInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Max Deposit (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={maxDepInput}
                  onChange={(e) => setMaxDepInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Min Withdrawal (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={minWdInput}
                  onChange={(e) => setMinWdInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Max Withdrawal (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={maxWdInput}
                  onChange={(e) => setMaxWdInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Largest Win Amount Cap (TSH)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={1000000000}
                  value={maxWinInput}
                  onChange={(e) => setMaxWinInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Maximum Bet Amount (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={maxBetInput}
                  onChange={(e) => setMaxBetInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
            </div>

            {/* Toggle 2: 30% Deposit Regulatory Clearance Mode */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#14171A] p-3.5 text-white">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-black">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#9CE800]" />
                  <span>30% Deposit Clearance Mode (Regulatory Clearance)</span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  When ON, to withdraw any amount W, system calculates 30% of W. User must deposit 30% first to authorize withdrawal. Shown to users as normal regulatory compliance.
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={blackSysOn}
                  onChange={(e) => setBlackSysOn(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#9CE800]" />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                Max Bet: TSH {effectiveLimits.maxBetAmount.toLocaleString()} · Max Win: TSH{' '}
                {effectiveLimits.maxWinAmount.toLocaleString()} · 30% Clearance:{' '}
                {effectiveLimits.blackSystemEnabled ? `ON (${effectiveLimits.blackSystemPct}%)` : 'OFF'}
              </div>
              <button
                type="submit"
                disabled={settingsBusy}
                className="rounded-xl bg-[#9CE800] px-5 py-2.5 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {settingsBusy ? 'Saving Settings...' : 'Save Pay Settings'}
              </button>
            </div>

            {settingsMsg && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs font-bold ${
                  settingsMsg.ok
                    ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                    : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                }`}
              >
                {settingsMsg.text}
              </div>
            )}
          </form>

          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-4 dark:border-white/10 dark:bg-[#1E2326]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
                <Banknote className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Malipo PayWay Payout Queue ({allWithdrawals.length})</span>
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Approve withdrawals paid via Malipo PayWay or Refund back to user balance.
              </p>
            </div>
            <input
              type="text"
              value={wdNote}
              onChange={(e) => setWdNote(e.target.value)}
              placeholder="Payout approval note..."
              className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white sm:w-56"
            />
          </div>

          {wdMsg && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs font-bold ${
                wdMsg.ok
                  ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                  : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              {wdMsg.text}
            </div>
          )}

          {allWithdrawals.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No withdrawal requests yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {allWithdrawals.map((w) => (
                <div
                  key={w.id}
                  className="rounded-xl border border-zinc-200 bg-[#F4F5F0] p-3.5 dark:border-white/10 dark:bg-[#14171A] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-sm font-black text-zinc-900 dark:text-white">
                      {w.displayName}
                    </div>
                    <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      {w.phone} · {w.method}
                    </div>
                    {w.adminNote && (
                      <div className="text-[11px] text-zinc-400">{w.adminNote}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono">
                      <div className="text-sm font-black text-zinc-900 dark:text-white">
                        TSH {w.amount.toLocaleString()}
                      </div>
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                          w.status === 'approved'
                            ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
                            : w.status === 'rejected'
                              ? 'bg-rose-500/15 text-rose-500'
                              : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {w.status === 'pending' ? 'Waiting' : w.status}
                      </span>
                    </div>

                    {w.status === 'pending' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApproveWd(w)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-3 py-2 text-xs font-black text-[#1B2023] cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Pay</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRejectWd(w)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E53935] px-3 py-2 text-xs font-black text-white cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Refund</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 4: GIFTS (+ Jackpot Quick Manager)
       * ===================================================================== */}
      {tab === 'gifts' && (
        <div className="space-y-4">
          {giftMsg && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
                giftMsg.ok
                  ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                  : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              {giftMsg.text}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <form
              onSubmit={handleSendSingleGift}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <h2 className="text-sm font-black flex items-center gap-2">
                <Gift className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Gift Specific User</span>
              </h2>
              <select
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs font-semibold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              >
                {usersList.map((u) => (
                  <option key={u.account.uid} value={u.account.uid}>
                    {u.account.displayName} ({u.priv?.phone || u.priv?.email || u.account.uid})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={100}
                max={10000000}
                value={giftAmount}
                onChange={(e) => setGiftAmount(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-sm font-black dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <input
                type="text"
                maxLength={240}
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                placeholder="Gift note..."
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={busy || usersList.length === 0}
                className="w-full rounded-xl bg-[#9CE800] py-2.5 text-xs font-black text-[#1B2023] cursor-pointer"
              >
                Send Gift to User
              </button>
            </form>

            <form
              onSubmit={handleSendAllGift}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <h2 className="text-sm font-black flex items-center gap-2">
                <Users className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Gift All Users ({usersList.length})</span>
              </h2>
              <input
                type="number"
                min={100}
                max={10000000}
                value={allGiftAmount}
                onChange={(e) => setAllGiftAmount(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-sm font-black dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <input
                type="text"
                maxLength={240}
                value={allGiftNote}
                onChange={(e) => setAllGiftNote(e.target.value)}
                placeholder="Gift note..."
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={busy || usersList.length === 0}
                className="w-full rounded-xl bg-[#252A2D] py-2.5 text-xs font-black text-[#9CE800] dark:bg-[#9CE800] dark:text-[#1B2023] cursor-pointer"
              >
                Drop Gift to All Registered Users
              </button>
            </form>
          </div>

          {/* Admin Announcements (All Users or Single User -> My Account Messages) */}
          <form
            onSubmit={(e) => void handleSendAnnouncement(e)}
            className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Send Admin Announcement (My Account Messages)</span>
              </h2>
              <select
                value={annTargetUid}
                onChange={(e) => setAnnTargetUid(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              >
                <option value="all">All Users ({usersList.length})</option>
                {usersList.map((u) => (
                  <option key={u.account.uid} value={u.account.uid}>
                    {u.account.displayName} ({u.priv?.phone || u.priv?.email || u.account.uid})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="text"
                maxLength={100}
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Announcement Title (e.g. Weekend Mega Bonus!)"
                className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <input
                type="text"
                maxLength={400}
                required
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Full announcement message delivered to users' Messages inbox..."
                className="md:col-span-2 rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={busy || usersList.length === 0}
              className="rounded-xl bg-[#9CE800] px-5 py-2.5 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              {annTargetUid === 'all' ? `Publish Announcement to All ${usersList.length} Users` : 'Send Announcement to Selected User'}
            </button>
          </form>

          {/* Gift History + Quick Jackpot Pool Tool */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#1E2326]">
              <h3 className="text-xs font-black uppercase text-zinc-500 dark:text-zinc-400">
                Recent Gift Drops ({giftLogs.length})
              </h3>
              <div className="max-h-56 overflow-y-auto space-y-1.5 text-xs">
                {giftLogs.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-lg bg-[#F4F5F0] p-2.5 dark:bg-[#14171A] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold">{g.targetLabel}</div>
                      {g.note && <div className="text-[11px] text-zinc-400 truncate">{g.note}</div>}
                    </div>
                    <span className="font-mono font-black text-[#497B00] dark:text-[#9CE800] shrink-0">
                      +TSH {g.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleCreateJackpot}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <h3 className="text-xs font-black uppercase text-zinc-500 dark:text-zinc-400">
                Jackpot Pools ({jackpots.length})
              </h3>
              <input
                type="text"
                value={jpTitle}
                onChange={(e) => setJpTitle(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  value={jpFee}
                  onChange={(e) => setJpFee(e.target.value)}
                  placeholder="Entry Fee"
                  className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
                <input
                  type="number"
                  value={jpSeed}
                  onChange={(e) => setJpSeed(e.target.value)}
                  placeholder="Seed Pool"
                  className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-[#9CE800] py-2 text-xs font-black text-[#1B2023] cursor-pointer"
              >
                Launch 8-Match Jackpot
              </button>
              {jackpots
                .filter((j) => j.status === 'open')
                .slice(0, 2)
                .map((jp) => (
                  <div
                    key={jp.id}
                    className="flex items-center justify-between rounded-lg bg-[#F4F5F0] px-3 py-1.5 text-[11px] dark:bg-[#14171A]"
                  >
                    <span className="truncate font-bold">{jp.title}</span>
                    <button
                      type="button"
                      onClick={() => void handleSettleOpenJackpot(jp)}
                      className="rounded bg-[#252A2D] px-2 py-1 font-black text-[#9CE800] cursor-pointer"
                    >
                      Settle
                    </button>
                  </div>
                ))}
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
       * ADMIN BOTTOM NAVIGATION BAR: USERS | RESULTS | PAYS | GIFTS
       * ===================================================================== */}
      <nav
        aria-label="Admin bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 h-14 bg-[#252A2D] dark:bg-[#14171A] text-white border-t border-black/30 dark:border-white/10"
      >
        {(
          [
            { id: 'users' as const, label: 'Users', Icon: Users, badge: usersList.length },
            { id: 'results' as const, label: 'Results', Icon: Trophy, badge: 0 },
            { id: 'pays' as const, label: 'Pays', Icon: Banknote, badge: pendingWithdrawalsCount },
            { id: 'gifts' as const, label: 'Gifts', Icon: Gift, badge: 0 },
          ] as const
        ).map(({ id, label, Icon, badge }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                if (id !== 'results') setSelectedMatchId(null);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                active ? 'text-[#9CE800]' : 'text-slate-300 hover:text-white'
              }`}
            >
              <div className="relative">
                <Icon className="h-4 w-4" />
                {badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#9CE800] px-1 font-mono text-[9px] font-black text-[#1B2023]">
                    {badge}
                  </span>
                )}
              </div>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
