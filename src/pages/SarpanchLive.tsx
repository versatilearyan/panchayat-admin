/**
 * Sarpanch, live from the backend (/api/v1/admin/sarpanch/...):
 * the official account's profile and app ID, sending to people or to everyone
 * (broadcasts, with cancel), and the automatic message templates.
 * Only the server sends as Sarpanch; this page only asks it to.
 */
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, ImagePlus, Megaphone, Send, Sparkles, X } from "lucide-react";
import { apiRequest, apiUpload } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Card, Chips, Empty, ErrorNote, Loading, PageHeader, timeAgo, useLoad } from "../components/ui";

type Profile = { userId: string; name: string; bio?: string; avatarUrl?: string; displayId?: number; updatedAt?: string };
type Broadcast = {
  id: string;
  title?: string;
  body: string;
  imageUrl?: string;
  actionLabel?: string;
  actionUrl?: string;
  category: string;
  audience: Record<string, unknown>;
  status: string;
  createdBy?: string;
  createdAt: string;
  sentCount?: number;
  finishedAt?: string;
};
type Template = { key: string; title?: string; body: string; actionLabel?: string; actionUrl?: string; category: string; enabled?: boolean; updatedAt?: string };

const BASE = "/api/v1/admin/sarpanch";
const CATEGORIES = ["ANNOUNCEMENT", "UPDATE", "NEW_GAME", "GAME", "EVENT", "CONTEST", "WINNER", "OFFER", "REWARD", "FRIENDS", "PARIVAR", "SAFETY", "PAYMENT", "VIP", "RED_PACKET", "CP", "OTHER"];
/** Buttons that need an ID typed next to them: the app opens that person's profile / that room. */
const ID_ACTIONS: Record<string, { label: string; path: string; hint: string }> = {
  "@user": { label: "Someone's profile (ID)", path: "/user/", hint: "Their 7-digit app ID" },
  "@room": { label: "A room (room ID)", path: "/room/", hint: "The room's ID" },
};
const ACTIONS = [
  { value: "", label: "No button" },
  { value: "@link", label: "A web link (Instagram, Play Store, YouTube …)" },
  { value: "/game/coop", label: "Game: Duo Dash" },
  { value: "/game/gaddar", label: "Game: Gaddaar" },
  { value: "/game/rmcs", label: "Game: Raja Mantri Chor Sipahi" },
  { value: "/game/ludo", label: "Game: Ludo" },
  { value: "/game/jackaroo", label: "Game: Jackaroo" },
  { value: "/game/chess", label: "Game: Chess" },
  { value: "@user", label: ID_ACTIONS["@user"].label },
  { value: "@room", label: ID_ACTIONS["@room"].label },
  { value: "/friends", label: "Friends" },
  { value: "/friends/requests", label: "Friend requests" },
  { value: "/notifications", label: "Notifications" },
  { value: "/wallet", label: "Wallet" },
  { value: "/shop", label: "Shop" },
  { value: "/bag", label: "Bag" },
  { value: "/vip", label: "VIP" },
  { value: "/rooms", label: "Rooms" },
  { value: "/discover", label: "Discover" },
  { value: "/tasks", label: "Daily tasks" },
  { value: "/moments", label: "Moments" },
  { value: "/refer", label: "Refer & earn" },
];
const msg = (e: unknown) => (e instanceof Error ? e.message : "That didn't work");

export function SarpanchLive() {
  const { version } = useAdmin();
  const profile = useLoad(() => apiRequest<Profile>(`${BASE}/profile`), [version]);
  return (
    <>
      <PageHeader title="Sarpanch" sub="The official Panchayat account. Messages sent here arrive in everyone's pinned Sarpanch chat, and announcements also show on Discover." />
      {profile.error ? <ErrorNote>{profile.error}</ErrorNote> : null}
      {profile.data ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(340px,1fr)_minmax(0,1.3fr)]">
          <div className="flex flex-col gap-5">
            <ProfileCard key={profile.data.updatedAt ?? "p"} p={profile.data} />
            <DarogaCard />
            <Templates />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <Compose />
            <Broadcasts />
          </div>
        </div>
      ) : (
        <Loading />
      )}
    </>
  );
}

type Daroga = { userId: string; name: string; avatarUrl?: string };

/** Daroga ji: the safety desk account. Every ban, restriction and safety message reaches people from it. Name and photo set here. */
function DarogaCard() {
  const { toast } = useAdmin();
  const [d, setD] = useState<Daroga | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const load = () =>
    apiRequest<Daroga>(`${BASE}/daroga`)
      .then((r) => {
        setD(r);
        setName(r.name ?? "");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load"));
  useEffect(() => {
    void load();
  }, []);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await apiRequest<Daroga>(`${BASE}/daroga`, { method: "PUT", body: { name: name.trim() } });
      setD(r);
      toast("Daroga ji saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  };
  const photo = async (f?: File) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return setError("Pictures can be up to 5 MB.");
    const form = new FormData();
    form.append("file", f);
    setBusy(true);
    setError(null);
    try {
      setD(await apiUpload<Daroga>(`${BASE}/daroga/photo`, form).promise);
      toast("Photo updated");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <Card title="Daroga ji (safety messages)">
      <div className="space-y-3 p-4">
        <p className="text-xs text-muted">Bans, restrictions and other safety messages reach people from this account, in its own chat. Payment messages come from Munshi ji (Manual top-ups page).</p>
        {!d && !error ? <Loading /> : null}
        {d ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-cream/10 text-lg font-bold">
              {d.avatarUrl ? <img src={d.avatarUrl} alt="" className="h-full w-full object-cover" /> : (name || "D").charAt(0)}
            </span>
            <input ref={input} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => void photo(e.target.files?.[0])} />
            <Button size="sm" busy={busy} onClick={() => input.current?.click()}>
              {d.avatarUrl ? "Change the photo" : "Upload a photo"}
            </Button>
          </div>
        ) : null}
        {d ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="block text-sm font-semibold">
              Name people see
              <input className="field mt-1 w-56" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <Button variant="gold" busy={busy} onClick={() => void save()} disabled={!name.trim() || name.trim() === d.name}>
              Save
            </Button>
          </div>
        ) : null}
        {error ? <ErrorNote>{error}</ErrorNote> : null}
      </div>
    </Card>
  );
}

function ProfileCard({ p }: { p: Profile }) {
  const { changed, toast } = useAdmin();
  const [name, setName] = useState(p.name ?? "");
  const [bio, setBio] = useState(p.bio ?? "");
  const [displayId, setDisplayId] = useState(p.displayId ? String(p.displayId) : "");
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = name !== (p.name ?? "") || bio !== (p.bio ?? "") || displayId !== (p.displayId ? String(p.displayId) : "");

  const save = async () => {
    if (displayId && !/^\d{4,12}$/.test(displayId)) return setError("The ID must be 4 to 12 digits.");
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`${BASE}/profile`, { method: "PUT", body: { name, bio, displayId: displayId ? Number(displayId) : null } });
      toast("Sarpanch profile saved");
      changed();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  };
  const photo = async (f?: File) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return setError("Pictures can be up to 5 MB.");
    const form = new FormData();
    form.append("file", f);
    setPhotoBusy(true);
    setError(null);
    try {
      await apiUpload(`${BASE}/profile/photo`, form).promise;
      toast("Photo updated");
      changed();
    } catch (e) {
      setError(msg(e));
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <Card title="Profile in the app">
      <div className="space-y-4 p-4">
        <div className="flex items-center gap-4 rounded-2xl bg-gradient-to-br from-[#3a1d5c] via-[#251733] to-ink px-4 py-4 ring-1 ring-gold/25">
          <label className="relative shrink-0 cursor-pointer" title="Change photo">
            <span className="block rounded-full bg-gradient-to-br from-[#fff1c9] via-[#e7bc72] to-[#9a6a24] p-[3px] shadow-[0_0_18px_rgba(231,188,114,0.35)]">
              <span className="grid h-[72px] w-[72px] place-items-center overflow-hidden rounded-full bg-ink font-display text-2xl font-bold">
                {p.avatarUrl ? <img src={p.avatarUrl} alt="" className="h-full w-full object-cover" /> : (name || "S").slice(0, 1)}
              </span>
            </span>
            <span className="absolute -bottom-0.5 -right-0.5 grid h-6 w-6 place-items-center rounded-full bg-ink">
              <BadgeCheck className="h-6 w-6 fill-[#3b82f6] text-white" aria-label="Official" />
            </span>
            <input type="file" accept="image/png,image/jpeg" className="hidden" disabled={photoBusy} onChange={(e) => void photo(e.target.files?.[0])} />
          </label>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold">{name || "Sarpanch"}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-gold px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-ink">OFFICIAL</span>
              <span className="rounded-full bg-[#7b5cff]/30 px-2 py-0.5 text-[10px] font-bold">Panchayat Team</span>
            </div>
            <p className="mt-1 font-mono text-xs text-muted">ID {displayId || "—"}</p>
          </div>
        </div>
        <p className="text-xs text-muted">{photoBusy ? "Uploading photo…" : "Click the photo to change it (PNG or JPG, up to 5 MB)."}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sp-name">
              Name
            </label>
            <input id="sp-name" className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="sp-id">
              App ID (shown on the profile)
            </label>
            <input id="sp-id" className="field font-mono" inputMode="numeric" value={displayId} onChange={(e) => setDisplayId(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="10000001" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="sp-bio">
            Bio
          </label>
          <textarea id="sp-bio" rows={3} maxLength={300} className="field resize-none" value={bio} onChange={(e) => setBio(e.target.value)} />
        </div>
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted">{p.updatedAt ? `Updated ${timeAgo(Date.parse(p.updatedAt))}` : ""}</p>
          <Button variant="primary" busy={busy} disabled={!dirty} onClick={save}>
            Save profile
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Compose() {
  const { changed, toast } = useAdmin();
  const [to, setTo] = useState<"all" | "filter" | "users">("all");
  const [ids, setIds] = useState("");
  const [vipOnly, setVipOnly] = useState(false);
  const [activeDays, setActiveDays] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("ANNOUNCEMENT");
  const [actionUrl, setActionUrl] = useState("");
  const [actionLabel, setActionLabel] = useState("");
  /** The ID for a profile / room button */
  const [linkId, setLinkId] = useState("");
  /** The https link for a web-link button */
  const [linkUrl, setLinkUrl] = useState("");
  /** Someone to @mention in the message */
  const [mention, setMention] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const idAction = ID_ACTIONS[actionUrl];
  const webLink = actionUrl === "@link";
  const finalUrl = webLink ? linkUrl.trim() : idAction ? (linkId.trim() ? idAction.path + linkId.trim() : "") : actionUrl;
  /** Put "@ID " into the message where the cursor is. */
  const addMention = () => {
    const id = mention.replace(/\D/g, "");
    if (id.length < 6) return setError("Type the person's app ID (6 to 10 digits) to mention them.");
    const el = bodyRef.current;
    const at = el ? el.selectionStart : body.length;
    const tag = `@${id} `;
    setBody((b) => (b.slice(0, at) + tag + b.slice(at)).slice(0, 1000));
    setMention("");
    setError(null);
  };
  const [image, setImage] = useState<{ imageUrl: string; previewUrl: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (f?: File) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return setError("Pictures can be up to 5 MB.");
    const form = new FormData();
    form.append("file", f);
    setUploading(true);
    setError(null);
    try {
      setImage(await apiUpload<{ imageUrl: string; previewUrl: string }>(`${BASE}/images`, form).promise);
    } catch (e) {
      setError(msg(e));
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    const userIds = ids
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isSafeInteger(n) && n > 0);
    if (to === "users" && !userIds.length) return setError("Enter at least one user ID.");
    if (to !== "users" && !window.confirm(to === "all" ? "Send this to everyone on Panchayat?" : "Send this to everyone who matches the filter?")) return;
    if (webLink && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(linkUrl.trim())) return setError("Paste the full link, starting with https:// (e.g. https://instagram.com/panchayat).");
    if (idAction && !/^\d{4,12}$/.test(linkId.trim())) return setError(`Type the ID for the button (${idAction.hint}).`);
    const defaultLabel = webLink ? "Open link" : idAction ? (actionUrl === "@user" ? "View profile" : "Join room") : ACTIONS.find((a) => a.value === actionUrl)?.label.replace(/^Game: /, "Play ");
    const message = { title: title.trim() || null, body: body.trim(), category, imageUrl: image?.imageUrl ?? null, actionUrl: finalUrl || null, actionLabel: finalUrl ? actionLabel.trim() || defaultLabel : null };
    setBusy(true);
    setError(null);
    try {
      if (to === "users") {
        const r = await apiRequest<{ sent: number; skipped: number }>(`${BASE}/messages`, { method: "POST", body: { ...message, userIds } });
        toast(`Sent to ${r.sent} ${r.sent === 1 ? "person" : "people"}${r.skipped ? ` · ${r.skipped} skipped` : ""}`);
      } else {
        const audience = to === "all" ? { type: "ALL" } : { type: "FILTER", vipOnly, ...(activeDays ? { activeInLastDays: Number(activeDays) } : {}) };
        await apiRequest(`${BASE}/broadcasts`, { method: "POST", body: { ...message, audience } });
        toast("Broadcast started. It goes out in batches.");
      }
      setTitle("");
      setBody("");
      setImage(null);
      changed();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-gold" aria-hidden /> Send as Sarpanch
        </span>
      }
    >
      <div className="space-y-4 p-4">
        <div>
          <span className="label">To</span>
          <Chips
            label="To"
            value={to}
            onChange={setTo}
            options={[
              { value: "all", label: "Everyone (also on Discover)" },
              { value: "filter", label: "Filtered" },
              { value: "users", label: "Specific users" },
            ]}
          />
          {to === "users" ? (
            <input className="field mt-2 font-mono" value={ids} onChange={(e) => setIds(e.target.value)} placeholder="User IDs, e.g. 4228012, 5119003" aria-label="User IDs" />
          ) : null}
          {to === "filter" ? (
            <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={vipOnly} onChange={(e) => setVipOnly(e.target.checked)} /> VIP only
              </label>
              <label className="flex items-center gap-2">
                Active in last
                <input className="field !w-20" inputMode="numeric" value={activeDays} onChange={(e) => setActiveDays(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="any" /> days
              </label>
            </div>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <div>
            <label className="label" htmlFor="sp-title">
              Title
            </label>
            <input id="sp-title" className="field" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Diwali Mehfil Week is here!" />
          </div>
          <div>
            <label className="label" htmlFor="sp-cat">
              Category
            </label>
            <select id="sp-cat" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace("_", " ").toLowerCase()}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="sp-body">
            Message
          </label>
          <textarea id="sp-body" ref={bodyRef} rows={6} maxLength={1000} className="field resize-y" value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input className="field !h-9 !w-44 font-mono text-sm" value={mention} onChange={(e) => setMention(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addMention())} placeholder="App ID to mention" aria-label="App ID to mention" />
            <Button variant="soft" onClick={addMention}>
              @ Mention
            </Button>
            <span className="text-[11px] text-muted">In the app @ID shows their name; tapping it opens their profile. No **bold**: stars show as they are.</span>
            <span className="ml-auto text-[11px] text-muted">{body.length}/1000</span>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sp-act">
              Button opens
            </label>
            <select id="sp-act" className="field" value={actionUrl} onChange={(e) => (setActionUrl(e.target.value), setLinkId(""), setLinkUrl(""))}>
              {ACTIONS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="sp-actl">
              Button text
            </label>
            <input id="sp-actl" className="field" maxLength={40} disabled={!actionUrl} value={actionLabel} onChange={(e) => setActionLabel(e.target.value)} placeholder={webLink ? "Open link" : idAction ? (actionUrl === "@user" ? "View profile" : "Join room") : (ACTIONS.find((a) => a.value === actionUrl)?.label.replace(/^Game: /, "Play ") ?? "")} />
          </div>
          {webLink ? (
            <div className="sm:col-span-2">
              <label className="label" htmlFor="sp-link-url">
                Link (opens in the browser or that app)
              </label>
              <input id="sp-link-url" className="field font-mono" type="url" maxLength={300} value={linkUrl} onChange={(e) => setLinkUrl(e.target.value.trim())} placeholder="https://instagram.com/…  or  https://play.google.com/store/apps/details?id=…" />
            </div>
          ) : null}
          {idAction ? (
            <div className="sm:col-span-2">
              <label className="label" htmlFor="sp-link-id">
                {idAction.hint}
              </label>
              <input id="sp-link-id" className="field font-mono" inputMode="numeric" value={linkId} onChange={(e) => setLinkId(e.target.value.replace(/\D/g, ""))} placeholder="e.g. 4228012" />
            </div>
          ) : null}
        </div>
        <div>
          <span className="label">Picture (optional)</span>
          {image ? (
            <div className="relative w-fit">
              <img src={image.previewUrl} alt="" className="max-h-40 rounded-xl" />
              <button type="button" onClick={() => setImage(null)} className="absolute right-1 top-1 rounded-full bg-ink/80 p-1" aria-label="Remove picture">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label className="flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted hover:text-cream">
              <ImagePlus className="h-4 w-4" /> {uploading ? "Uploading…" : "Add a picture"}
              <input type="file" accept="image/png,image/jpeg" className="hidden" disabled={uploading} onChange={(e) => void upload(e.target.files?.[0])} />
            </label>
          )}
        </div>
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        <div className="flex justify-end">
          <Button variant="primary" busy={busy} disabled={!body.trim() || uploading} onClick={send}>
            <Send className="h-4 w-4" /> Send
          </Button>
        </div>
      </div>
    </Card>
  );
}

function audienceText(a: Record<string, unknown>) {
  const t = String(a.type ?? "ALL");
  if (t === "ALL") return "Everyone";
  if (t === "USERS") return `${Array.isArray(a.userIds) ? a.userIds.length : 0} users`;
  const parts = [a.vipOnly ? "VIP" : "", a.activeInLastDays ? `active ${a.activeInLastDays}d` : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : "Filtered";
}

function Broadcasts() {
  const { version, changed, toast } = useAdmin();
  const [tick, setTick] = useState(0);
  const list = useLoad(() => apiRequest<{ items: Broadcast[] }>(`${BASE}/broadcasts?page=0&size=30`), [version, tick]);
  // Refresh while something is still sending
  const sending = list.data?.items.some((b) => b.status === "SENDING" || b.status === "SCHEDULED");
  useEffect(() => {
    if (!sending) return;
    const t = window.setTimeout(() => setTick((n) => n + 1), 4000);
    return () => window.clearTimeout(t);
  }, [sending, list.data]);
  const cancel = async (id: string) => {
    if (!window.confirm("Stop this broadcast? People who already got it keep it.")) return;
    try {
      await apiRequest(`${BASE}/broadcasts/${id}/cancel`, { method: "POST" });
      toast("Broadcast stopped");
      changed();
    } catch (e) {
      toast(msg(e));
    }
  };
  const tone = (s: string) => (s === "SENT" ? "ok" : s === "SENDING" ? "info" : s === "CANCELLED" ? "muted" : "warn");
  return (
    <Card title="Broadcasts">
      {list.error ? <ErrorNote>{list.error}</ErrorNote> : null}
      {!list.data ? (
        <Loading />
      ) : list.data.items.length ? (
        <ul className="max-h-[480px] divide-y divide-line overflow-y-auto">
          {list.data.items.map((b) => (
            <li key={b.id} className="flex gap-3 px-4 py-3">
              {b.imageUrl ? <img src={b.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : null}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold">{b.title ?? "(no title)"}</p>
                  <Badge tone={tone(b.status)}>{b.status.toLowerCase()}</Badge>
                </div>
                <p className="mt-0.5 line-clamp-2 text-sm text-cream/80">{b.body}</p>
                <p className="mt-1 text-xs text-muted">
                  {audienceText(b.audience)} · {b.sentCount ?? 0} delivered · {b.createdBy ?? "admin"} · {timeAgo(Date.parse(b.createdAt))}
                </p>
              </div>
              {b.status === "SENDING" || b.status === "SCHEDULED" ? (
                <Button size="sm" variant="ghost" onClick={() => void cancel(b.id)}>
                  Stop
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No broadcasts yet.</Empty>
      )}
    </Card>
  );
}

function Templates() {
  const { version, changed, toast } = useAdmin();
  const list = useLoad(() => apiRequest<Template[]>(`${BASE}/templates`), [version]);
  const [edit, setEdit] = useState<Template | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      await apiRequest(`${BASE}/templates/${encodeURIComponent(edit.key)}`, { method: "PUT", body: edit });
      toast("Template saved");
      setEdit(null);
      changed();
    } catch (e) {
      toast(msg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-gold" aria-hidden /> Automatic messages
        </span>
      }
    >
      <p className="px-4 pt-3 text-xs text-muted">Sent by the server when something happens (payment done, VIP active, new CP…). Words in {"{braces}"} are filled in.</p>
      {!list.data ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-line">
          {list.data.map((t) =>
            edit?.key === t.key ? (
              <li key={t.key} className="space-y-2 px-4 py-3">
                <p className="font-mono text-xs text-gold">{t.key}</p>
                <input className="field" value={edit.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="Title" aria-label="Title" />
                <textarea className="field resize-none" rows={3} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} aria-label="Message" />
                <div className="grid grid-cols-2 gap-2">
                  <input className="field" value={edit.actionLabel ?? ""} onChange={(e) => setEdit({ ...edit, actionLabel: e.target.value })} placeholder="Button text" aria-label="Button text" />
                  <select className="field" value={edit.actionUrl ?? ""} onChange={(e) => setEdit({ ...edit, actionUrl: e.target.value })} aria-label="Button opens">
                    {ACTIONS.filter((a) => !a.value.startsWith("@")).map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="primary" busy={busy} disabled={!edit.body.trim()} onClick={save}>
                    Save
                  </Button>
                </div>
              </li>
            ) : (
              <li key={t.key} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {t.title ?? t.key} <span className="ml-1 font-mono text-[10px] text-muted">{t.key}</span>
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-cream/75">{t.body}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setEdit({ ...t })}>
                  Edit
                </Button>
              </li>
            ),
          )}
        </ul>
      )}
    </Card>
  );
}
