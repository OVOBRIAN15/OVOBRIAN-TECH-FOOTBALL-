import {
  isVipExpiringWithinHours,
  isVipPassActive,
  type MemberAccountRecord,
  type VipPaymentRequestRecord,
} from '../services/cloudSyncService';

export interface AdminRevenueReport {
  generatedAtIso: string;
  approvedCount: number;
  pendingCount: number;
  pendingUgx: number;
  rejectedCount: number;
  todayUgx: number;
  weekUgx: number;
  monthUgx: number;
  allTimeUgx: number;
  mtnUgx: number;
  mtnCount: number;
  airtelUgx: number;
  airtelCount: number;
  activeVipCount: number;
  lifetimeVipCount: number;
  expiring48hCount: number;
  totalMembersCount: number;
  byPlan: {
    daily: { count: number; ugx: number };
    weekly: { count: number; ugx: number };
    monthly: { count: number; ugx: number };
    lifetime: { count: number; ugx: number };
  };
  recentApproved: VipPaymentRequestRecord[];
}

export function computeAdminRevenueReport(
  payments: VipPaymentRequestRecord[],
  members: MemberAccountRecord[],
): AdminRevenueReport {
  const now = Date.now();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const weekAgoMs = now - 7 * 86_400_000;
  const monthAgoMs = now - 30 * 86_400_000;

  let approvedCount = 0;
  let pendingCount = 0;
  let pendingUgx = 0;
  let rejectedCount = 0;
  let todayUgx = 0;
  let weekUgx = 0;
  let monthUgx = 0;
  let allTimeUgx = 0;
  let mtnUgx = 0;
  let mtnCount = 0;
  let airtelUgx = 0;
  let airtelCount = 0;

  const byPlan = {
    daily: { count: 0, ugx: 0 },
    weekly: { count: 0, ugx: 0 },
    monthly: { count: 0, ugx: 0 },
    lifetime: { count: 0, ugx: 0 },
  };

  const approvedList: VipPaymentRequestRecord[] = [];

  for (const r of payments) {
    const amount = Number(r.amountUgx || 0);
    if (r.status === 'pending') {
      pendingCount += 1;
      pendingUgx += amount;
      continue;
    }
    if (r.status === 'rejected') {
      rejectedCount += 1;
      continue;
    }
    if (r.status !== 'approved') continue;

    approvedCount += 1;
    approvedList.push(r);
    allTimeUgx += amount;

    const ts = Date.parse(r.updatedAtIso || r.createdAtIso || '');
    if (Number.isFinite(ts)) {
      if (ts >= todayMs) todayUgx += amount;
      if (ts >= weekAgoMs) weekUgx += amount;
      if (ts >= monthAgoMs) monthUgx += amount;
    }

    if (r.network === 'airtel') {
      airtelUgx += amount;
      airtelCount += 1;
    } else {
      mtnUgx += amount;
      mtnCount += 1;
    }

    const bucket = byPlan[r.planId] ?? byPlan.weekly;
    bucket.count += 1;
    bucket.ugx += amount;
  }

  approvedList.sort(
    (a, b) =>
      Date.parse(b.updatedAtIso || b.createdAtIso || '') -
      Date.parse(a.updatedAtIso || a.createdAtIso || ''),
  );

  let activeVipCount = 0;
  let lifetimeVipCount = 0;
  let expiring48hCount = 0;
  for (const m of members) {
    const active = isVipPassActive(m.vipGranted, m.vipExpiresAtIso);
    if (active) {
      activeVipCount += 1;
      if (!String(m.vipExpiresAtIso || '').trim()) {
        lifetimeVipCount += 1;
      }
      if (isVipExpiringWithinHours(m.vipGranted, m.vipExpiresAtIso, 48)) {
        expiring48hCount += 1;
      }
    }
  }

  return {
    generatedAtIso: new Date().toISOString(),
    approvedCount,
    pendingCount,
    pendingUgx,
    rejectedCount,
    todayUgx,
    weekUgx,
    monthUgx,
    allTimeUgx,
    mtnUgx,
    mtnCount,
    airtelUgx,
    airtelCount,
    activeVipCount,
    lifetimeVipCount,
    expiring48hCount,
    totalMembersCount: members.length,
    byPlan,
    recentApproved: approvedList.slice(0, 25),
  };
}

function escapeCsvCell(value: unknown): string {
  const raw = value == null ? '' : String(value);
  const safe = /^[=+@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>,
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function exportPaymentsCsv(payments: VipPaymentRequestRecord[]): void {
  downloadCsv(
    `ovobrian-vip-payments-${dateStamp()}.csv`,
    [
      'Submitted Date',
      'Member Name',
      'Email',
      'Plan',
      'Network',
      'Payer Phone',
      'Transaction ID',
      'Amount (UGX)',
      'Status',
      'Expires At',
      'Referral Code Used',
      'Admin Note',
    ],
    payments.map((r) => [
      r.createdAtIso ? new Date(r.createdAtIso).toLocaleString() : '',
      r.userName,
      r.userEmail,
      r.planLabel,
      r.network.toUpperCase(),
      r.payerPhone,
      r.transactionId,
      r.amountUgx,
      r.status.toUpperCase(),
      r.expiresAtIso ? new Date(r.expiresAtIso).toLocaleString() : r.planId === 'lifetime' ? 'NEVER' : '',
      r.referralCodeUsed || '',
      r.adminNote || '',
    ]),
  );
}

export function exportMembersCsv(members: MemberAccountRecord[]): void {
  downloadCsv(
    `ovobrian-members-${dateStamp()}.csv`,
    [
      'Display Name',
      'Email',
      'Auth Provider',
      'VIP Active',
      'VIP Note',
      'VIP Expires At',
      'Referral Code',
      'Referrals Count',
      'Bonus Days Earned',
      'Joined Date',
    ],
    members.map((m) => [
      m.displayName,
      m.email,
      m.authProvider,
      isVipPassActive(m.vipGranted, m.vipExpiresAtIso) ? 'YES' : 'NO',
      m.vipTierNote || '',
      m.vipExpiresAtIso
        ? new Date(m.vipExpiresAtIso).toLocaleString()
        : m.vipGranted
          ? 'LIFETIME'
          : '',
      m.referralCode || '',
      m.referralsCount ?? 0,
      m.referralBonusDaysEarned ?? 0,
      m.createdAtIso ? new Date(m.createdAtIso).toLocaleDateString() : '',
    ]),
  );
}
