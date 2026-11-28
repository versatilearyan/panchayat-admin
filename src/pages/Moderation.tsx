/**
 * Chat moderation, live from the backend (/api/v1/admin/moderation).
 *
 * An admin-managed banned-word list: any chat message (private or in a room) that uses one is flagged
 * here for review — never blocked, so nobody's conversation breaks. Also a manual image review queue
 * (recent Moments photos/video) since there's no automated NSFW scan (that needs a paid third-party API).
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ImageIcon, ListChecks, Plus, X } from "lucide-react";
import { useAdmin } from "../context";
import { apiBlobUrl, apiRequest } from "../lib/api";
import { Badge, Button, Card, Chips, Empty, ErrorNote, Loading, PageHeader } from "../components/ui";

type BannedWord = { id: number; word: string; createdAt: string };
type Violation = {
  id: number;
  userId: string;
  userName: string;
  userPublicId?: number;
  source: "PRIVATE_CHAT" | "ROOM_CHAT";
  roomId?: number | null;
  matchedWord: string;
  snippet: string;
  createdAt: string;
  reviewed: boolean;
};
type MomentImage = {
  momentId: string;
  userId: string;
  userName: string;
  userPublicId?: number;
  createdAt: string;
  media: { url: string; type: "IMAGE" | "VIDEO" }[];
};

const base = "/api/v1/admin/moderation";
const TABS = ["Violations", "Banned words", "Image review", "AI photo check"] as const;
type Tab = (typeof TABS)[number];

export function ModerationPage() {
  const [tab, setTab] = useState<Tab>("Violations");
  return (
    <>
      <PageHeader title="Moderation" sub="Chat messages that use a banned word are flagged here, never blocked. Review recent Moments photos/video separately." />
      <Chips label="Section" value={tab} onChange={setTab} options={TABS.map((t) => ({ value: t, label: t }))} />
      <div className="mt-4">
        {tab === "Violations" ? <ViolationsTab /> : tab === "Banned words" ? <WordsTab /> : tab === "AI photo check" ? <AiReviewTab /> : <ImagesTab />}
      </div>
    </>
  );
}

function ViolationsTab() {
  const { toast, version } = useAdmin();
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(true);
  const [items, setItems] = useState<Violation[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(() => {
    apiRequest<Violation[]>(`${base}/violations${onlyUnreviewed ? "?reviewed=false" : ""}`)
      .then((r) => {
        setItems(r);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load violations"));
  }, [onlyUnreviewed]);
  useEffect(load, [load, version]);

  const markReviewed = async (id: number) => {
    setBusy(id);
    try {
      await apiRequest(`${base}/violations/${id}/reviewed`, { method: "POST" });
      toast("Marked as reviewed");
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <label className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">
        <input type="checkbox" checked={onlyUnreviewed} onChange={(e) => setOnlyUnreviewed(e.target.checked)} /> Only what's still unreviewed
      </label>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {!items && !error ? (
        <Loading />
      ) : items && items.length ? (
        <div className="space-y-3">
          {items.map((v) => (
            <Card key={v.id}>
              <div className="flex items-start gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-display text-[14px] font-bold">{v.userName}</span>
                    {v.userPublicId ? <span className="text-xs text-muted">ID {v.userPublicId}</span> : null}
                    <Badge tone="info">{v.source === "ROOM_CHAT" ? `Room chat${v.roomId ? ` · room ${v.roomId}` : ""}` : "Private chat"}</Badge>
                    <Badge tone="warn">"{v.matchedWord}"</Badge>
                    {v.reviewed ? <Badge tone="ok">Reviewed</Badge> : null}
                  </p>
                  <p className="mt-1.5 text-sm text-cream/85">{v.snippet}</p>
                  <p className="mt-1.5 text-xs text-muted">{new Date(v.createdAt).toLocaleString()}</p>
                </div>
                {!v.reviewed ? (
                  <Button size="sm" busy={busy === v.id} onClick={() => markReviewed(v.id)}>
                    <CheckCircle2 className="h-4 w-4" /> Mark reviewed
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <Empty>
            <ListChecks className="mx-auto mb-2 h-6 w-6" aria-hidden /> Nothing flagged.
          </Empty>
        </Card>
      )}
    </div>
  );
}

function WordsTab() {
  const { toast } = useAdmin();
  const [items, setItems] = useState<BannedWord[] | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    apiRequest<BannedWord[]>(`${base}/words`)
      .then((r) => {
        setItems(r);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load the word list"));
  }, []);
  useEffect(load, [load]);

  const add = async () => {
    const word = draft.trim();
    if (!word) return;
    setBusy("add");
    try {
      await apiRequest(`${base}/words`, { method: "POST", body: { word } });
      setDraft("");
      toast(`"${word}" added`);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
    } finally {
      setBusy(null);
    }
  };
  const remove = async (w: BannedWord) => {
    setBusy(`del-${w.id}`);
    try {
      await apiRequest(`${base}/words/${w.id}`, { method: "DELETE" });
      toast(`"${w.word}" removed`);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="mb-4 flex max-w-md gap-2">
        <input
          className="field"
          placeholder="Add a word (whole-word, case-insensitive match)"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          aria-label="New banned word"
        />
        <Button variant="primary" busy={busy === "add"} disabled={!draft.trim()} onClick={add}>
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {!items && !error ? (
        <Loading />
      ) : items && items.length ? (
        <ul className="flex flex-wrap gap-2">
          {items.map((w) => (
            <li key={w.id} className="flex items-center gap-1.5 rounded-full bg-cream/8 px-3 py-1.5 text-sm font-semibold">
              {w.word}
              <button type="button" aria-label={`Remove "${w.word}"`} disabled={busy === `del-${w.id}`} className="text-muted hover:text-[#ff9095]" onClick={() => remove(w)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <Empty>No banned words yet.</Empty>
        </Card>
      )}
    </div>
  );
}

function ImagesTab() {
  const [items, setItems] = useState<MomentImage[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest<MomentImage[]>(`${base}/images`)
      .then((r) => {
        setItems(r);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load images"));
  }, []);

  return (
    <div>
      <p className="mb-3 text-sm text-muted">Recent Moments photos and video, for a manual look — there's no automated NSFW scan.</p>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {!items && !error ? (
        <Loading />
      ) : items && items.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.flatMap((m) =>
            m.media.map((f, i) => (
              <a key={`${m.momentId}-${i}`} href={f.url} target="_blank" rel="noreferrer" className="group relative block overflow-hidden rounded-xl ring-1 ring-line">
                {f.type === "VIDEO" ? (
                  <video src={f.url} className="aspect-square w-full object-cover" muted />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.url} alt="" className="aspect-square w-full object-cover" />
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/60 px-2 py-1 text-[11px] font-semibold text-white">{m.userName}</span>
              </a>
            )),
          )}
        </div>
      ) : (
        <Card>
          <Empty>
            <ImageIcon className="mx-auto mb-2 h-6 w-6" aria-hidden /> No recent images.
          </Empty>
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ AI photo check ------------------------------------------------------------------ */

type AiItem = { id: string; ownerUserId?: string; ownerName?: string; purpose: string; status: string; score?: number | null; reason?: string; reviewedBy?: string; createdAt: string };
type AiStats = {
  enabled: boolean;
  approveBelow: number;
  rejectAbove: number;
  queue: { queued: number; running: number; dead: number; oldestSeconds: number };
  assets: { manualReview: number; approvedToday: number; rejectedToday: number };
  workers: { worker: string; lastSeen: string; info?: string; alive: boolean }[];
};
const AI_STATUSES = ["MANUAL_REVIEW", "REJECTED", "APPROVED"] as const;
const PURPOSE: Record<string, string> = { AVATAR: "Profile photo", BANNER: "Banner", ROOM_COVER: "Room cover", ROOM_BACKGROUND: "Room background", CHAT_IMAGE: "Chat photo", MOMENT_PHOTO: "Moment photo", MOMENT_VIDEO: "Moment video" };

/**
 * Uploads the AI wasn't sure about (or couldn't check) wait here: approve to publish, reject to keep it private.
 * Rejected ones stay in a private quarantine (deleted after 180 days); nothing here is public until approved.
 */
function AiReviewTab() {
  const [status, setStatus] = useState<(typeof AI_STATUSES)[number]>("MANUAL_REVIEW");
  const [items, setItems] = useState<AiItem[] | null>(null);
  const [stats, setStats] = useState<AiStats | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    apiRequest<AiStats>(`${base}/media-stats`).then(setStats).catch(() => undefined);
    apiRequest<AiItem[]>(`${base}/media?status=${status}&limit=100`)
      .then(setItems)
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load"));
  }, [status]);
  useEffect(load, [load]);
  return (
    <>
      {stats ? (
        <Card title="AI checker">
          <div className="grid gap-3 p-4 text-sm sm:grid-cols-4">
            <span>
              <b>{stats.enabled ? "On" : "Off"}</b>
              <span className="block text-xs text-muted">approve ≤ {stats.approveBelow} · reject ≥ {stats.rejectAbove}</span>
            </span>
            <span>
              <b>{stats.queue.queued + stats.queue.running}</b> waiting
              <span className="block text-xs text-muted">{stats.queue.oldestSeconds ? `oldest ${stats.queue.oldestSeconds}s` : "queue empty"}{stats.queue.dead ? ` · ${stats.queue.dead} failed` : ""}</span>
            </span>
            <span>
              <b>{stats.assets.manualReview}</b> need a person
              <span className="block text-xs text-muted">today: {stats.assets.approvedToday} approved · {stats.assets.rejectedToday} rejected</span>
            </span>
            <span>
              {stats.workers.length === 0 ? <Badge tone="coral">No worker</Badge> : stats.workers.map((w) => <Badge key={w.worker} tone={w.alive ? "ok" : "coral"}>{w.worker} {w.alive ? "running" : "down"}</Badge>)}
            </span>
          </div>
        </Card>
      ) : null}
      <div className="mt-4">
        <Chips label="Show" value={status} onChange={setStatus} options={AI_STATUSES.map((s) => ({ value: s, label: s === "MANUAL_REVIEW" ? "Needs a person" : s === "REJECTED" ? "Rejected" : "Approved" }))} />
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {!items ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty>{status === "MANUAL_REVIEW" ? "Nothing waiting. 🎉" : "Nothing here."}</Empty>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it) => (
            <AiCard key={it.id} it={it} canDecide={status === "MANUAL_REVIEW"} onDone={load} />
          ))}
        </div>
      )}
    </>
  );
}

function AiCard({ it, canDecide, onDone }: { it: AiItem; canDecide: boolean; onDone: () => void }) {
  const { toast } = useAdmin();
  const [src, setSrc] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  // Pictures are blurred until you choose to look (they may be explicit)
  const reveal = async () => {
    setShow(true);
    if (src || it.status === "APPROVED") return;
    try {
      setSrc(await apiBlobUrl(`${base}/media/${it.id}/file`));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't load the picture", "error");
    }
  };
  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);
  const decide = async (approve: boolean) => {
    setBusy(true);
    try {
      await apiRequest(`${base}/media/${it.id}/${approve ? "approve" : "reject"}`, { method: "POST", body: {} });
      toast(approve ? "Approved: it's live now" : "Rejected: it stays private", approve ? "ok" : undefined);
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={`${PURPOSE[it.purpose] ?? it.purpose} · #${it.id}`}>
      <div className="p-3">
        <button type="button" onClick={() => void reveal()} className="relative block aspect-square w-full overflow-hidden rounded-xl bg-black/40">
          {show && src ? <img src={src} alt="" className="h-full w-full object-contain" /> : <span className="grid h-full place-items-center text-sm text-muted"><ImageIcon className="mb-1 h-6 w-6" />{it.status === "APPROVED" ? "Approved (live)" : "Tap to look"}</span>}
        </button>
        <p className="mt-2 text-sm">
          {it.ownerName ?? "User"} <span className="text-muted">· score {it.score == null ? "–" : Number(it.score).toFixed(3)}</span>
        </p>
        <p className="text-xs text-muted">{it.reason ?? ""} · {new Date(it.createdAt).toLocaleString()}{it.reviewedBy ? ` · by ${it.reviewedBy}` : ""}</p>
        {canDecide ? (
          <div className="mt-3 flex gap-2">
            <Button variant="primary" busy={busy} onClick={() => void decide(true)}>
              <CheckCircle2 className="h-4 w-4" /> Approve
            </Button>
            <Button variant="danger" busy={busy} onClick={() => void decide(false)}>
              <X className="h-4 w-4" /> Reject
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
