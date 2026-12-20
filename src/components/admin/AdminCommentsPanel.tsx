import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  MessageSquare,
  Pin,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  adminUpdatePublicComment,
  deletePublicComment,
  loadAllPublicCommentsForAdmin,
  type PublicCommentRecord,
  type PublicCommentTopic,
} from '../../services/cloudSyncService';

interface AdminCommentsPanelProps {
  onCountChange?: (count: number) => void;
}

export function AdminCommentsPanel({ onCountChange }: AdminCommentsPanelProps) {
  const [comments, setComments] = useState<PublicCommentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'visible' | 'hidden' | 'unreplied'>('all');

  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        authorName: string;
        topic: PublicCommentTopic;
        content: string;
        adminReply: string;
        pinned: boolean;
        hidden: boolean;
      }
    >
  >({});

  const loadComments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await loadAllPublicCommentsForAdmin();
      setComments(list);
      onCountChange?.(list.length);
      const nextDrafts: typeof drafts = {};
      for (const c of list) {
        nextDrafts[c.id] = {
          authorName: c.authorName,
          topic: c.topic,
          content: c.content,
          adminReply: c.adminReply || '',
          pinned: c.pinned,
          hidden: c.hidden,
        };
      }
      setDrafts(nextDrafts);
    } catch (err: any) {
      setError(err?.message || 'Could not load public comments.');
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const handleSaveComment = async (
    c: PublicCommentRecord,
    overrides?: Partial<{ pinned: boolean; hidden: boolean }>,
  ) => {
    const d = drafts[c.id] || {
      authorName: c.authorName,
      topic: c.topic,
      content: c.content,
      adminReply: c.adminReply,
      pinned: c.pinned,
      hidden: c.hidden,
    };
    setBusyId(c.id);
    setError(null);
    setNotice(null);
    try {
      await adminUpdatePublicComment({
        id: c.id,
        authorName: d.authorName,
        topic: d.topic,
        content: d.content,
        adminReply: d.adminReply,
        adminRepliedBy: 'Administrator',
        pinned: overrides?.pinned !== undefined ? overrides.pinned : d.pinned,
        hidden: overrides?.hidden !== undefined ? overrides.hidden : d.hidden,
      });
      setNotice('Saved comment updates and administrator reply.');
      await loadComments();
    } catch (err: any) {
      setError(err?.message || 'Could not update comment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteComment = async (id: string) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await deletePublicComment(id);
      setNotice('Comment deleted.');
      await loadComments();
    } catch (err: any) {
      setError(err?.message || 'Could not delete comment.');
    } finally {
      setBusyId(null);
    }
  };

  const filteredComments = comments.filter((c) => {
    if (filter === 'visible' && c.hidden) return false;
    if (filter === 'hidden' && !c.hidden) return false;
    if (filter === 'unreplied' && c.adminReply.trim().length > 0) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#DDAA18]" />
          <span className="text-xs font-extrabold text-[#DDAA18] uppercase">
            Public Comments Moderation ({comments.length})
          </span>
          <select
            aria-label="Filter public comments"
            value={filter}
            onChange={(e) => setFilter(e.target.value as any)}
            className="min-h-[36px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs font-bold"
          >
            <option value="all">All Comments</option>
            <option value="unreplied">Needs Admin Reply</option>
            <option value="visible">Visible</option>
            <option value="hidden">Hidden</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => void loadComments()}
          className="min-h-[36px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-[#DDAA18] text-xs font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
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

      {loading ? (
        <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-2xl p-5 text-center text-xs text-white/70">
          Loading community comments...
        </div>
      ) : filteredComments.length === 0 ? (
        <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-2xl p-5 text-center text-xs text-white/70">
          No community comments found in this filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredComments.map((c) => {
            const d = drafts[c.id] || {
              authorName: c.authorName,
              topic: c.topic,
              content: c.content,
              adminReply: c.adminReply,
              pinned: c.pinned,
              hidden: c.hidden,
            };
            const busy = busyId === c.id;

            return (
              <div
                key={c.id}
                className={`bg-[#292929] border-[1.5px] rounded-2xl p-4 space-y-3 ${
                  c.hidden
                    ? 'border-white/20 opacity-75'
                    : c.pinned
                      ? 'border-[#FFA81D]'
                      : 'border-[#DDAA18]/75'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold uppercase">
                      {c.topic}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#080808] text-white/80 border border-white/15 font-bold uppercase">
                      {c.authorType}
                    </span>
                    {c.pinned ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#FFA81D] text-[#080808] font-extrabold uppercase">
                        Pinned
                      </span>
                    ) : null}
                    {c.hidden ? (
                      <span className="px-2 py-0.5 rounded-full bg-red-950 text-red-200 font-extrabold uppercase">
                        Hidden
                      </span>
                    ) : null}
                  </div>
                  <span className="text-white/60">{new Date(c.createdAtIso).toLocaleString()}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                      Author Display Name
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={d.authorName}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [c.id]: { ...d, authorName: e.target.value },
                        }))
                      }
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#080808] border border-white/20 text-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                      Topic
                    </label>
                    <select
                      value={d.topic}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [c.id]: { ...d, topic: e.target.value as PublicCommentTopic },
                        }))
                      }
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#080808] border border-white/20 text-white text-xs font-bold"
                    >
                      <option value="general">General</option>
                      <option value="tips">Tips Discussion</option>
                      <option value="match">Match Analysis</option>
                      <option value="app">App Feedback</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                    Comment Content
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    value={d.content}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [c.id]: { ...d, content: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#080808] border border-white/20 text-white text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-[#42B874] mb-0.5">
                    Official Administrator Reply (Visible Publicly Under Comment)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={2000}
                    value={d.adminReply}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [c.id]: { ...d, adminReply: e.target.value },
                      }))
                    }
                    placeholder="Write an official administrator reply..."
                    className="w-full px-2.5 py-2 rounded-lg bg-[#080808] border border-[#42B874]/45 text-white text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveComment(c, { pinned: !d.pinned })}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer ${
                        d.pinned
                          ? 'bg-[#FFA81D] text-[#080808]'
                          : 'bg-[#080808] border border-white/25 text-white/85'
                      }`}
                    >
                      <Pin className="w-3 h-3" />
                      <span>{d.pinned ? 'Unpin' : 'Pin'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveComment(c, { hidden: !d.hidden })}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#080808] border border-white/25 text-white/85 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      {d.hidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      <span>{d.hidden ? 'Unhide' : 'Hide'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteComment(c.id)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveComment(c)}
                    className="min-h-[34px] px-3.5 py-1 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save & Reply</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
