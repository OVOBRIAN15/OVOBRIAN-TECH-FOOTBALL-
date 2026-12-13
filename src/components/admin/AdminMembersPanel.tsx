import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { APP_CONFIG } from '../../config/appConfig';
import {
  adminAddFirestoreAdmin,
  adminRemoveFirestoreAdmin,
  adminSetMemberVipStatus,
  loadAllFirestoreAdmins,
  loadAllMemberAccountsForAdmin,
  type AdminRoleRecord,
  type MemberAccountRecord,
} from '../../services/cloudSyncService';

interface AdminMembersPanelProps {
  user: User;
  adminToken: string;
  feedbackCount: number;
  deletionCount: number;
}

export function AdminMembersPanel({
  user,
  adminToken,
  feedbackCount,
  deletionCount,
}: AdminMembersPanelProps) {
  const [members, setMembers] = useState<MemberAccountRecord[]>([]);
  const [firestoreAdmins, setFirestoreAdmins] = useState<AdminRoleRecord[]>([]);
  const [serverCoAdmins, setServerCoAdmins] = useState<Array<{ uid: string; email: string }>>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const loadMembersAndAdmins = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const [memberList, fsAdmins, serverRes] = await Promise.all([
        loadAllMemberAccountsForAdmin(),
        loadAllFirestoreAdmins(),
        fetch('/api/admin/co-admins', {
          headers: {
            Authorization: `Bearer ${idToken}`,
            'X-Admin-Session': adminToken,
          },
        })
          .then((r) => r.json())
          .catch(() => ({ coAdmins: [] })),
      ]);

      setMembers(memberList);
      setFirestoreAdmins(fsAdmins);
      setServerCoAdmins(Array.isArray(serverRes?.coAdmins) ? serverRes.coAdmins : []);

      const nextNotes: Record<string, string> = {};
      for (const m of memberList) {
        nextNotes[m.uid] = m.vipTierNote || '';
      }
      setNoteDrafts(nextNotes);
    } catch (err: any) {
      setError(err?.message || 'Could not load member accounts.');
    } finally {
      setLoading(false);
    }
  }, [user, adminToken]);

  useEffect(() => {
    void loadMembersAndAdmins();
  }, [loadMembersAndAdmins]);

  const adminUidSet = useMemo(() => {
    const s = new Set<string>();
    for (const a of firestoreAdmins) s.add(a.uid);
    for (const a of serverCoAdmins) s.add(a.uid);
    return s;
  }, [firestoreAdmins, serverCoAdmins]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.uid.toLowerCase().includes(q),
    );
  }, [members, search]);

  const vipCount = useMemo(() => members.filter((m) => m.vipGranted).length, [members]);

  const handleToggleVip = async (m: MemberAccountRecord) => {
    setBusyUid(m.uid);
    setError(null);
    setNotice(null);
    try {
      const nextGranted = !m.vipGranted;
      await adminSetMemberVipStatus({
        uid: m.uid,
        vipGranted: nextGranted,
        vipTierNote: noteDrafts[m.uid] ?? (nextGranted ? 'VIP Verified Member' : ''),
      });
      setNotice(
        nextGranted
          ? `Granted VIP Verified status to ${m.displayName}.`
          : `Revoked VIP status from ${m.displayName}.`,
      );
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not update member VIP status.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleAddAdmin = async (uid: string, email: string) => {
    const cleanUid = uid.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanUid || !cleanEmail) {
      setError('Both User UID and verified Email are required to add an admin.');
      return;
    }
    setBusyUid(cleanUid);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/co-admins', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
        body: JSON.stringify({ uid: cleanUid, email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Server rejected admin role addition.');

      await adminAddFirestoreAdmin({ uid: cleanUid, email: cleanEmail });
      setNewAdminUid('');
      setNewAdminEmail('');
      setNotice(`Added ${cleanEmail} as an administrator.`);
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not add administrator.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRemoveAdmin = async (uid: string, email: string) => {
    setBusyUid(uid);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/admin/co-admins/${encodeURIComponent(uid)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not remove co-admin.');
      await adminRemoveFirestoreAdmin(uid);
      setNotice(`Removed administrator access for ${email}.`);
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not remove administrator.');
    } finally {
      setBusyUid(null);
    }
  };

  const combinedAdmins = useMemo(() => {
    const map = new Map<string, { uid: string; email: string }>();
    for (const a of firestoreAdmins) map.set(a.uid, { uid: a.uid, email: a.email });
    for (const a of serverCoAdmins) map.set(a.uid, { uid: a.uid, email: a.email });
    return Array.from(map.values());
  }, [firestoreAdmins, serverCoAdmins]);

  return (
    <div className="space-y-4">
      {/* Activity Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-white/65 uppercase">Registered Members</p>
          <p className="text-xl font-extrabold text-[#DDAA18] mt-1 tabular-nums">{members.length}</p>
        </div>
        <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-white/65 uppercase">VIP Members</p>
          <p className="text-xl font-extrabold text-[#42B874] mt-1 tabular-nums">{vipCount}</p>
        </div>
        <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-white/65 uppercase">Support Tickets</p>
          <p className="text-xl font-extrabold text-white mt-1 tabular-nums">{feedbackCount}</p>
        </div>
        <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-white/65 uppercase">Co-Admins</p>
          <p className="text-xl font-extrabold text-[#DDAA18] mt-1 tabular-nums">
            {1 + combinedAdmins.filter((a) => a.email.toLowerCase() !== APP_CONFIG.adminEmail.toLowerCase()).length}
          </p>
          <p className="text-[10px] text-white/50">{deletionCount} deletion req(s)</p>
        </div>
      </div>

      {error ? (
        <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="bg-[#080808] border border-[#42B874] rounded-xl p-3 text-xs text-[#42B874] flex items-center gap-2 font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      {/* Admin Accounts Manager */}
      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
          <Shield className="w-4 h-4" />
          <span>Administrator Accounts</span>
        </div>

        <div className="space-y-2">
          <div className="bg-[#080808] border border-[#DDAA18]/50 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div>
              <p className="text-white font-bold">{APP_CONFIG.adminEmail}</p>
              <p className="text-[#DDAA18] text-[10px] font-extrabold uppercase">
                Primary Owner Administrator (Permanent)
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold text-[10px] uppercase">
              Root Admin
            </span>
          </div>

          {combinedAdmins
            .filter((a) => a.email.toLowerCase() !== APP_CONFIG.adminEmail.toLowerCase())
            .map((a) => (
              <div
                key={a.uid}
                className="bg-[#080808] border border-white/15 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="text-white font-bold">{a.email}</p>
                  <p className="text-white/50 text-[10px] font-mono">UID: {a.uid}</p>
                </div>
                <button
                  type="button"
                  disabled={busyUid === a.uid}
                  onClick={() => void handleRemoveAdmin(a.uid, a.email)}
                  className="px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              </div>
            ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAddAdmin(newAdminUid, newAdminEmail);
          }}
          className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10"
        >
          <input
            type="text"
            required
            value={newAdminUid}
            onChange={(e) => setNewAdminUid(e.target.value)}
            placeholder="User UID"
            className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
          />
          <input
            type="email"
            required
            value={newAdminEmail}
            onChange={(e) => setNewAdminEmail(e.target.value)}
            placeholder="Verified email address"
            className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
          />
          <button
            type="submit"
            disabled={Boolean(busyUid)}
            className="min-h-[38px] px-3 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Co-Admin</span>
          </button>
        </form>
      </div>

      {/* Member Directory & VIP Status */}
      <div className="bg-[#292929] border border-[#DDAA18]/70 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <Users className="w-4 h-4" />
            <span>Member Accounts & VIP Status</span>
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-white/50 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, UID..."
              className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
            />
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-white/65 py-4 text-center">Loading member directory...</p>
        ) : filteredMembers.length === 0 ? (
          <p className="text-xs text-white/65 py-4 text-center">
            No signed-in member profiles recorded yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {filteredMembers.map((m) => {
              const isCoAdmin =
                adminUidSet.has(m.uid) ||
                m.email.toLowerCase() === APP_CONFIG.adminEmail.toLowerCase();
              return (
                <div
                  key={m.uid}
                  className="bg-[#080808] border border-white/15 rounded-xl p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-white font-extrabold text-xs sm:text-sm">
                          {m.displayName}
                        </span>
                        {m.vipGranted ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold text-[10px] uppercase inline-flex items-center gap-1">
                            <Crown className="w-3 h-3" />
                            VIP Verified
                          </span>
                        ) : null}
                        {isCoAdmin ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#43A842]/20 text-[#42B874] font-extrabold text-[10px] uppercase">
                            Admin
                          </span>
                        ) : null}
                      </div>
                      <p className="text-white/70 text-xs">{m.email || 'No email'}</p>
                      <p className="text-white/45 text-[10px] font-mono">
                        UID: {m.uid} · Last active {new Date(m.updatedAtIso).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyUid === m.uid}
                        onClick={() => void handleToggleVip(m)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer ${
                          m.vipGranted
                            ? 'bg-[#292929] border border-white/25 text-white/80'
                            : 'bg-[#DDAA18] text-[#080808]'
                        }`}
                      >
                        <Crown className="w-3.5 h-3.5" />
                        <span>{m.vipGranted ? 'Revoke VIP' : 'Grant VIP'}</span>
                      </button>

                      {m.email && !isCoAdmin ? (
                        <button
                          type="button"
                          disabled={busyUid === m.uid}
                          onClick={() => void handleAddAdmin(m.uid, m.email)}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Promote Admin</span>
                        </button>
                      ) : isCoAdmin &&
                        m.email.toLowerCase() !== APP_CONFIG.adminEmail.toLowerCase() ? (
                        <button
                          type="button"
                          disabled={busyUid === m.uid}
                          onClick={() => void handleRemoveAdmin(m.uid, m.email)}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          <span>Remove Admin</span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={200}
                      value={noteDrafts[m.uid] ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [m.uid]: e.target.value }))
                      }
                      placeholder="Optional VIP badge note (e.g. VIP Verified Member)"
                      className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-[11px]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
