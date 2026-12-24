import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Crown,
  Gift,
  RefreshCw,
  Share2,
  Trophy,
  Users,
} from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { SectionHeading } from '../components/SectionHeading';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import {
  loadReferralLeaderboard,
  type ReferralLeaderboardRecord,
} from '../services/cloudSyncService';
import type { PageRoute } from '../types/football';

interface ReferralLeaderboardPageProps {
  onNavigate: (route: PageRoute) => void;
}

const MILESTONES = [
  { friends: 5, extraDays: 3, label: 'Silver Inviter' },
  { friends: 10, extraDays: 7, label: 'Gold Ambassador' },
] as const;

export function ReferralLeaderboardPage({ onNavigate }: ReferralLeaderboardPageProps) {
  const { user, vipStatus } = useAppAuth();
  const { settings } = useAppPublicConfig();

  const [entries, setEntries] = useState<ReferralLeaderboardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await loadReferralLeaderboard(50);
      setEntries(list);
    } catch (err: any) {
      setError(err?.message || 'Unable to load the referral leaderboard right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const myRank = useMemo(() => {
    if (!user) return null;
    const idx = entries.findIndex((e) => e.uid === user.uid);
    return idx >= 0 ? idx + 1 : null;
  }, [entries, user]);

  const myReferralsCount = vipStatus?.referralsCount ?? 0;
  const nextMilestone = useMemo(() => {
    if (myReferralsCount < 5) return { target: 5, extraDays: 3 };
    if (myReferralsCount < 10) return { target: 10, extraDays: 7 };
    return null;
  }, [myReferralsCount]);

  const progressPct = useMemo(() => {
    if (!nextMilestone) return 100;
    return Math.min(100, Math.round((myReferralsCount / nextMilestone.target) * 100));
  }, [myReferralsCount, nextMilestone]);

  const topThree = entries.slice(0, 3);
  const inviteUrl =
    user && vipStatus?.referralCode
      ? `https://wa.me/?text=${encodeURIComponent(
          [
            '⚽ *OVOBRIAN TECH FOOTBALL*',
            APP_CONFIG.freeAccessMode
              ? '🔥 *JOIN ME FOR FREE FOOTBALL TIPS*'
              : '👑 *JOIN ME FOR DAILY TIPS & VIP PICKS*',
            '━━━━━━━━━━━━━━━━',
            '',
            APP_CONFIG.freeAccessMode
              ? 'Get daily football predictions, live scores, and correct score insights completely free.'
              : 'Get daily football predictions, live scores, and access to all 6 VIP rooms.',
            `🎁 Use my referral code: *${vipStatus.referralCode}*`,
            '',
            '━━━━━━━━━━━━━━━━',
            `📲 Join here: ${window.location.origin}/?ref=${vipStatus.referralCode}`,
          ].join('\n'),
        )}`
      : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading title="REFERRALS" />
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Rewards Rules Summary */}
      <CollapsibleSection
        title="Reward Rules"
        icon={<Gift className="w-4 h-4 text-[#DDAA18]" />}
        badge={`+${settings.referralBonusDays}d/Friend`}
        tone="charcoal"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="bg-[#080808] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold uppercase text-white/60">Every Friend</p>
            <p className="text-base font-extrabold text-[#42B874] mt-0.5 tabular-nums">
              +{settings.referralBonusDays} VIP Day{settings.referralBonusDays === 1 ? '' : 's'}
            </p>
            <p className="text-[11px] text-white/65 mt-0.5">
              {APP_CONFIG.freeAccessMode
                ? 'All rooms are currently unlocked free for everyone. Invite friends to grow the leaderboard.'
                : 'Credited when their Mobile Money VIP upgrade is approved.'}
            </p>
          </div>
          {MILESTONES.map((m) => (
            <div key={m.friends} className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3">
              <p className="text-[10px] font-bold uppercase text-[#DDAA18]">{m.label}</p>
              <p className="text-base font-extrabold text-white mt-0.5 tabular-nums">
                +{m.extraDays} Extra Days at {m.friends} Friends
              </p>
              <p className="text-[11px] text-white/65 mt-0.5">
                Automatic milestone bonus added on top of daily rewards.
              </p>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* Signed-in User Status Card */}
      {user && vipStatus?.referralCode ? (
        <section className="bg-[#141414] border-[1.5px] border-[#42B874]/75 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#42B874]">
                Your Referral Standing
              </p>
              <p className="text-sm sm:text-base font-extrabold text-white mt-0.5 tabular-nums">
                {myRank ? `Rank #${myRank}` : 'Unranked yet'} · {myReferralsCount} Upgrade
                {myReferralsCount === 1 ? '' : 's'} · +{vipStatus.referralBonusDaysEarned} VIP Days
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-extrabold text-[#DDAA18] bg-[#080808] border border-white/15 px-3 py-1.5 rounded-lg">
                {vipStatus.referralCode}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(vipStatus.referralCode).catch(() => {});
                  setCopiedCode(true);
                  window.setTimeout(() => setCopiedCode(false), 1800);
                }}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-[#42B874]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </button>
              <a
                href={inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#42B874] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Invite on WhatsApp</span>
              </a>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-white/75">
                {nextMilestone
                  ? `${nextMilestone.target - myReferralsCount} more upgrade${
                      nextMilestone.target - myReferralsCount === 1 ? '' : 's'
                    } for +${nextMilestone.extraDays} bonus VIP days`
                  : 'All milestone bonuses unlocked! Keep referring for +1 day each.'}
              </span>
              <span className="text-[#DDAA18] tabular-nums">{progressPct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-[#080808] overflow-hidden border border-white/10">
              <div
                className="h-full bg-[#42B874] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-white font-extrabold text-sm">Get Your Personal Invite Code</p>
            <p className="text-white/75 text-xs mt-0.5">
              Sign in on your Account page to unlock your referral code and climb the leaderboard for free VIP days.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('account')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase cursor-pointer whitespace-nowrap"
          >
            Open Account
          </button>
        </section>
      )}

      {/* Leaderboard Body */}
      {loading ? (
        <div className="space-y-2.5" role="status">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-[#292929] animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="bg-[#292929] border border-red-500/50 rounded-2xl p-5 text-center space-y-2.5">
          <p className="text-red-300 text-xs font-bold">{error}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className="bg-[#292929] border border-white/15 rounded-2xl p-6 text-center space-y-2">
          <Users className="w-8 h-8 text-[#DDAA18] mx-auto" />
          <p className="text-white font-extrabold text-sm">No Ranked Referrers Yet</p>
          <p className="text-white/65 text-xs max-w-md mx-auto">
            Share your invite code with friends. As soon as a friend&apos;s VIP payment is approved, you&apos;ll appear first on the leaderboard with your bonus VIP days!
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Top 3 Podium */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {topThree.map((entry, idx) => {
              const rankStyles =
                idx === 0
                  ? 'border-[#DDAA18] bg-[#1D190C]'
                  : idx === 1
                    ? 'border-white/50 bg-[#1B1B1B]'
                    : 'border-[#C08A5A]/80 bg-[#1C1612]';
              const badgeColor =
                idx === 0
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : idx === 1
                    ? 'bg-white text-[#080808]'
                    : 'bg-[#C08A5A] text-[#080808]';

              return (
                <div
                  key={entry.uid}
                  className={`rounded-2xl border-[1.5px] p-4 space-y-2.5 ${rankStyles}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-extrabold text-[11px] uppercase inline-flex items-center gap-1 ${badgeColor}`}
                    >
                      {idx === 0 ? (
                        <Crown className="w-3.5 h-3.5" />
                      ) : (
                        <Trophy className="w-3 h-3" />
                      )}
                      <span>#{idx + 1}</span>
                    </span>
                    {entry.referralsCount >= 10 ? (
                      <span className="text-[10px] font-extrabold uppercase text-[#DDAA18] inline-flex items-center gap-0.5">
                        <Award className="w-3 h-3" /> Gold
                      </span>
                    ) : entry.referralsCount >= 5 ? (
                      <span className="text-[10px] font-extrabold uppercase text-white/80 inline-flex items-center gap-0.5">
                        <Award className="w-3 h-3" /> Silver
                      </span>
                    ) : null}
                  </div>
                  <div>
                    <p className="text-white font-extrabold text-base truncate">
                      {entry.displayName}
                    </p>
                    <p className="font-mono text-xs text-[#DDAA18] font-bold">
                      {entry.referralCode}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs tabular-nums">
                    <span className="text-white/75 font-bold">
                      {entry.referralsCount} upgrade{entry.referralsCount === 1 ? '' : 's'}
                    </span>
                    <span className="text-[#42B874] font-extrabold">
                      +{entry.referralBonusDaysEarned} days
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Full Rankings Table */}
          <section className="bg-[#292929] border border-white/15 rounded-2xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-white/60">
              <span>Rank · Member &amp; Invite Code</span>
              <span>Upgrades · Bonus Days</span>
            </div>
            <div className="divide-y divide-white/10">
              {entries.map((entry, idx) => {
                const isMe = user?.uid === entry.uid;
                return (
                  <div
                    key={entry.uid}
                    className={`px-4 py-3 flex items-center justify-between gap-3 ${
                      isMe ? 'bg-[#42B874]/15' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg font-extrabold text-xs flex items-center justify-center shrink-0 tabular-nums ${
                          idx === 0
                            ? 'bg-[#DDAA18] text-[#080808]'
                            : idx === 1
                              ? 'bg-white text-[#080808]'
                              : idx === 2
                                ? 'bg-[#C08A5A] text-[#080808]'
                                : 'bg-[#080808] text-white/75 border border-white/15'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-white truncate">
                          {entry.displayName}{' '}
                          {isMe ? (
                            <span className="text-[10px] uppercase text-[#42B874] font-extrabold">
                              (You)
                            </span>
                          ) : null}
                        </p>
                        <p className="font-mono text-[11px] text-[#DDAA18]/90">
                          {entry.referralCode}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-xs font-extrabold text-white">
                        {entry.referralsCount} upgrade{entry.referralsCount === 1 ? '' : 's'}
                      </p>
                      <p className="text-[11px] font-bold text-[#42B874]">
                        +{entry.referralBonusDaysEarned} VIP days
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      <p className="text-center text-[10px] text-white/50">
        For privacy, only first names and invite codes are shown on this public leaderboard. Emails and phone numbers are never displayed.
      </p>
    </div>
  );
}
