import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  ExternalLink,
  MessageCircle,
  Play,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Tv,
  User,
} from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { useAppAuth } from '../context/AppAuthContext';
import {
  deleteMatchChatMessage,
  sanitizeChatRoomId,
  sendMatchChatMessage,
  subscribeMatchChatMessages,
} from '../services/cloudSyncService';
import { fetchLiveTracker, fetchMatchCenter } from '../services/footballApi';
import type {
  FootballMatch,
  LiveTrackedMatch,
  MatchCenterPayload,
  MatchChatMessage,
} from '../types/football';

interface MatchCenterPageProps {
  refreshToken: number;
  initialTarget?: { leagueCode: string; eventId: string } | null;
  onOpenStats: (match: FootballMatch) => void;
}

type RoomTab = 'feed' | 'highlights' | 'watch' | 'chat';

const GUEST_NAME_KEY = 'ovobrian_match_chat_name_v1';

const COMMUNITY_ROOMS: Array<{ id: string; label: string; subtitle: string }> = [
  { id: 'matchday-lounge', label: 'All Fans Lounge', subtitle: 'Global matchday chat' },
  { id: 'uganda-cranes', label: 'Uganda Cranes', subtitle: 'National team supporters' },
  { id: 'upl-vipers-kcca', label: 'Vipers & KCCA (UPL)', subtitle: 'StarTimes Uganda PL derby' },
  { id: 'club-arsenal', label: 'Arsenal UG', subtitle: 'Gunners Uganda thread' },
  { id: 'club-man-utd', label: 'Man Utd UG', subtitle: 'Red Devils fan room' },
  { id: 'club-liverpool', label: 'Liverpool UG', subtitle: 'Kopites matchday chat' },
  { id: 'club-chelsea', label: 'Chelsea UG', subtitle: 'Blues supporters room' },
  { id: 'club-barcelona', label: 'Barcelona UG', subtitle: 'Culers matchday chat' },
];

const UGANDA_LOCAL_HUBS: Array<{ name: string; region: string; url: string; tag: string }> = [
  { name: 'FUFA Official (Uganda Cranes)', region: 'Uganda Football', url: 'https://www.fufa.co.ug', tag: 'Official' },
  { name: 'StarTimes Uganda Premier League', region: 'Vipers, KCCA, SC Villa & UPL', url: 'https://upl.co.ug', tag: 'Official' },
  { name: 'Sanyuka TV / NBS Sport', region: 'Uganda Local TV Coverage', url: 'https://nbssport.co.ug', tag: 'Local TV' },
];

function formatClockLabel(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDateChip(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function getStoredGuestName(): string {
  try {
    return localStorage.getItem(GUEST_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function MatchCenterPage({
  refreshToken,
  initialTarget,
  onOpenStats,
}: MatchCenterPageProps) {
  const { user, isAdmin } = useAppAuth();

  const [matchesList, setMatchesList] = useState<LiveTrackedMatch[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [selectedRef, setSelectedRef] = useState<{ leagueCode: string; eventId: string } | null>(
    initialTarget ?? null,
  );
  const [payload, setPayload] = useState<MatchCenterPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [tab, setTab] = useState<RoomTab>('feed');
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Fan chat state (backed by live Firestore onSnapshot)
  const [chatScope, setChatScope] = useState<'match' | 'community'>('match');
  const [selectedCommunityRoom, setSelectedCommunityRoom] = useState<string>('matchday-lounge');
  const [chatMessages, setChatMessages] = useState<MatchChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [guestName, setGuestName] = useState<string>(() => getStoredGuestName());
  const [sendingMsg, setSendingMsg] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialTarget) {
      setSelectedRef(initialTarget);
    }
  }, [initialTarget]);

  const loadMatchesPool = useCallback((signal?: AbortSignal) => {
    setListLoading(true);
    fetchLiveTracker('all', signal)
      .then((res) => {
        const combined = [
          ...res.liveMatches,
          ...res.upcomingToday,
          ...res.recentlyFinished,
        ];
        // Dedupe by league+id
        const seen = new Set<string>();
        const unique: LiveTrackedMatch[] = [];
        for (const m of combined) {
          const k = `${m.leagueCode}-${m.id}`;
          if (seen.has(k)) continue;
          seen.add(k);
          unique.push(m);
        }
        setMatchesList(unique);
        setSelectedRef((prev) => {
          if (prev) return prev;
          if (unique.length > 0) {
            return { leagueCode: unique[0].leagueCode, eventId: unique[0].id };
          }
          return null;
        });
      })
      .catch(() => {
        setMatchesList([]);
      })
      .finally(() => {
        if (!signal?.aborted) setListLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadMatchesPool(controller.signal);
    return () => controller.abort();
  }, [loadMatchesPool, refreshToken]);

  const loadDetail = useCallback(
    (ref: { leagueCode: string; eventId: string }, signal?: AbortSignal, silent = false) => {
      if (!silent) setDetailLoading(true);
      setDetailError(null);
      fetchMatchCenter(ref.leagueCode, ref.eventId, signal)
        .then((res) => {
          setPayload(res);
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          if (!silent) {
            setPayload(null);
            setDetailError(err?.message || 'Unable to load Live Match Center details.');
          }
        })
        .finally(() => {
          if (!signal?.aborted && !silent) setDetailLoading(false);
        });
    },
    [],
  );

  useEffect(() => {
    if (!selectedRef) return;
    const controller = new AbortController();
    loadDetail(selectedRef, controller.signal, false);
    return () => controller.abort();
  }, [selectedRef, loadDetail, refreshToken]);

  const isSelectedLive = payload?.match?.status?.state === 'in';

  useEffect(() => {
    if (!autoRefresh || !selectedRef || !isSelectedLive) return;
    const timer = window.setInterval(() => {
      loadDetail(selectedRef, undefined, true);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, selectedRef, isSelectedLive, loadDetail]);

  const activeRoomId = useMemo(() => {
    if (chatScope === 'community' || !selectedRef) {
      return sanitizeChatRoomId(selectedCommunityRoom);
    }
    return sanitizeChatRoomId(`${selectedRef.leagueCode}_${selectedRef.eventId}`);
  }, [chatScope, selectedRef, selectedCommunityRoom]);

  const activeCommunityMeta = useMemo(
    () => COMMUNITY_ROOMS.find((r) => r.id === selectedCommunityRoom) ?? COMMUNITY_ROOMS[0],
    [selectedCommunityRoom],
  );

  useEffect(() => {
    setChatLoading(true);
    setChatError(null);
    const unsub = subscribeMatchChatMessages(
      activeRoomId,
      (msgs) => {
        setChatMessages(msgs);
        setChatLoading(false);
      },
      (err: any) => {
        setChatLoading(false);
        setChatError(err?.message || 'Live chat is temporarily unavailable.');
      },
    );
    return () => unsub();
  }, [activeRoomId]);

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, tab]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || sendingMsg) return;

    const effectiveName = user
      ? user.displayName || user.email?.split('@')[0] || 'Member'
      : guestName.trim() || 'Guest Fan';

    if (!user && guestName.trim()) {
      try {
        localStorage.setItem(GUEST_NAME_KEY, guestName.trim().slice(0, 40));
      } catch {
        // Ignore storage error
      }
    }

    setSendingMsg(true);
    setChatError(null);
    try {
      await sendMatchChatMessage({
        roomId: activeRoomId,
        uid: user?.uid ?? null,
        authorName: effectiveName,
        isAdminSender: isAdmin,
        text: trimmed,
      });
      setChatInput('');
    } catch (err: any) {
      setChatError(err?.message || 'Could not send message. Please try again.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    try {
      await deleteMatchChatMessage(msgId);
    } catch (err: any) {
      setChatError(err?.message || 'Could not delete message.');
    }
  };

  const liveCount = useMemo(
    () => matchesList.filter((m) => m.status?.state === 'in').length,
    [matchesList],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading title="LIVE MATCH CENTER" />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold border inline-flex items-center gap-1.5 cursor-pointer ${
              autoRefresh
                ? 'bg-[#43A842]/20 border-[#43A842]/70 text-[#72E171]'
                : 'bg-[#292929] border-white/15 text-white/65'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            {autoRefresh ? 'Auto-Sync ON' : 'Auto-Sync OFF'}
          </button>
          <button
            type="button"
            onClick={() => {
              loadMatchesPool();
              if (selectedRef) loadDetail(selectedRef);
            }}
            className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Match Picker Strip */}
      {listLoading && matchesList.length === 0 ? (
        <LoadingState label="Finding live & today's matches..." />
      ) : matchesList.length > 0 ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-white/65 px-0.5">
            <span>
              Select a match room ({liveCount} live now · {matchesList.length} total today)
            </span>
          </div>
          <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-1">
            {matchesList.slice(0, 18).map((m) => {
              const isSelected =
                selectedRef?.leagueCode === m.leagueCode && selectedRef?.eventId === m.id;
              const isLive = m.status?.state === 'in';
              return (
                <button
                  key={`${m.leagueCode}-${m.id}`}
                  type="button"
                  onClick={() => {
                    setSelectedRef({ leagueCode: m.leagueCode, eventId: m.id });
                    setChatScope('match');
                  }}
                  className={`shrink-0 w-[195px] p-2.5 rounded-xl border-[1.5px] text-left transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                      : 'bg-[#292929] text-white border-white/15 hover:border-[#DDAA18]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[9px] font-extrabold uppercase mb-1">
                    <span className="truncate">{m.leagueName}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full shrink-0 ${
                        isLive
                          ? isSelected
                            ? 'bg-red-700 text-white'
                            : 'bg-red-600 text-white'
                          : isSelected
                            ? 'bg-[#080808] text-[#DDAA18]'
                            : 'bg-[#080808] text-white/70'
                      }`}
                    >
                      {isLive ? m.status.shortDetail || 'LIVE' : m.status.state === 'post' ? 'FT' : formatClockLabel(m.date)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-extrabold gap-2">
                    <span className="truncate">{m.home.team.shortName || m.home.team.name}</span>
                    <span className="tabular-nums shrink-0">
                      {m.status.state === 'pre' ? '-' : m.home.score}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-extrabold gap-2 mt-0.5">
                    <span className="truncate">{m.away.team.shortName || m.away.team.name}</span>
                    <span className="tabular-nums shrink-0">
                      {m.status.state === 'pre' ? '-' : m.away.score}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 text-center space-y-2">
          <p className="text-sm font-bold text-white">No live matches right now</p>
          <p className="text-xs text-white/65">
            You can still join the Matchday Fan Chat lounge or browse official highlight channels below.
          </p>
        </div>
      )}

      {/* Selected Match Scoreboard */}
      {detailLoading ? (
        <LoadingState label="Opening live match center..." />
      ) : detailError ? (
        <ErrorState
          message={detailError}
          onRetry={() => selectedRef && loadDetail(selectedRef)}
        />
      ) : payload ? (
        <section className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
            <span className="text-[#DDAA18] uppercase tracking-wider truncate">
              {payload.match.leagueName}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                payload.match.status.state === 'in'
                  ? 'bg-red-600 text-white animate-pulse'
                  : payload.match.status.state === 'post'
                    ? 'bg-[#080808] text-white/80'
                    : 'bg-[#080808] text-[#DDAA18]'
              }`}
            >
              {payload.match.status.state === 'in'
                ? `LIVE · ${payload.match.status.shortDetail || 'In Play'}`
                : payload.match.status.state === 'post'
                  ? 'Full Time'
                  : formatDateChip(payload.match.date)}
            </span>
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-1">
            <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
              <TeamLogo
                src={payload.match.home.team.logo}
                alt={payload.match.home.team.name}
                sizeClass="w-11 h-11"
              />
              <p className="text-xs sm:text-sm font-extrabold text-white leading-tight line-clamp-2">
                {payload.match.home.team.shortName || payload.match.home.team.name}
              </p>
            </div>

            <div className="text-center px-2">
              <p className="text-3xl sm:text-4xl font-black text-white tabular-nums tracking-tight">
                {payload.match.status.state === 'pre'
                  ? 'VS'
                  : `${payload.match.home.score} - ${payload.match.away.score}`}
              </p>
              {payload.match.venue ? (
                <p className="text-[10px] text-white/50 mt-1 max-w-[140px] truncate">
                  {payload.match.venue}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
              <TeamLogo
                src={payload.match.away.team.logo}
                alt={payload.match.away.team.name}
                sizeClass="w-11 h-11"
              />
              <p className="text-xs sm:text-sm font-extrabold text-white leading-tight line-clamp-2">
                {payload.match.away.team.shortName || payload.match.away.team.name}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2 text-[11px]">
              <span className="px-2.5 py-1 rounded-lg bg-[#43A842]/20 border border-[#43A842]/60 text-[#72E171] font-extrabold">
                {payload.match.prediction.tip} @ {payload.match.prediction.odd}
              </span>
              {payload.match.prediction.confidence ? (
                <span className="text-white/65 font-bold tabular-nums">
                  {Math.round(payload.match.prediction.confidence)}% conf
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onOpenStats(payload.match)}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#080808] border border-[#DDAA18]/60 text-[#DDAA18] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer hover:bg-[#141414]"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Full Analysis
            </button>
          </div>
        </section>
      ) : null}

      {/* Room Tabs */}
      <div className="grid grid-cols-4 gap-1.5 bg-[#292929] p-1 rounded-2xl border border-[#DDAA18]/40">
        {(
          [
            { id: 'feed', label: 'Live Feed', icon: Activity },
            { id: 'highlights', label: 'Highlights', icon: Play },
            { id: 'watch', label: 'Watch Legal', icon: Tv },
            { id: 'chat', label: 'Fan Chat', icon: MessageCircle },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[42px] px-2 py-1.5 rounded-xl text-[11px] font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1 transition cursor-pointer ${
                active
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'text-white/75 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: LIVE FEED & COMMENTARY */}
      {tab === 'feed' ? (
        !payload ? (
          <EmptyState
            title="Select a Match"
            message="Choose any live, upcoming, or finished fixture above to follow real-time commentary and match stats."
            actionLabel="Open Fan Chat Lounge"
            onAction={() => {
              setChatScope('community');
              setTab('chat');
            }}
          />
        ) : (
          <div className="space-y-4">
            {payload.stats.length > 0 ? (
              <section className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  Live Match Stats
                </h3>
                <div className="space-y-2">
                  {payload.stats.map((row) => {
                    const hNum = parseFloat(row.homeValue) || 0;
                    const aNum = parseFloat(row.awayValue) || 0;
                    const total = hNum + aNum || 1;
                    const hPct = Math.round((hNum / total) * 100);
                    return (
                      <div key={row.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                          <span className="text-white">{row.homeValue}</span>
                          <span className="text-white/60 text-[11px]">{row.label}</span>
                          <span className="text-white">{row.awayValue}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden flex">
                          <div
                            className="bg-[#DDAA18] h-full"
                            style={{ width: `${hPct}%` }}
                          />
                          <div
                            className="bg-[#43A842] h-full"
                            style={{ width: `${100 - hPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {payload.keyEvents.length > 0 ? (
              <section className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  Key Match Events
                </h3>
                <div className="space-y-2">
                  {payload.keyEvents.slice(0, 15).map((ev, i) => (
                    <div
                      key={`${ev.id}-${i}`}
                      className={`p-2.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                        ev.scoringPlay
                          ? 'bg-[#43A842]/15 border-[#43A842]/60 text-white'
                          : 'bg-[#141414] border-white/10 text-white/85'
                      }`}
                    >
                      <span className="px-1.5 py-0.5 rounded bg-[#080808] text-[#DDAA18] font-extrabold text-[10px] tabular-nums shrink-0">
                        {ev.clock || '—'}
                      </span>
                      <div className="min-w-0">
                        <p className="font-extrabold text-[11px] uppercase text-[#DDAA18]/90">
                          {ev.scoringPlay ? 'GOAL!' : ev.type}
                        </p>
                        <p className="mt-0.5 leading-snug">{ev.text || ev.shortText}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  Minute-by-Minute Commentary
                </h3>
                <span className="text-[10px] font-bold text-white/50">
                  {payload.commentary.length} updates
                </span>
              </div>
              {payload.commentary.length === 0 ? (
                <p className="text-xs text-white/60 py-3">
                  Live text commentary appears here once kickoff begins.
                </p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {payload.commentary.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-[#141414] border border-white/10 flex items-start gap-2.5 text-xs"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-[#080808] text-[#DDAA18] font-extrabold text-[10px] tabular-nums shrink-0 min-w-[36px] text-center">
                        {item.clock || '•'}
                      </span>
                      <p className="text-white/85 leading-snug">{item.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )
      ) : null}

      {/* TAB 2: OFFICIAL HIGHLIGHTS */}
      {tab === 'highlights' ? (
        <div className="space-y-4">
          {payload && payload.videos.length > 0 ? (
            <section className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                Official Match Clips
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {payload.videos.map((clip) => (
                  <a
                    key={clip.id}
                    href={clip.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-3 rounded-xl bg-[#141414] border border-white/10 hover:border-[#DDAA18] flex items-center justify-between gap-2.5 transition"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white line-clamp-2">{clip.headline}</p>
                      {clip.duration ? (
                        <p className="text-[10px] text-[#DDAA18] font-bold mt-1">{clip.duration}</p>
                      ) : null}
                    </div>
                    <Play className="w-4 h-4 text-[#DDAA18] shrink-0" />
                  </a>
                ))}
              </div>
            </section>
          ) : null}

          <section className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
              Official YouTube Highlight Channels
            </h3>
            <p className="text-xs text-white/65">
              Watch free official match highlights and goals published by verified leagues and broadcasters.
            </p>
            <div className="space-y-2">
              {(
                payload?.officialHighlights ?? [
                  {
                    label: 'Premier League Official Highlights',
                    channelName: 'Premier League Official',
                    url: 'https://www.youtube.com/@premierleague',
                    kind: 'league' as const,
                  },
                  {
                    label: 'UEFA Official Highlights',
                    channelName: 'UEFA Official',
                    url: 'https://www.youtube.com/@UEFA',
                    kind: 'league' as const,
                  },
                  {
                    label: 'LALIGA Official Highlights',
                    channelName: 'LALIGA EA SPORTS',
                    url: 'https://www.youtube.com/@LaLiga',
                    kind: 'league' as const,
                  },
                  {
                    label: 'Serie A Official Highlights',
                    channelName: 'Serie A Official',
                    url: 'https://www.youtube.com/@seriea',
                    kind: 'league' as const,
                  },
                ]
              ).map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full p-3 rounded-xl bg-[#141414] border border-white/10 hover:border-[#DDAA18] flex items-center justify-between gap-3 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-red-600/20 border border-red-500/50 flex items-center justify-center shrink-0">
                      <Play className="w-4 h-4 text-red-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">{link.label}</p>
                      <p className="text-[10px] text-white/55 truncate">{link.channelName}</p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#DDAA18] shrink-0" />
                </a>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 3: WHERE TO WATCH (LEGAL BROADCASTERS) */}
      {tab === 'watch' ? (
        <div className="space-y-4">
          <div className="bg-[#292929] border border-[#43A842]/60 rounded-2xl p-3.5 flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#43A842] shrink-0 mt-0.5" />
            <p className="text-xs text-white/80 leading-relaxed">
              We only list <strong>official, licensed broadcasters</strong> and free-to-air platforms so you watch safely without broken links, malware pop-ups, or copyright issues.
            </p>
          </div>

          {payload && payload.broadcasts.length > 0 ? (
            <section className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                TV &amp; Streaming Listed for This Match
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {payload.broadcasts.map((b, i) => (
                  <div
                    key={`${b.name}-${i}`}
                    className="p-3 rounded-xl bg-[#141414] border border-white/10"
                  >
                    <p className="text-xs font-extrabold text-white">{b.name}</p>
                    <p className="text-[10px] text-[#DDAA18] font-bold mt-0.5">
                      {b.type} · {b.region}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
              Uganda, Africa &amp; International Broadcasters
            </h3>
            <div className="space-y-2">
              {(
                payload?.legalBroadcasters ?? [
                  {
                    name: 'SuperSport (DStv)',
                    region: 'Uganda & Africa',
                    type: 'TV' as const,
                    url: 'https://supersport.com',
                  },
                  {
                    name: 'StarTimes ON / World Football',
                    region: 'Uganda & Africa',
                    type: 'Streaming' as const,
                    url: 'https://www.startimestv.com',
                  },
                  {
                    name: 'FIFA+ (Free Live Football)',
                    region: 'Global',
                    type: 'Free-to-Air' as const,
                    url: 'https://www.plus.fifa.com',
                  },
                ]
              ).map((b) => (
                <a
                  key={b.url}
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-[#141414] border border-white/10 hover:border-[#DDAA18] flex items-center justify-between gap-3 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-xs font-extrabold text-white">{b.name}</p>
                      <span
                        className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full uppercase ${
                          b.type === 'Free-to-Air'
                            ? 'bg-[#43A842]/25 text-[#72E171]'
                            : 'bg-[#DDAA18]/20 text-[#DDAA18]'
                        }`}
                      >
                        {b.type}
                      </span>
                    </div>
                    <p className="text-[10px] text-white/55 mt-0.5">{b.region}</p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#DDAA18] shrink-0" />
                </a>
              ))}
            </div>
          </section>

          <section className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
              Uganda Local Leagues &amp; Official Hubs
            </h3>
            <div className="space-y-2">
              {UGANDA_LOCAL_HUBS.map((hub) => (
                <a
                  key={hub.url}
                  href={hub.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-[#141414] border border-white/10 hover:border-[#DDAA18] flex items-center justify-between gap-3 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-xs font-extrabold text-white">{hub.name}</p>
                      <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full uppercase bg-[#43A842]/25 text-[#72E171]">
                        {hub.tag}
                      </span>
                    </div>
                    <p className="text-[10px] text-white/55 mt-0.5">{hub.region}</p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#DDAA18] shrink-0" />
                </a>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 4: REAL-TIME FAN CHAT (FIRESTORE) */}
      {tab === 'chat' ? (
        <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/65 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18] flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4" />
              Live Fan Chat
            </h3>
            <div className="flex items-center gap-1 bg-[#141414] p-0.5 rounded-lg">
              {selectedRef ? (
                <button
                  type="button"
                  onClick={() => setChatScope('match')}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold cursor-pointer ${
                    chatScope === 'match'
                      ? 'bg-[#DDAA18] text-[#080808]'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  This Match
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setChatScope('community')}
                className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold cursor-pointer ${
                  chatScope === 'community' || !selectedRef
                    ? 'bg-[#DDAA18] text-[#080808]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                Fan &amp; Derby Rooms
              </button>
            </div>
          </div>

          {chatScope === 'community' || !selectedRef ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {COMMUNITY_ROOMS.map((room) => {
                  const active = selectedCommunityRoom === room.id;
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => setSelectedCommunityRoom(room.id)}
                      className={`shrink-0 min-h-[34px] px-3 py-1 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                        active
                          ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                          : 'bg-[#141414] text-white/80 border-white/15 hover:border-[#DDAA18]/60'
                      }`}
                    >
                      {room.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-white/55 px-0.5">
                Room: <strong className="text-[#DDAA18]">{activeCommunityMeta.label}</strong> — {activeCommunityMeta.subtitle}
              </p>
            </div>
          ) : null}

          {chatError ? (
            <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-400/50 text-xs text-red-200">
              {chatError}
            </div>
          ) : null}

          <div className="bg-[#141414] border border-white/10 rounded-xl p-3 max-h-[340px] min-h-[180px] overflow-y-auto space-y-2.5">
            {chatLoading ? (
              <p className="text-xs text-white/50 text-center py-8">Connecting to live chat...</p>
            ) : chatMessages.length === 0 ? (
              <p className="text-xs text-white/55 text-center py-8">
                No messages yet in this room. Say hello or share your score prediction!
              </p>
            ) : (
              chatMessages.map((msg) => {
                const isMine = Boolean(user && msg.authorUid === user.uid);
                const canDelete = isAdmin || isMine;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-2.5 text-xs space-y-1 border ${
                      isMine
                        ? 'bg-[#DDAA18]/15 border-[#DDAA18]/45 ml-6'
                        : 'bg-[#292929] border-white/10 mr-4'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <User className="w-3 h-3 text-[#DDAA18] shrink-0" />
                        <span className="font-extrabold text-white truncate">
                          {msg.authorName}
                        </span>
                        {msg.isVip ? (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-[#DDAA18] text-[#080808] uppercase shrink-0">
                            MOD
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-white/45 tabular-nums">
                          {formatClockLabel(msg.createdAtIso)}
                        </span>
                        {canDelete ? (
                          <button
                            type="button"
                            aria-label="Delete message"
                            onClick={() => void handleDeleteMsg(msg.id)}
                            className="text-white/40 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-white/90 leading-snug break-words">{msg.text}</p>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="space-y-2">
            {!user ? (
              <input
                type="text"
                maxLength={40}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Your nickname (optional, e.g. BrianUG)"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#141414] border border-white/15 text-xs text-white focus:outline-none focus:border-[#DDAA18]"
              />
            ) : null}
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={360}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Write a message to fans..."
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#141414] border border-white/15 text-sm text-white focus:outline-none focus:border-[#DDAA18]"
              />
              <button
                type="submit"
                disabled={sendingMsg || !chatInput.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}
