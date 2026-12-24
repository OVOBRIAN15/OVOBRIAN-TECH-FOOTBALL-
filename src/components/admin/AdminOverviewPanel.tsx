import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Crown,
  Download,
  Inbox,
  MessageSquare,
  Printer,
  Smartphone,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type {
  MemberAccountRecord,
  ReferralLeaderboardRecord,
  VipPaymentRequestRecord,
} from '../../services/cloudSyncService';
import {
  computeAdminRevenueReport,
  exportMembersCsv,
  exportPaymentsCsv,
} from '../../utils/adminExport';
import type { PageRoute } from '../../types/football';

type AdminTabTarget = 'overview' | 'tips' | 'inbox' | 'comments' | 'members' | 'settings';

interface AdminOverviewPanelProps {
  members: MemberAccountRecord[];
  payments: VipPaymentRequestRecord[];
  leaderboard: ReferralLeaderboardRecord[];
  openInboxCount: number;
  totalInboxCount: number;
  commentsCount: number;
  loading: boolean;
  onSelectTab: (tab: AdminTabTarget) => void;
  onNavigatePublic: (route: PageRoute) => void;
}

export function AdminOverviewPanel({
  members,
  payments,
  leaderboard,
  openInboxCount,
  totalInboxCount,
  commentsCount,
  loading,
  onSelectTab,
  onNavigatePublic,
}: AdminOverviewPanelProps) {
  const [reportOpen, setReportOpen] = useState(false);

  const report = useMemo(
    () => computeAdminRevenueReport(payments, members),
    [payments, members],
  );

  const pendingPreview = useMemo(
    () => payments.filter((r) => r.status === 'pending').slice(0, 5),
    [payments],
  );

  const topReferrers = leaderboard.slice(0, 5);

  return (
    <div className="space-y-4">
      {/* KPI Tiles */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 print:hidden">
        <button
          type="button"
          onClick={() => onSelectTab('members')}
          className="text-left bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5 hover:border-[#DDAA18] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#DDAA18]">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Pending Approvals</span>
            <Smartphone className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            {report.pendingCount}
          </p>
          <p className="text-[11px] text-white/65 mt-0.5 tabular-nums">
            UGX {report.pendingUgx.toLocaleString()} waiting
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('members')}
          className="text-left bg-[#292929] border border-[#42B874]/60 rounded-2xl p-3.5 hover:border-[#42B874] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#42B874]">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Active VIPs</span>
            <Crown className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            {report.activeVipCount}
          </p>
          <p className="text-[11px] text-white/65 mt-0.5 tabular-nums">
            {report.lifetimeVipCount} lifetime · {report.expiring48hCount} ending soon
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('members')}
          className="text-left bg-[#292929] border border-white/15 rounded-2xl p-3.5 hover:border-[#DDAA18]/60 transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-white/75">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Total Members</span>
            <Users className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            {report.totalMembersCount}
          </p>
          <p className="text-[11px] text-white/65 mt-0.5">
            {report.approvedCount} paid upgrades
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('members')}
          className="text-left bg-[#292929] border border-[#FFA81D]/55 rounded-2xl p-3.5 hover:border-[#FFA81D] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#FFA81D]">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Ending &lt; 48h</span>
            <Clock className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            {report.expiring48hCount}
          </p>
          <p className="text-[11px] text-white/65 mt-0.5">
            Ready for renewal nudge
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('inbox')}
          className="text-left bg-[#292929] border border-white/15 rounded-2xl p-3.5 hover:border-[#DDAA18]/60 transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-white/75">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Open Inbox</span>
            <Inbox className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            {openInboxCount}
          </p>
          <p className="text-[11px] text-white/65 mt-0.5 tabular-nums">
            {totalInboxCount} total messages
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('comments')}
          className="text-left bg-[#292929] border border-white/15 rounded-2xl p-3.5 hover:border-[#DDAA18]/60 transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-white/75">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Comments</span>
            <MessageSquare className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            {commentsCount}
          </p>
          <p className="text-[11px] text-white/65 mt-0.5">
            Community board posts
          </p>
        </button>
      </div>

      {/* Revenue Summary & Reports */}
      <section className="bg-[#292929] border-[1.5px] border-[#42B874]/70 rounded-2xl p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[#42B874] font-extrabold text-xs uppercase tracking-wider">
              VIP Revenue Report
            </h3>
            <p className="text-[11px] text-white/65 mt-0.5 tabular-nums">
              MTN MoMo: {report.mtnCount} (UGX {report.mtnUgx.toLocaleString()}) · Airtel Money:{' '}
              {report.airtelCount} (UGX {report.airtelUgx.toLocaleString()})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportPaymentsCsv(payments)}
              disabled={payments.length === 0}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#080808] border border-[#42B874]/60 text-[#42B874] text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Payments CSV</span>
            </button>
            <button
              type="button"
              onClick={() => exportMembersCsv(members)}
              disabled={members.length === 0}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#080808] border border-white/25 text-white/85 text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Members CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#DDAA18] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Printable Report</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="bg-[#080808] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold text-white/55 uppercase">Today</p>
            <p className="text-sm sm:text-base font-extrabold text-[#42B874] tabular-nums mt-0.5">
              UGX {report.todayUgx.toLocaleString()}
            </p>
          </div>
          <div className="bg-[#080808] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold text-white/55 uppercase">Last 7 Days</p>
            <p className="text-sm sm:text-base font-extrabold text-white tabular-nums mt-0.5">
              UGX {report.weekUgx.toLocaleString()}
            </p>
          </div>
          <div className="bg-[#080808] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold text-white/55 uppercase">Last 30 Days</p>
            <p className="text-sm sm:text-base font-extrabold text-white tabular-nums mt-0.5">
              UGX {report.monthUgx.toLocaleString()}
            </p>
          </div>
          <div className="bg-[#080808] border border-[#DDAA18]/45 rounded-xl p-3">
            <p className="text-[10px] font-bold text-[#DDAA18] uppercase">All-Time</p>
            <p className="text-sm sm:text-base font-extrabold text-[#DDAA18] tabular-nums mt-0.5">
              UGX {report.allTimeUgx.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          {(
            [
              { key: 'daily', label: 'Daily Pass' },
              { key: 'weekly', label: 'Weekly Pass' },
              { key: 'monthly', label: 'Monthly Pass' },
              { key: 'lifetime', label: 'Lifetime Pass' },
            ] as const
          ).map((item) => {
            const bucket = report.byPlan[item.key];
            return (
              <div
                key={item.key}
                className="bg-[#080808] border border-white/10 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2"
              >
                <span className="font-bold text-white/75 truncate">
                  {item.label} ({bucket.count})
                </span>
                <span className="font-extrabold text-[#DDAA18] tabular-nums shrink-0">
                  {bucket.ugx.toLocaleString()}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom 2-Column Queues */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 print:hidden">
        {/* Pending Payments Preview */}
        <section className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              Pending Payment Queue
            </h3>
            <button
              type="button"
              onClick={() => onSelectTab('members')}
              className="text-[11px] font-extrabold text-[#DDAA18] inline-flex items-center gap-1 hover:underline cursor-pointer"
            >
              <span>Review All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading && payments.length === 0 ? (
            <p className="text-xs text-white/60 py-3">Loading payments...</p>
          ) : pendingPreview.length === 0 ? (
            <div className="bg-[#080808] border border-white/10 rounded-xl p-4 text-center text-xs text-white/60">
              No pending Mobile Money approvals right now.
            </div>
          ) : (
            <div className="space-y-2">
              {pendingPreview.map((req) => (
                <div
                  key={req.id}
                  className="bg-[#080808] border border-white/10 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-white font-extrabold truncate">{req.userName}</p>
                    <p className="text-[11px] text-white/65 truncate tabular-nums">
                      {req.planLabel} · {req.network.toUpperCase()} · {req.transactionId}
                    </p>
                  </div>
                  <span className="font-extrabold text-[#DDAA18] tabular-nums shrink-0">
                    UGX {req.amountUgx.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Top Referrers Preview */}
        <section className="bg-[#292929] border border-white/15 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-white font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-[#DDAA18]" />
              <span>Top Referrers</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigatePublic('referral-leaderboard')}
              className="text-[11px] font-extrabold text-[#42B874] inline-flex items-center gap-1 hover:underline cursor-pointer"
            >
              <span>Open Board</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topReferrers.length === 0 ? (
            <div className="bg-[#080808] border border-white/10 rounded-xl p-4 text-center text-xs text-white/60">
              No referrers synced yet. Use Sync Leaderboard inside Members &amp; VIP.
            </div>
          ) : (
            <div className="space-y-2">
              {topReferrers.map((entry, idx) => (
                <div
                  key={entry.uid}
                  className="bg-[#080808] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-md bg-[#292929] text-[#DDAA18] font-extrabold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-white font-extrabold truncate">{entry.displayName}</p>
                      <p className="font-mono text-[10px] text-white/60">{entry.referralCode}</p>
                    </div>
                  </div>
                  <span className="text-[#42B874] font-extrabold tabular-nums shrink-0">
                    {entry.referralsCount} refs · +{entry.referralBonusDaysEarned}d
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Printable Revenue Report Modal */}
      {reportOpen ? (
        <div
          className="fixed inset-0 z-[70] bg-black/80 flex items-center justify-center p-3 sm:p-6 admin-print-area"
          role="dialog"
          aria-modal="true"
          aria-label="Printable revenue report"
        >
          <div className="bg-white text-[#111827] rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5 admin-print-area">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 pb-4">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-[#111827]">
                  OVOBRIAN TECH FOOTBALL
                </h2>
                <p className="text-xs font-bold text-gray-600 uppercase tracking-wider mt-0.5">
                  All-Access VIP Revenue Report
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Generated: {new Date(report.generatedAtIso).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#111827] text-white text-xs font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  aria-label="Close printable report"
                  className="min-w-[38px] min-h-[38px] rounded-lg border border-gray-300 text-gray-700 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="border border-gray-200 rounded-xl p-3">
                <p className="text-gray-500 font-bold uppercase text-[10px]">Today</p>
                <p className="text-base font-extrabold text-gray-900 mt-0.5 tabular-nums">
                  UGX {report.todayUgx.toLocaleString()}
                </p>
              </div>
              <div className="border border-gray-200 rounded-xl p-3">
                <p className="text-gray-500 font-bold uppercase text-[10px]">Last 7 Days</p>
                <p className="text-base font-extrabold text-gray-900 mt-0.5 tabular-nums">
                  UGX {report.weekUgx.toLocaleString()}
                </p>
              </div>
              <div className="border border-gray-200 rounded-xl p-3">
                <p className="text-gray-500 font-bold uppercase text-[10px]">Last 30 Days</p>
                <p className="text-base font-extrabold text-gray-900 mt-0.5 tabular-nums">
                  UGX {report.monthUgx.toLocaleString()}
                </p>
              </div>
              <div className="border border-gray-900 bg-gray-50 rounded-xl p-3">
                <p className="text-gray-700 font-bold uppercase text-[10px]">All-Time Total</p>
                <p className="text-base font-extrabold text-gray-900 mt-0.5 tabular-nums">
                  UGX {report.allTimeUgx.toLocaleString()}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="border border-gray-200 rounded-xl p-3.5 space-y-2">
                <p className="font-extrabold uppercase tracking-wider text-gray-700 text-[11px]">
                  Mobile Money Networks
                </p>
                <div className="flex justify-between tabular-nums">
                  <span>MTN MoMo ({report.mtnCount} payments)</span>
                  <span className="font-bold">UGX {report.mtnUgx.toLocaleString()}</span>
                </div>
                <div className="flex justify-between tabular-nums">
                  <span>Airtel Money ({report.airtelCount} payments)</span>
                  <span className="font-bold">UGX {report.airtelUgx.toLocaleString()}</span>
                </div>
              </div>
              <div className="border border-gray-200 rounded-xl p-3.5 space-y-2">
                <p className="font-extrabold uppercase tracking-wider text-gray-700 text-[11px]">
                  Membership Summary
                </p>
                <div className="flex justify-between tabular-nums">
                  <span>Total Registered Members</span>
                  <span className="font-bold">{report.totalMembersCount}</span>
                </div>
                <div className="flex justify-between tabular-nums">
                  <span>Active VIPs ({report.lifetimeVipCount} lifetime)</span>
                  <span className="font-bold">{report.activeVipCount}</span>
                </div>
                <div className="flex justify-between tabular-nums">
                  <span>Pending Approvals</span>
                  <span className="font-bold">
                    {report.pendingCount} (UGX {report.pendingUgx.toLocaleString()})
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-extrabold uppercase tracking-wider text-gray-700 text-[11px]">
                By Pass Plan
              </p>
              <div className="overflow-x-auto">
              <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-gray-200">
                <thead>
                  <tr className="bg-gray-100 text-left">
                    <th className="p-2 border border-gray-200">Plan</th>
                    <th className="p-2 border border-gray-200 text-right">Approved Count</th>
                    <th className="p-2 border border-gray-200 text-right">Revenue (UGX)</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {(
                    [
                      ['Daily Pass (24h)', report.byPlan.daily],
                      ['Weekly Pass (7d)', report.byPlan.weekly],
                      ['Monthly Pass (30d)', report.byPlan.monthly],
                      ['Lifetime Pass', report.byPlan.lifetime],
                    ] as const
                  ).map(([label, b]) => (
                    <tr key={label}>
                      <td className="p-2 border border-gray-200 font-semibold">{label}</td>
                      <td className="p-2 border border-gray-200 text-right">{b.count}</td>
                      <td className="p-2 border border-gray-200 text-right font-bold">
                        {b.ugx.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              </div>
            </div>

            {report.recentApproved.length > 0 ? (
              <div className="space-y-2">
                <p className="font-extrabold uppercase tracking-wider text-gray-700 text-[11px]">
                  Recent Approved Payments ({report.recentApproved.length})
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse border border-gray-200">
                    <thead>
                      <tr className="bg-gray-100 text-left">
                        <th className="p-2 border border-gray-200">Date</th>
                        <th className="p-2 border border-gray-200">Member</th>
                        <th className="p-2 border border-gray-200">Plan</th>
                        <th className="p-2 border border-gray-200">Network / TX</th>
                        <th className="p-2 border border-gray-200 text-right">Amount (UGX)</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {report.recentApproved.map((r) => (
                        <tr key={r.id}>
                          <td className="p-2 border border-gray-200 whitespace-nowrap">
                            {new Date(r.updatedAtIso || r.createdAtIso).toLocaleDateString()}
                          </td>
                          <td className="p-2 border border-gray-200 font-semibold">{r.userName}</td>
                          <td className="p-2 border border-gray-200">{r.planLabel}</td>
                          <td className="p-2 border border-gray-200 font-mono">
                            {r.network.toUpperCase()} · {r.transactionId}
                          </td>
                          <td className="p-2 border border-gray-200 text-right font-bold">
                            {r.amountUgx.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
