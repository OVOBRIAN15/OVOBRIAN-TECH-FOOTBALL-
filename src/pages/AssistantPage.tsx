import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bot,
  CheckCircle2,
  History,
  Layers,
  MessageCircle,
  PauseCircle,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
} from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { APP_CONFIG } from '../config/appConfig';
import { UGANDA_BOOKMAKERS } from '../config/ugandaBookmakers';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';
import {
  loadCloudConversations,
  saveCloudConversationTurn,
} from '../services/cloudSyncService';
import { submitCommunicationMessage } from '../services/communicationService';
import { buildAiCustomSlip, fetchMorningBriefing } from '../services/footballApi';
import {
  generateSafeId,
  getGuestConversations,
  saveGuestConversations,
  type LocalAssistantMessage,
  type LocalConversation,
} from '../services/localGuestStore';
import type { BuiltAiSlipResponse, MorningBriefingResponse } from '../types/football';

function cleanAssistantText(raw: string): string {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/```[^\n]*\n?/g, '').replace(/```/g, ''),
    )
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*([*\-_])\1{2,}\s*$/gm, '')
    .replace(/^\s*\*\s+/gm, '- ')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*{2,}|#{2,}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function AssistantPage() {
  const { user, guestId } = useAppAuth();
  const { siteContent, runtimeConfig } = useAppPublicConfig();
  const { replaceSlipWithGenerated, openSlip, setStake } = useBetSlip();
  const [conversations, setConversations] = useState<LocalConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [showSlipTool, setShowSlipTool] = useState(false);
  const [slipBankroll, setSlipBankroll] = useState(50000);
  const [slipTargetOdds, setSlipTargetOdds] = useState(4.5);
  const [slipLegsCount, setSlipLegsCount] = useState(3);
  const [slipBookmaker, setSlipBookmaker] = useState(UGANDA_BOOKMAKERS[0].name);
  const [slipPreference, setSlipPreference] = useState('Balanced high-confidence picks');
  const [slipBuilding, setSlipBuilding] = useState(false);
  const [builtSlip, setBuiltSlip] = useState<BuiltAiSlipResponse | null>(null);

  const [briefingOpen, setBriefingOpen] = useState(false);
  const [briefingBusy, setBriefingBusy] = useState(false);
  const [briefingData, setBriefingData] = useState<MorningBriefingResponse | null>(null);

  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escName, setEscName] = useState(user?.displayName || '');
  const [escEmail, setEscEmail] = useState(user?.email || '');
  const [escNote, setEscNote] = useState('');
  const [escConsent, setEscConsent] = useState(false);
  const [escBusy, setEscBusy] = useState(false);
  const [escResult, setEscResult] = useState<string | null>(null);

  useEffect(() => {
    if (user?.displayName && !escName) setEscName(user.displayName);
    if (user?.email && !escEmail) setEscEmail(user.email);
  }, [user, escName, escEmail]);

  const loadHistory = useCallback(async () => {
    try {
      if (user) {
        const cloud = await loadCloudConversations(user.uid);
        setConversations(cloud);
        setActiveConvId((prev) => (cloud.some((c) => c.id === prev) ? prev : cloud[0]?.id || ''));
      } else {
        const local = getGuestConversations();
        setConversations(local);
        setActiveConvId((prev) => (local.some((c) => c.id === prev) ? prev : local[0]?.id || ''));
      }
    } catch {
      const fallback = getGuestConversations();
      setConversations(fallback);
    }
  }, [user]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConv?.messages.length, sending]);

  const isAssistantPaused = !siteContent.assistantEnabled || !runtimeConfig.assistantEnabled;
  const quickPrompts =
    runtimeConfig.assistantQuickPrompts.length > 0
      ? runtimeConfig.assistantQuickPrompts
      : [
          'Explain Over 1.5 and Over 2.5 goals',
          'How do Winning History WOON and X outcomes work?',
          'What do possession % and shots on target show?',
          'How does optional cloud sync work for guests?',
        ];

  const startNewChat = () => {
    setActiveConvId('');
    setError(null);
    setEscResult(null);
    setShowHistoryDrawer(false);
  };

  const sendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || sending || isAssistantPaused) return;

    setError(null);
    setSending(true);
    if (!textOverride) setInput('');

    const convId = activeConv?.id || generateSafeId('conv');
    const convTitle = activeConv?.title || prompt.slice(0, 60);
    const nowIso = new Date().toISOString();

    const userMsg: LocalAssistantMessage = {
      id: generateSafeId('msg'),
      role: 'user',
      content: prompt,
      createdAt: nowIso,
    };

    const prevMessages = activeConv?.messages ?? [];
    const optimisticMessages = [...prevMessages, userMsg];

    const updateLocalState = (msgs: LocalAssistantMessage[]) => {
      const updatedConv: LocalConversation = {
        id: convId,
        title: convTitle,
        lastMessagePreview: msgs[msgs.length - 1]?.content.slice(0, 200) || '',
        escalated: activeConv?.escalated ?? false,
        createdAt: activeConv?.createdAt || nowIso,
        updatedAt: new Date().toISOString(),
        messages: msgs,
      };
      setConversations((prev) => {
        const others = prev.filter((c) => c.id !== convId);
        const next = [updatedConv, ...others];
        if (!user) saveGuestConversations(next);
        return next;
      });
      setActiveConvId(convId);
    };

    updateLocalState(optimisticMessages);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          history: prevMessages.slice(-10).map((m) => ({
            role: m.role === 'admin' ? 'assistant' : m.role,
            content: m.content,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.reply) {
        throw new Error(data?.error || 'Assistant could not answer right now.');
      }

      const assistantMsg: LocalAssistantMessage = {
        id: generateSafeId('msg'),
        role: 'assistant',
        content: String(data.reply),
        createdAt: new Date().toISOString(),
      };

      const finalMessages = [...optimisticMessages, assistantMsg];
      updateLocalState(finalMessages);

      if (user) {
        try {
          await saveCloudConversationTurn({
            uid: user.uid,
            conversationId: convId,
            title: convTitle,
            newMessages: [userMsg, assistantMsg],
          });
        } catch {
          saveGuestConversations([
            {
              id: convId,
              title: convTitle,
              lastMessagePreview: assistantMsg.content.slice(0, 200),
              escalated: activeConv?.escalated ?? false,
              createdAt: activeConv?.createdAt || nowIso,
              updatedAt: new Date().toISOString(),
              messages: finalMessages,
            },
            ...conversations.filter((c) => c.id !== convId),
          ]);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach assistant service.');
    } finally {
      setSending(false);
    }
  };

  const handleEscalateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!escConsent) return;
    setEscBusy(true);
    setEscResult(null);
    setError(null);

    try {
      const excerpt = (activeConv?.messages ?? [])
        .map((m) => `[${m.role.toUpperCase()}] ${m.content}`)
        .join('\n\n')
        .slice(0, 3800);

      const res = await submitCommunicationMessage({
        user,
        guestId,
        senderName: escName.trim() || `Guest (${guestId.slice(0, 10)})`,
        voluntaryEmail: escEmail.trim(),
        category: 'assistant_escalation',
        subject: activeConv?.title || 'Human Support Request from Assistant',
        message: escNote.trim() || 'User requested human administrator assistance.',
        conversationExcerpt: excerpt,
        consentGiven: true,
      });

      if (user && activeConv) {
        await saveCloudConversationTurn({
          uid: user.uid,
          conversationId: activeConv.id,
          title: activeConv.title,
          escalated: true,
          newMessages: [],
        }).catch(() => {});
      }

      setEscResult(
        res.emailSent
          ? `Request saved (Ref: ${res.recordId}) and sent to ${siteContent.publicAdminContactEmail}.`
          : `Request saved safely in database (Ref: ${res.recordId}). Email notice: ${res.emailError || 'Pending server email configuration.'}`,
      );
      setEscNote('');
      setEscConsent(false);
      setEscalateOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to send request to administrator.');
    } finally {
      setEscBusy(false);
    }
  };

  const handleBuildAiSlip = async (e: FormEvent) => {
    e.preventDefault();
    if (slipBuilding || isAssistantPaused) return;
    setError(null);
    setSlipBuilding(true);
    try {
      const res = await buildAiCustomSlip({
        bankrollUgx: slipBankroll,
        targetOdds: slipTargetOdds,
        legsCount: slipLegsCount,
        bookmaker: slipBookmaker,
        preference: slipPreference,
      });
      setBuiltSlip(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to generate custom UGX slip.');
    } finally {
      setSlipBuilding(false);
    }
  };

  const handleLoadBuiltSlip = () => {
    if (!builtSlip || builtSlip.legs.length === 0) return;
    replaceSlipWithGenerated(
      builtSlip.legs.map((leg) => ({
        key: `${leg.leagueCode}-${leg.matchId}-ai-${leg.tip}`,
        matchId: leg.matchId,
        leagueCode: leg.leagueCode,
        leagueName: leg.leagueName,
        category: 'daily-free-tips',
        categoryLabel: 'AI Smart Slip',
        homeName: leg.homeName,
        awayName: leg.awayName,
        date: leg.date,
        tip: leg.tip,
        odd: leg.odd,
        confidence: leg.confidence,
        marketKind: 'primary',
      })),
    );
    if (builtSlip.recommendedStakeUgx > 0) {
      setStake(builtSlip.recommendedStakeUgx);
    }
    openSlip();
  };

  const handleOpenMorningBriefing = async () => {
    const nextOpen = !briefingOpen;
    setBriefingOpen(nextOpen);
    if (nextOpen && !briefingData && !briefingBusy) {
      setBriefingBusy(true);
      setError(null);
      try {
        const res = await fetchMorningBriefing();
        setBriefingData(res);
      } catch (err: any) {
        setError(err?.message || 'Could not load morning matchday briefing.');
      } finally {
        setBriefingBusy(false);
      }
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeading title="FOOTBALL & APP ASSISTANT" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={startNewChat}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSlipTool((v) => !v)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer border ${
              showSlipTool
                ? 'bg-[#43A842] border-[#43A842] text-white'
                : 'bg-[#292929] border-[#43A842]/70 text-[#43A842]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>AI UGX Slip</span>
          </button>
          <button
            type="button"
            onClick={() => void handleOpenMorningBriefing()}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer border ${
              briefingOpen
                ? 'bg-[#DDAA18] border-[#DDAA18] text-[#080808]'
                : 'bg-[#292929] border-[#DDAA18]/60 text-[#DDAA18]'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>Morning Briefing</span>
          </button>
          <button
            type="button"
            onClick={() => setShowHistoryDrawer((v) => !v)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] font-bold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-4 h-4" />
            <span>History ({conversations.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setEscalateOpen((v) => !v)}
          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#292929] border border-[#42B874] text-[#42B874] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
        >
          <UserCheck className="w-4 h-4" />
          <span>Request Human Reply</span>
        </button>
      </div>

      {showSlipTool ? (
        <div className="bg-[#292929] border-[1.5px] border-[#43A842] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#DDAA18]" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-white">
                AI Custom UGX Slip Builder (Live Fixtures)
              </p>
            </div>
            <span className="text-[10px] font-bold uppercase text-[#43A842]">
              Grounded on Live Model
            </span>
          </div>

          <form onSubmit={handleBuildAiSlip} className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-white/70 block">Bookmaker</span>
              <select
                value={slipBookmaker}
                onChange={(e) => setSlipBookmaker(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs font-semibold"
              >
                {UGANDA_BOOKMAKERS.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.shortName}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-white/70 block">Bankroll (UGX)</span>
              <input
                type="number"
                min={1000}
                step={1000}
                value={slipBankroll}
                onChange={(e) => setSlipBankroll(Math.max(1000, Number(e.target.value) || 50000))}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs font-bold tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-white/70 block">Target Odds</span>
              <input
                type="number"
                min={1.8}
                max={20}
                step={0.5}
                value={slipTargetOdds}
                onChange={(e) => setSlipTargetOdds(Math.max(1.5, Number(e.target.value) || 4.5))}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs font-bold tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-white/70 block">Games</span>
              <select
                value={slipLegsCount}
                onChange={(e) => setSlipLegsCount(Number(e.target.value))}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs font-bold"
              >
                {[2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n} Games
                  </option>
                ))}
              </select>
            </label>
            <div className="col-span-2 sm:col-span-3">
              <input
                type="text"
                value={slipPreference}
                onChange={(e) => setSlipPreference(e.target.value)}
                placeholder="Style (e.g. Safe home wins, BTTS & Over 2.5 mix)"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={slipBuilding || isAssistantPaused}
              className="col-span-2 sm:col-span-1 min-h-[40px] px-3 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase cursor-pointer disabled:opacity-50"
            >
              {slipBuilding ? 'Building...' : 'Build Slip'}
            </button>
          </form>

          {builtSlip ? (
            <div className="bg-[#080808] border border-[#DDAA18]/50 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-[#DDAA18]">{builtSlip.title}</p>
                  <p className="text-[11px] text-white/75">{builtSlip.strategySummary}</p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-xs font-extrabold text-[#43A842]">
                    {builtSlip.combinedOdds.toFixed(2)}x Odds
                  </p>
                  <p className="text-[11px] text-white/75">
                    Stake: {builtSlip.recommendedStakeUgx.toLocaleString()} UGX
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                {builtSlip.legs.map((leg) => (
                  <div
                    key={`${leg.leagueCode}-${leg.matchId}`}
                    className="flex items-center justify-between gap-2 bg-[#161616] rounded-lg px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">
                        {leg.homeName} vs {leg.awayName}
                      </p>
                      <p className="text-[11px] text-[#DDAA18] font-semibold">
                        {leg.tip.replace(/^TIP:\s*/i, '')} · {leg.reason}
                      </p>
                    </div>
                    <span className="shrink-0 font-extrabold text-white tabular-nums">
                      @ {leg.odd}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[10px] text-white/60">{builtSlip.disclaimer}</p>
                <button
                  type="button"
                  onClick={handleLoadBuiltSlip}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#43A842] text-white font-extrabold text-xs uppercase cursor-pointer"
                >
                  Load Into Smart Slip
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {briefingOpen ? (
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18] flex items-center gap-1.5">
              <Sun className="w-4 h-4" />
              <span>Daily Morning Matchday Briefing</span>
            </p>
            <button
              type="button"
              onClick={() => {
                setBriefingBusy(true);
                void fetchMorningBriefing()
                  .then((d) => setBriefingData(d))
                  .catch((e) => setError(e?.message || 'Could not refresh briefing.'))
                  .finally(() => setBriefingBusy(false));
              }}
              className="text-[11px] font-bold text-[#DDAA18] underline cursor-pointer"
            >
              {briefingBusy ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
          {briefingBusy && !briefingData ? (
            <p className="text-xs text-white/75">Preparing today’s live matchday briefing...</p>
          ) : briefingData ? (
            <div className="space-y-2.5 text-xs">
              <p className="font-extrabold text-white text-sm">{briefingData.headline}</p>
              <p className="text-white/85 leading-relaxed">{briefingData.summary}</p>
              {briefingData.topPicks.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {briefingData.topPicks.map((p, idx) => (
                    <div
                      key={`${p.match}-${idx}`}
                      className="bg-[#080808] border border-white/10 rounded-xl p-2.5 space-y-1"
                    >
                      <p className="font-bold text-white truncate">{p.match}</p>
                      <p className="text-[#DDAA18] font-extrabold tabular-nums">
                        {p.tip} @ {p.odd} ({p.confidence}%)
                      </p>
                      <p className="text-[11px] text-white/70">{p.angle}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              {briefingData.riskWatch.length > 0 ? (
                <ul className="space-y-1 text-[11px] text-white/75 list-disc pl-4">
                  {briefingData.riskWatch.map((rw, idx) => (
                    <li key={idx}>{rw}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="bg-[#292929] border border-[#42B874]/60 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Phone className="w-4 h-4 text-[#42B874] shrink-0" />
          <p className="text-xs text-white/90">
            Need quick assistance? Call or WhatsApp{' '}
            <span className="text-[#DDAA18] font-extrabold tabular-nums">
              {APP_CONFIG.supportPhone}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={APP_CONFIG.supportWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#42B874] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </a>
          <a
            href={`tel:${APP_CONFIG.supportPhone}`}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#080808] border border-[#DDAA18]/70 text-[#DDAA18] font-extrabold text-[11px] uppercase inline-flex items-center gap-1"
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Call</span>
          </a>
        </div>
      </div>

      {isAssistantPaused ? (
        <div className="bg-[#292929] border-[1.5px] border-[#FFA81D] rounded-2xl p-4 flex items-center gap-3 text-xs text-white/90">
          <PauseCircle className="w-5 h-5 text-[#FFA81D] shrink-0" />
          <span>
            The AI Assistant is currently paused by the administrator. You can still review past replies or send a support request above.
          </span>
        </div>
      ) : null}

      {showHistoryDrawer ? (
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-3 space-y-2">
          <p className="text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider">
            Saved Conversations ({user ? 'Cloud Synced' : 'Local Device'})
          </p>
          {conversations.length === 0 ? (
            <p className="text-white/70 text-xs">No saved conversations yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setActiveConvId(conv.id);
                    setShowHistoryDrawer(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs transition cursor-pointer ${
                    conv.id === activeConv?.id
                      ? 'bg-[#DDAA18] text-[#080808] font-bold'
                      : 'bg-[#080808] text-white/85 hover:bg-[#181818]'
                  }`}
                >
                  <p className="truncate font-bold">{conv.title}</p>
                  <p className="truncate opacity-75 text-[11px]">
                    {cleanAssistantText(conv.lastMessagePreview)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {escalateOpen ? (
        <form
          onSubmit={handleEscalateSubmit}
          className="bg-[#292929] border-[1.5px] border-[#42B874] rounded-2xl p-4 space-y-3"
        >
          <p className="text-[#42B874] font-extrabold text-xs uppercase tracking-wider">
            Send Conversation to Human Administrator ({siteContent.publicAdminContactEmail})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={escName}
              onChange={(e) => setEscName(e.target.value)}
              placeholder={`Name (or Guest ${guestId.slice(0, 8)})`}
              className="min-h-[42px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
            />
            <input
              type="email"
              value={escEmail}
              onChange={(e) => setEscEmail(e.target.value)}
              placeholder="Your email for direct admin reply (optional)"
              className="min-h-[42px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
            />
          </div>
          <textarea
            rows={2}
            required
            value={escNote}
            onChange={(e) => setEscNote(e.target.value)}
            placeholder="Describe what you need human assistance with..."
            className="w-full px-3 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
          />
          <label className="flex items-start gap-2 text-xs text-white/85 cursor-pointer">
            <input
              type="checkbox"
              checked={escConsent}
              onChange={(e) => setEscConsent(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#DDAA18]"
            />
            <span>
              I consent to sharing this conversation and contact info with the
              administrator for support.
            </span>
          </label>
          <button
            type="submit"
            disabled={escBusy || !escConsent}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#42B874] text-white font-extrabold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
          >
            {escBusy ? 'Sending...' : 'Send to Administrator'}
          </button>
        </form>
      ) : null}

      {escResult ? (
        <div className="bg-[#080808] border border-[#42B874] rounded-xl p-3 text-xs text-[#42B874] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{escResult}</span>
        </div>
      ) : null}

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-4">
        {!activeConv || activeConv.messages.length === 0 ? (
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
                <Bot className="w-6 h-6 text-[#080808]" />
              </div>
              <div>
                <p className="text-[#DDAA18] font-extrabold text-sm">
                  {siteContent.assistantTitle}
                </p>
                <p className="text-white/75 text-xs">
                  {siteContent.assistantSubtitle}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isAssistantPaused}
                  onClick={() => void sendMessage(q)}
                  className="text-left p-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 hover:border-[#DDAA18] text-xs text-white/90 font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {activeConv.messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isHumanAdmin = msg.role === 'admin';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[#DDAA18] text-[#080808] font-semibold'
                        : isHumanAdmin
                          ? 'bg-[#080808] text-white font-bold border-[1.5px] border-[#42B874]'
                          : 'bg-[#080808] text-white font-bold border border-[#DDAA18]/40'
                    }`}
                  >
                    {isHumanAdmin ? (
                      <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#42B874] mb-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Administrator</span>
                      </div>
                    ) : null}
                    {isUser ? msg.content : cleanAssistantText(msg.content)}
                  </div>
                </div>
              );
            })}
            {sending ? (
              <div className="flex justify-start" role="status" aria-live="polite">
                <div className="bg-[#080808] text-white font-bold border border-[#DDAA18]/40 rounded-2xl px-3.5 py-2.5 inline-flex items-center gap-2.5 text-xs sm:text-sm">
                  <Bot className="w-4 h-4 text-[#DDAA18] shrink-0" />
                  <span>Typing</span>
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#DDAA18] animate-bounce [animation-delay:0ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#DDAA18] animate-bounce [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#DDAA18] animate-bounce [animation-delay:300ms]" />
                  </span>
                </div>
              </div>
            ) : null}
            <div ref={messagesEndRef} />
          </div>
        )}

        {error ? (
          <p className="text-xs text-red-300 bg-red-950/60 border border-red-500/60 rounded-xl p-3">
            {error}
          </p>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 pt-2 border-t border-white/10"
        >
          <input
            type="text"
            disabled={isAssistantPaused}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isAssistantPaused
                ? 'Assistant is temporarily paused by administrator'
                : 'Ask about football stats, rules, or app features...'
            }
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18] disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={sending || !input.trim() || isAssistantPaused}
            aria-label="Send message"
            className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold inline-flex items-center justify-center hover:brightness-110 transition cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
