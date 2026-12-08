/**
 * CP Room Pass (live backend): the paid Couple Room subscription for CP couples, sold through Munshi ji.
 *   Rewards       — the 4 animated rewards (Chat Bubble · Home Page Effect · Frame · Entry), each with its own Girl and
 *                   Boy upload; "Everyone" is for whoever has no file of their own. Older per-pair files stay editable.
 *                   The same files and options as Shop items, a live preview in the real place, and fit sliders.
 *   Plans         — name, days, price, tag, on sale, order.
 *   Subscriptions — who has a pass; grant, extend, revoke; the couple's pair.
 * Approving / rejecting the payments happens on the Manual top-ups page (kind CP_ROOM), like VIP.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Crown, Heart, Search, Trash2, Upload, X } from "lucide-react";
import { Parser } from "svga";
import { apiRequest, apiUpload } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Card, Chips, Empty, ErrorNote, Loading, PageHeader, Toggle, useLoad } from "../components/ui";
import { SvgaPlayer } from "../components/media";
import { assetDisplayUrl, isMp4Ref, isSvgaRef } from "../services/shopAssetService";

const BASE = "/api/v1/admin/cp-room";

type Kind = "CHAT_BUBBLE" | "HOME_EFFECT" | "FRAME" | "ENTRY";
type Variant = "ANY" | "GIRL" | "BOY" | "GIRL_BOY" | "BOY_BOY" | "GIRL_GIRL";
type Fit = Record<string, unknown>;
type Reward = { id: number; kind: Kind; pairVariant: Variant; svgaUrl: string; previewUrl?: string | null; fit: Fit; planId: number | null; active: boolean; sortOrder: number; fileSize?: number | null; updatedAt?: string; name?: string | null; entryAvatar?: string | null };
type Plan = { id: number; code: string; name: string; days: number; priceInr: number; tag?: string | null; active: boolean; sortOrder: number };
type Sub = { id: number; coupleId: number; status: string; startsAt: string; expiresAt: string; planName?: string; userA: string; nameA?: string; publicA?: number; userB: string; nameB?: string; publicB?: number; cpEnded: boolean; pairOverride: string };

const KIND_TABS: { id: Kind; label: string; size: string }[] = [
  { id: "CHAT_BUBBLE", label: "Chat Bubble", size: "720 × 288" },
  { id: "HOME_EFFECT", label: "Home Page Effect", size: "1080 × 2340" },
  { id: "FRAME", label: "Frame", size: "500 × 500" },
  { id: "ENTRY", label: "Entry", size: "750 × 200" },
];
const VARIANT_LABEL: Record<Variant, string> = { ANY: "Everyone", GIRL: "Girl", BOY: "Boy", GIRL_BOY: "Girl + Boy", BOY_BOY: "Boy + Boy", GIRL_GIRL: "Girl + Girl" };

/** The same starting fit the app uses for VIP 1 sets. */
const DEFAULT_FIT: Record<Kind, Fit> = {
  FRAME: { frameScale: 1.25, frameY: 0.5, frameSize: 1.45 },
  CHAT_BUBBLE: { bubbleBox: [0.12, 0.21, 0.89, 0.8] },
  ENTRY: { entryRatio: "404 / 94", entryText: ["14%", "9%"], entryAvatarAt: "12.5%" },
  HOME_EFFECT: { pageRatio: "1080 / 2340" },
};

const VARIANT_HINT: Partial<Record<Variant, string>> = {
  GIRL: "The girl of the couple gets this one.",
  BOY: "The boy of the couple gets this one.",
  ANY: "Only for someone with no Girl / Boy file above. Optional.",
  GIRL_BOY: "Older per-pair file: used when there's no Girl / Boy file.",
  BOY_BOY: "Older per-pair file: used when there's no Boy file.",
  GIRL_GIRL: "Older per-pair file: used when there's no Girl file.",
};

/** The same files and limit as Shop items. */
const ACCEPT = ".svga,.png,.jpg,.jpeg,.webp,.gif,.mp4";
const MAX_MB = 100;
const HEAVY = 5 * 1024 * 1024;

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const pct = (v: unknown, d: number) => num(typeof v === "string" ? v.replace("%", "") : v, d);
const kb = (n?: number | null) => (n ? (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`) : "—");

export function CpRoomPassPage() {
  const [tab, setTab] = useState<"rewards" | "plans" | "subs">("rewards");
  return (
    <>
      <PageHeader title="CP Room Pass" sub="The paid Couple Room for CP couples, bought through Munshi ji. Both partners get the 4 rewards while it lasts, each with a Girl and a Boy version. Approve payments on the Manual top-ups page." />
      <Chips
        value={tab}
        label="CP Room Pass section"
        onChange={(v) => setTab(v as typeof tab)}
        options={[
          { value: "rewards", label: "Rewards" },
          { value: "plans", label: "Plans" },
          { value: "subs", label: "Subscriptions" },
        ]}
      />
      <div className="mt-4">{tab === "rewards" ? <RewardsTab /> : tab === "plans" ? <PlansTab /> : <SubsTab />}</div>
    </>
  );
}

/* =============================== rewards =============================== */

function RewardsTab() {
  const [kind, setKind] = useState<Kind>("FRAME");
  const [version, setVersion] = useState(0);
  const rewards = useLoad(() => apiRequest<Reward[]>(`${BASE}/rewards`), [version]);
  const plans = useLoad(() => apiRequest<Plan[]>(`${BASE}/plans`), []);
  // Girl and Boy first; a per-pair slot only while an older file still sits in it
  const old = (["GIRL_BOY", "BOY_BOY", "GIRL_GIRL"] as Variant[]).filter((v) => rewards.data?.some((r) => r.kind === kind && r.pairVariant === v));
  const slots: Variant[] = ["GIRL", "BOY", "ANY", ...old];
  const t = KIND_TABS.find((k) => k.id === kind)!;
  return (
    <>
      <Chips label="Reward" value={kind} onChange={(v) => setKind(v as Kind)} options={KIND_TABS.map((k) => ({ value: k.id, label: k.label }))} />
      <p className="mt-3 text-xs text-muted">
        Recommended: Frame 500×500 · Chat bubble 720×288 · Home effect 1080×2340 · Entry 750×200 · SVGA, PNG, JPG, WEBP, GIF or MP4, up to 100 MB (an SVGA under 1.5 MB plays smoothest on phones). This tab: <b className="text-cream">{t.size}</b>.
      </p>
      {rewards.error ? <ErrorNote>{rewards.error}</ErrorNote> : null}
      {!rewards.data ? (
        <Loading />
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {slots.map((v) => {
            const list = rewards.data!.filter((r) => r.kind === kind && r.pairVariant === v);
            return (
              <div key={v} className="space-y-4">
                {list.map((r) => (
                  <SlotCard key={`${r.id}-${r.updatedAt}`} kind={kind} variant={v} reward={r} plans={plans.data ?? []} onChanged={() => setVersion((n) => n + 1)} />
                ))}
                {list.length === 0 ? <SlotCard key={`new-${v}-${version}`} kind={kind} variant={v} plans={plans.data ?? []} onChanged={() => setVersion((n) => n + 1)} /> : null}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function SlotCard({ kind, variant, reward, plans, onChanged }: { kind: Kind; variant: Variant; reward?: Reward; plans: Plan[]; onChanged: () => void }) {
  const { toast } = useAdmin();
  const [fit, setFit] = useState<Fit>({ ...DEFAULT_FIT[kind], ...(reward?.fit ?? {}) });
  const [planId, setPlanId] = useState<number | null>(reward?.planId ?? null);
  const [active, setActive] = useState(reward?.active ?? true);
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fps, setFps] = useState<number | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(reward?.name ?? "");
  const saved = reward?.entryAvatar ?? "OVERLAY";
  const [entryMode, setEntryMode] = useState(saved.startsWith("SLOT") ? "SLOT" : saved);
  const [entryKey, setEntryKey] = useState(saved.startsWith("SLOT:") ? saved.slice(5) : "");
  const uid = `cpr-${kind}-${variant}-${reward?.id ?? "new"}`;
  const src = fileUrl ?? (assetDisplayUrl(reward?.svgaUrl) || reward?.svgaUrl);
  const ref = file?.name ?? reward?.svgaUrl ?? "";
  const media: MediaKind = isSvgaRef(ref) ? "svga" : isMp4Ref(ref) ? "mp4" : "image";

  useEffect(() => () => void (fileUrl && URL.revokeObjectURL(fileUrl)), [fileUrl]);
  // Frames per second, read from the file
  useEffect(() => {
    setFps(null);
    if (!src || media !== "svga") return;
    let live = true;
    const parser = new Parser({ isDisableWebWorker: true });
    parser
      .load(src)
      .then((v) => live && setFps(num((v as unknown as { fps?: number }).fps, 0) || null))
      .catch(() => live && setFps(null))
      .finally(() => parser.destroy());
    return () => {
      live = false;
    };
  }, [src, media]);

  const pick = async (f?: File | null) => {
    setError(null);
    if (!f) return;
    if (!ACCEPT.split(",").some((x) => f.name.toLowerCase().endsWith(x))) return setError("Use an SVGA, PNG, JPG, WEBP, GIF or MP4 file.");
    if (f.size > MAX_MB * 1024 * 1024) return setError(`This file is ${kb(f.size)}. Files can be up to ${MAX_MB} MB.`);
    if (isSvgaRef(f.name)) {
      const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
      if (head[0] === 0x50 && head[1] === 0x4b) return setError("This is an old SVGA 1.x file. Export it again as SVGA 2.x.");
      if (head[0] !== 0x78) return setError("This file isn't an SVGA 2.x animation.");
    }
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    setFile(f);
    setFileUrl(URL.createObjectURL(f));
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    void pick(e.dataTransfer.files?.[0]);
  };

  const save = async () => {
    setError(null);
    if (!reward && !file) return setError("Choose a file first.");
    const form = new FormData();
    if (file) form.append("file", file, file.name);
    form.append("fit", JSON.stringify(fit));
    form.append("active", String(active));
    form.append("name", name.trim());
    if (kind === "ENTRY") form.append("entryAvatar", entryMode === "SLOT" ? (entryKey.trim() ? `SLOT:${entryKey.trim()}` : "SLOT") : entryMode);
    if (reward) {
      if (planId === null) form.append("allPlans", "true");
      else form.append("planId", String(planId));
    } else {
      form.append("kind", kind);
      form.append("pairVariant", variant);
      if (planId !== null) form.append("planId", String(planId));
    }
    setProgress(0);
    try {
      await apiUpload(reward ? `${BASE}/rewards/${reward.id}` : `${BASE}/rewards`, form, (f) => setProgress(f), reward ? "PUT" : "POST").promise;
      toast(reward ? "Saved" : "Uploaded");
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setProgress(null);
    }
  };
  const remove = async () => {
    if (!reward || !window.confirm("Delete this reward? Couples with a pass lose it from their Bags.")) return;
    try {
      await apiRequest(`${BASE}/rewards/${reward.id}`, { method: "DELETE" });
      toast("Deleted");
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete");
    }
  };

  const set = (k: string, v: unknown) => setFit((f) => ({ ...f, [k]: v }));
  const box = (Array.isArray(fit.bubbleBox) ? fit.bubbleBox : DEFAULT_FIT.CHAT_BUBBLE.bubbleBox) as number[];
  const text = (Array.isArray(fit.entryText) ? fit.entryText : DEFAULT_FIT.ENTRY.entryText) as string[];

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Heart className="h-4 w-4 text-[#ff6f91]" /> {KIND_TABS.find((k) => k.id === kind)!.label} · {VARIANT_LABEL[variant]}
          {reward ? <Badge tone={reward.active ? "ok" : "muted"}>{reward.active ? "On" : "Off"}</Badge> : <Badge tone="muted">Empty</Badge>}
        </span>
      }
    >
      <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          {VARIANT_HINT[variant] ? <p className="mb-3 text-xs text-muted">{VARIANT_HINT[variant]}</p> : null}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
            className={`grid place-items-center rounded-2xl border-2 border-dashed p-4 text-center text-xs ${drag ? "border-gold bg-gold/10" : "border-line"}`}
          >
            <Upload className="mb-1 h-5 w-5 text-muted" />
            <p>
              Drop a <b>file</b> here, or{" "}
              <button type="button" className="font-semibold text-gold underline-offset-2 hover:underline" onClick={() => input.current?.click()}>
                choose a file
              </button>
            </p>
            <p className="mt-1 text-muted">
              {file ? `${file.name} · ${kb(file.size)}` : reward ? `Current file · ${kb(reward.fileSize)}` : "No file yet"} {fps ? `· ${fps} fps` : ""}
            </p>
            <p className="mt-1 text-muted">SVGA, PNG, JPG, WEBP, GIF or MP4, up to {MAX_MB} MB</p>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              className="hidden"
              aria-label={`${KIND_TABS.find((k) => k.id === kind)!.label} file for ${VARIANT_LABEL[variant]}`}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                void pick(f);
              }}
            />
          </div>
          {file && file.size > HEAVY ? <p className="mt-2 text-xs text-warn">{kb(file.size)} is heavy: it can load slowly or stutter on phones. Under 1.5 MB is best.</p> : null}
          {progress !== null ? (
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream/10" aria-label="Upload progress">
              <div className="h-full rounded-full bg-gradient-to-r from-coral to-gold" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          ) : null}

          <div className="mt-4 space-y-3">
            <div>
              <label className="label" htmlFor={`${uid}-name`}>
                Name in the Bag <span className="normal-case tracking-normal text-muted/70">(optional)</span>
              </label>
              <input id={`${uid}-name`} className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={`CP Room ${KIND_TABS.find((k) => k.id === kind)!.label.toLowerCase()}`} />
            </div>
            {kind === "ENTRY" ? (
              <div className="space-y-3 rounded-2xl bg-cream/[0.03] p-3 ring-1 ring-line">
                <div>
                  <label className="label" htmlFor={`${uid}-pic`}>
                    Profile picture on the entry
                  </label>
                  <select id={`${uid}-pic`} className="field" value={entryMode} onChange={(e) => setEntryMode(e.target.value)}>
                    <option value="SLOT">Inside the animation (its avatar slot) + name</option>
                    <option value="OVERLAY">On top of the banner, with the name</option>
                    <option value="NONE">No picture, only the name</option>
                  </select>
                </div>
                {entryMode === "SLOT" ? (
                  <div>
                    <label className="label" htmlFor={`${uid}-key`}>
                      Avatar slot name <span className="normal-case tracking-normal text-muted/70">(optional)</span>
                    </label>
                    <input id={`${uid}-key`} className="field" maxLength={50} value={entryKey} onChange={(e) => setEntryKey(e.target.value.replace(/[^A-Za-z0-9_.-]/g, ""))} placeholder="Found automatically (avatar, head …)" />
                  </div>
                ) : null}
              </div>
            ) : null}
            {kind === "FRAME" ? (
              <>
                <Slider label="Frame scale (frame ÷ avatar)" min={1} max={2.5} step={0.01} value={num(fit.frameScale, 1.25)} onChange={(v) => set("frameScale", v)} />
                <Slider label="Frame Y (where the avatar sits)" min={0.3} max={0.7} step={0.005} value={num(fit.frameY, 0.5)} onChange={(v) => set("frameY", v)} />
                <Slider label="Frame size (frame ÷ seat)" min={1} max={2.2} step={0.01} value={num(fit.frameSize, 1.45)} onChange={(v) => set("frameSize", v)} />
              </>
            ) : null}
            {kind === "CHAT_BUBBLE"
              ? (["Left", "Top", "Right", "Bottom"] as const).map((l, i) => (
                  <Slider
                    key={l}
                    label={`Text box ${l.toLowerCase()} (share of the bubble)`}
                    min={i < 2 ? 0 : 0.4}
                    max={i < 2 ? 0.6 : 1}
                    step={0.005}
                    value={num(box[i], DEFAULT_FIT.CHAT_BUBBLE.bubbleBox ? (DEFAULT_FIT.CHAT_BUBBLE.bubbleBox as number[])[i] : 0)}
                    onChange={(v) => set("bubbleBox", box.map((x, k) => (k === i ? v : x)))}
                  />
                ))
              : null}
            {kind === "ENTRY" ? (
              <>
                <Slider label="Name starts at (left %)" min={0} max={60} step={0.5} value={pct(text[0], 14)} onChange={(v) => set("entryText", [`${v}%`, text[1]])} />
                <Slider label="Name ends before (right %)" min={0} max={60} step={0.5} value={pct(text[1], 9)} onChange={(v) => set("entryText", [text[0], `${v}%`])} />
                <Slider label="Avatar at (left %)" min={0} max={60} step={0.5} value={pct(fit.entryAvatarAt, 12.5)} onChange={(v) => set("entryAvatarAt", `${v}%`)} />
                <label className="block text-xs font-semibold text-muted">
                  Banner shape (width / height)
                  <input className="field mt-1 h-9 w-40" value={String(fit.entryRatio ?? "404 / 94")} onChange={(e) => set("entryRatio", e.target.value.replace(/[^\d /.]/g, "").slice(0, 15))} />
                </label>
              </>
            ) : null}
            {kind === "HOME_EFFECT" ? <p className="text-xs text-muted">Shape 1080:2340 (a phone screen), played full width across the top of both partners' profiles.</p> : null}
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="flex flex-col text-xs font-semibold text-muted">
              Plan
              <select className="field mt-1 h-9 w-44" value={planId ?? ""} onChange={(e) => setPlanId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">All plans</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <Toggle checked={active} onChange={setActive} label={active ? "Active" : "Off"} />
          </div>
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="gold" busy={progress !== null} onClick={() => void save()}>
              {reward ? (file ? "Replace & save" : "Save") : "Upload"}
            </Button>
            {reward ? (
              <Button variant="danger" onClick={() => void remove()}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            ) : null}
          </div>
        </div>
        <div className="grid place-items-center rounded-2xl bg-[radial-gradient(circle_at_50%_30%,#4a1626,#141018_75%)] p-4 ring-1 ring-line">
          {src ? <Preview kind={kind} src={src} media={media} fit={fit} entryMode={entryMode} /> : <p className="text-xs text-muted">Upload a file to see it here.</p>}
        </div>
      </div>
    </Card>
  );
}

function Slider({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block text-xs font-semibold text-muted">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="font-mono text-cream">{value}</span>
      </span>
      <input type="range" className="mt-1 w-full accent-[#e7bc72]" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

const SVGA_FILL = "h-full w-full";

type MediaKind = "svga" | "mp4" | "image";

/** The reward's file filling its box: an SVGA, an MP4 or a picture. */
function Art({ src, media, className = SVGA_FILL }: { src: string; media: MediaKind; className?: string }) {
  if (media === "svga") return <SvgaPlayer key={src} src={src} loop bare className={className} />;
  if (media === "mp4") return <video key={src} src={src} className={`${className} object-contain`} autoPlay loop muted playsInline />;
  return <img src={src} alt="" className={`${className} max-w-none object-contain`} />;
}

/** The animation where the app shows it, using the same numbers. */
function Preview({ kind, src, media, fit, entryMode }: { kind: Kind; src: string; media: MediaKind; fit: Fit; entryMode: string }) {
  if (kind === "FRAME") {
    const seat = 96;
    const k = num(fit.frameSize, 1.45);
    const w = seat * k;
    const avatar = w / num(fit.frameScale, 1.25);
    return (
      <div className="flex flex-col items-center gap-2">
        <span className="relative grid place-items-center" style={{ width: avatar, height: avatar }}>
          <SampleAvatar size={avatar} />
          <span className="pointer-events-none absolute left-1/2 top-1/2" style={{ width: w, height: w, transform: `translate(-50%, -${num(fit.frameY, 0.5) * 100}%)` }}>
            <Art src={src} media={media} />
          </span>
        </span>
        <p className="mt-6 text-xs text-muted">On a room seat</p>
      </div>
    );
  }
  if (kind === "CHAT_BUBBLE") {
    const [l, t, r, b] = (Array.isArray(fit.bubbleBox) ? fit.bubbleBox : [0.12, 0.21, 0.89, 0.8]).map((x) => num(x, 0)) as number[];
    const w = r - l;
    const h = b - t;
    return (
      <div className="flex items-start gap-2">
        <SampleAvatar size={32} />
        <div>
          <p className="mb-1 text-[11px] text-muted">Aman</p>
          <span className="relative inline-block px-4 py-2.5 text-[13px] text-white">
            <span className="pointer-events-none absolute" style={{ left: `${(-l / w) * 100}%`, top: `${(-t / h) * 100}%`, width: `${100 / w}%`, height: `${100 / h}%` }}>
              <Art src={src} media={media} />
            </span>
            <span className="relative">Hello jaan! 💞 Kaise ho?</span>
          </span>
        </div>
      </div>
    );
  }
  if (kind === "ENTRY") {
    const text = (Array.isArray(fit.entryText) ? fit.entryText : ["14%", "9%"]) as string[];
    return (
      <div className="relative w-[300px]" style={{ aspectRatio: String(fit.entryRatio ?? "404 / 94") }}>
        <Art src={src} media={media} className={`absolute inset-0 ${SVGA_FILL}`} />
        {entryMode === "OVERLAY" ? (
          <span className="absolute top-1/2 -translate-y-1/2" style={{ left: String(fit.entryAvatarAt ?? "12.5%") }}>
            <SampleAvatar size={26} />
          </span>
        ) : null}
        <span className="absolute inset-y-0 flex items-center truncate text-[12px] font-extrabold text-white" style={{ left: `calc(${text[0]} + 30px)`, right: text[1] }}>
          Aman has entered the room
        </span>
      </div>
    );
  }
  return (
    <div className="relative w-[190px] overflow-hidden rounded-[22px] bg-[#141018] ring-2 ring-cream/20" style={{ aspectRatio: "1080 / 2340" }}>
      <div className="absolute inset-x-0 top-0 h-[22%] bg-gradient-to-b from-[#6b2a3c] to-[#2a1430]" />
      <div className="absolute inset-x-0 top-0" style={{ aspectRatio: String(fit.pageRatio ?? "1080 / 2340") }}>
        <Art src={src} media={media} />
      </div>
      <div className="absolute left-3 top-[17%] flex items-end gap-2">
        <SampleAvatar size={40} />
        <span className="pb-1 text-[11px] font-bold text-white">Aman ❤ Riya</span>
      </div>
      <div className="absolute inset-x-3 top-[34%] space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-5 rounded-lg bg-cream/[0.06]" />
        ))}
      </div>
    </div>
  );
}

function SampleAvatar({ size }: { size: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#ffd1a8] to-[#c98b5a] font-bold text-[#4a2600]" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      A
    </span>
  );
}

/* =============================== plans =============================== */

function PlansTab() {
  const { toast } = useAdmin();
  const [version, setVersion] = useState(0);
  const plans = useLoad(() => apiRequest<Plan[]>(`${BASE}/plans`), [version]);
  const [adding, setAdding] = useState(false);
  return (
    <Card title="Plans" action={<Button size="sm" onClick={() => setAdding(true)}>+ Add plan</Button>}>
      {plans.error ? <ErrorNote>{plans.error}</ErrorNote> : null}
      {!plans.data ? (
        <Loading />
      ) : (
        <div className="divide-y divide-line">
          {plans.data.map((p) => (
            <PlanRow key={`${p.id}-${version}`} plan={p} onSaved={() => (toast("Plan saved"), setVersion((n) => n + 1))} />
          ))}
          {adding ? <PlanRow onSaved={() => (toast("Plan added"), setAdding(false), setVersion((n) => n + 1))} onCancel={() => setAdding(false)} /> : null}
        </div>
      )}
    </Card>
  );
}

function PlanRow({ plan, onSaved, onCancel }: { plan?: Plan; onSaved: () => void; onCancel?: () => void }) {
  const [f, setF] = useState({ name: plan?.name ?? "", days: String(plan?.days ?? 30), priceInr: String(plan?.priceInr ?? ""), tag: plan?.tag ?? "", active: plan?.active ?? true, sortOrder: String(plan?.sortOrder ?? 9) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const perMonth = Number(f.days) > 0 && Number(f.priceInr) > 0 ? Math.round((Number(f.priceInr) / Number(f.days)) * 30) : null;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { name: f.name.trim(), days: Number(f.days), priceInr: Number(f.priceInr), tag: f.tag.trim() || null, active: f.active, sortOrder: Number(f.sortOrder) || 0 };
      await apiRequest(plan ? `${BASE}/plans/${plan.id}` : `${BASE}/plans`, { method: plan ? "PUT" : "POST", body });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  };
  const field = (k: keyof typeof f, label: string, w = "w-28", mode: "text" | "numeric" = "text") => (
    <label className="block text-xs font-semibold text-muted">
      {label}
      <input className={`field mt-1 h-9 ${w}`} inputMode={mode} value={String(f[k])} onChange={(e) => setF((x) => ({ ...x, [k]: mode === "numeric" ? e.target.value.replace(/[^\d.]/g, "") : e.target.value }))} />
    </label>
  );
  return (
    <div className="flex flex-wrap items-end gap-3 px-4 py-3">
      {plan ? <span className="w-16 font-mono text-xs text-muted">{plan.code}</span> : <span className="w-16 text-xs text-gold">New</span>}
      {field("name", "Name", "w-36")}
      {field("days", "Days", "w-20", "numeric")}
      {field("priceInr", "Price ₹", "w-24", "numeric")}
      {field("tag", "Tag (Popular…)", "w-32")}
      {field("sortOrder", "Order", "w-16", "numeric")}
      <Toggle checked={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label={f.active ? "On sale" : "Hidden"} />
      <span className="text-xs text-muted">{perMonth ? `≈ ₹${perMonth}/month` : ""}</span>
      <Button size="sm" variant="gold" busy={busy} onClick={() => void save()}>
        Save
      </Button>
      {onCancel ? (
        <Button size="sm" onClick={onCancel}>
          <X className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      {error ? <span className="w-full text-xs text-[#ff9095]">{error}</span> : null}
    </div>
  );
}

/* =============================== subscriptions =============================== */

function SubsTab() {
  const { toast } = useAdmin();
  const [status, setStatus] = useState("ACTIVE");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState(0);
  const subs = useLoad(() => apiRequest<Sub[]>(`${BASE}/subscriptions?status=${status === "ALL" ? "" : status}&q=${encodeURIComponent(query)}`), [status, query, version]);
  const plans = useLoad(() => apiRequest<Plan[]>(`${BASE}/plans`), []);
  const act = async (label: string, path: string, body?: unknown) => {
    try {
      await apiRequest(path, { method: path.includes("pair-variant") ? "PUT" : "POST", body });
      toast(label);
      setVersion((n) => n + 1);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't do that", "error");
    }
  };
  return (
    <>
      <GrantCard plans={plans.data ?? []} onDone={() => setVersion((n) => n + 1)} />
      <Card title="Couples with a pass" className="mt-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <Chips label="Status" value={status} onChange={setStatus} options={["ACTIVE", "EXPIRED", "CANCELLED", "ALL"].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() }))} />
          <form
            className="ml-auto flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(q.trim());
            }}
          >
            <input className="field h-9 w-56" placeholder="Name, 7-digit ID or couple #" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button size="sm" type="submit">
              <Search className="h-3.5 w-3.5" /> Search
            </Button>
          </form>
        </div>
        {subs.error ? <ErrorNote>{subs.error}</ErrorNote> : null}
        {!subs.data ? (
          <Loading />
        ) : subs.data.length === 0 ? (
          <Empty>No passes here.</Empty>
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="text-[11px] tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-4 py-2">Couple</th>
                  <th className="px-2 py-2">Plan</th>
                  <th className="px-2 py-2">Ends</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Pair</th>
                  <th className="px-4 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {subs.data.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold">
                        {s.nameA ?? s.userA} ❤ {s.nameB ?? s.userB}
                      </p>
                      <p className="text-[11px] text-muted">
                        #{s.coupleId} · {s.publicA} / {s.publicB} {s.cpEnded ? "· CP ended" : ""}
                      </p>
                    </td>
                    <td className="px-2 py-2.5">{s.planName ?? "—"}</td>
                    <td className="px-2 py-2.5 whitespace-nowrap">{new Date(s.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td className="px-2 py-2.5">
                      <Badge tone={s.status === "ACTIVE" ? "ok" : s.status === "EXPIRED" ? "muted" : "coral"}>{s.status}</Badge>
                    </td>
                    <td className="px-2 py-2.5">
                      <select className="field h-8 w-32 text-xs" value={s.pairOverride} disabled={s.cpEnded} onChange={(e) => void act("Pair saved", `/api/v1/admin/couples/${s.coupleId}/pair-variant`, { pairVariant: e.target.value || null })}>
                        <option value="">From genders</option>
                        <option value="GIRL_BOY">Girl + Boy</option>
                        <option value="BOY_BOY">Boy + Boy</option>
                        <option value="GIRL_GIRL">Girl + Girl</option>
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      {!s.cpEnded ? (
                        <span className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="gold"
                            onClick={() => {
                              const d = window.prompt("Add how many days?", "30");
                              if (d && Number(d) > 0) void act("Pass extended", `${BASE}/subscriptions/${s.coupleId}/extend`, { days: Number(d) });
                            }}
                          >
                            Extend
                          </Button>
                          {s.status === "ACTIVE" ? (
                            <Button size="sm" variant="danger" onClick={() => window.confirm("End this pass now? The room closes and both lose the rewards. No refund.") && void act("Pass revoked", `${BASE}/subscriptions/${s.coupleId}/revoke`)}>
                              Revoke
                            </Button>
                          ) : null}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/** Give a pass to a CP couple without a payment (found by name or ID). */
function GrantCard({ plans, onDone }: { plans: Plan[]; onDone: () => void }) {
  const { toast } = useAdmin();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ coupleId: number; nameA?: string; publicA?: number; nameB?: string; publicB?: number }[] | null>(null);
  const [planId, setPlanId] = useState<number | null>(null);
  const plan = useMemo(() => plans.find((p) => p.id === planId) ?? plans[0], [plans, planId]);
  const search = async () => {
    try {
      setFound(await apiRequest(`${BASE}/couples?q=${encodeURIComponent(q.trim())}`));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't search", "error");
    }
  };
  const grant = async (coupleId: number) => {
    if (!plan || !window.confirm(`Give ${plan.name} (${plan.days} days) to couple #${coupleId} for free?`)) return;
    try {
      await apiRequest(`${BASE}/subscriptions/${coupleId}/grant`, { method: "POST", body: { planId: plan.id } });
      toast("Pass given");
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't give it", "error");
    }
  };
  return (
    <Card title={<span className="flex items-center gap-2"><Crown className="h-4 w-4 text-gold" /> Give a pass</span>}>
      <div className="flex flex-wrap items-end gap-2 p-4">
        <input className="field h-9 w-64" placeholder="Partner's name or 7-digit ID" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void search()} />
        <Button size="sm" onClick={() => void search()}>
          <Search className="h-3.5 w-3.5" /> Find couple
        </Button>
        <select className="field h-9 w-44" value={plan?.id ?? ""} onChange={(e) => setPlanId(Number(e.target.value))}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.days} days
            </option>
          ))}
        </select>
      </div>
      {found ? (
        found.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {found.map((c) => (
              <li key={c.coupleId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="flex-1">
                  {c.nameA} ❤ {c.nameB} <span className="text-xs text-muted">#{c.coupleId} · {c.publicA} / {c.publicB}</span>
                </span>
                <Button size="sm" variant="gold" onClick={() => void grant(c.coupleId)}>
                  Give {plan?.name}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No live CP couple found.</Empty>
        )
      ) : null}
    </Card>
  );
}

