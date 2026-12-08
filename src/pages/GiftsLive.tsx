/**
 * Gifts, live from the backend (/api/v1/admin/manage/gifts).
 *
 * Add a gift with its name, price in coins, category and order, then its files:
 * a picture (PNG, JPG or JPEG), an animation (SVGA or MP4) and a sound (MP3).
 * A gift goes on sale once it has a picture. Super Admins, Admins and
 * Moderators manage gifts; only Super Admins can delete one.
 */
import { useEffect, useMemo, useState } from "react";
import { Coins, Pencil, Plus, Trash2 } from "lucide-react";
import { useAdmin } from "../context";
import { apiRequest, apiUpload } from "../lib/api";
import { Badge, Button, Card, Chips, Empty, fmtCoins, Loading, Modal, NumberField, PageHeader, Toggle } from "../components/ui";
import { ConfirmDialog, Field, ListProblem, SearchBox, useList } from "../components/WalletParts";
import { TagTypesCard } from "../components/TagTypes";
import { mediaHref, MediaPreview, UploadSlot } from "../components/MediaParts";
import { giftCatalogService, type ServerGift } from "../services/giftCatalogService";
import { GiftCategoriesDialog, useGiftCategories, type GiftCategory } from "../components/GiftCategories";

type Dialog = { kind: "add" } | { kind: "edit"; id: string } | { kind: "delete"; gift: ServerGift } | null;

export function GiftsLivePage() {
  const { version, can } = useAdmin();
  const list = useList(() => giftCatalogService.list(), version);
  const [dialog, setDialog] = useState<Dialog>(null);
  const { cats, reload: reloadCats } = useGiftCategories();
  const [catsOpen, setCatsOpen] = useState(false);
  const [cat, setCat] = useState<string | null>(null);
  const [q, setQ] = useState("");
  /** Edits made in the dialog show at once, before the list reloads. */
  const [local, setLocal] = useState<Record<string, ServerGift>>({});
  const gifts = useMemo(() => (list.data ?? []).map((g) => local[g.id] ?? g), [list.data, local]);
  const shown = gifts.filter((g) => (!cat || g.category === cat) && (!q || `${g.name} ${g.id}`.toLowerCase().includes(q.toLowerCase())));
  const editing = dialog?.kind === "edit" ? (gifts.find((g) => g.id === dialog.id) ?? null) : null;
  const put = (g: ServerGift) => setLocal((m) => ({ ...m, [g.id]: g }));
  // Which gifts send a server-wide notification (only these, whatever the count)
  const [announced, setAnnounced] = useState<Set<string>>(new Set());
  const { toast } = useAdmin();
  useEffect(() => {
    apiRequest<string[]>("/api/v1/admin/manage/gifts/announce")
      .then((ids) => setAnnounced(new Set(ids)))
      .catch(() => undefined);
  }, [version]);
  // Per gift: how much Charm and how many lucky coins it triggers, each as a min and max (random in between)
  type Trig = { charmMin: number | null; charmMax: number | null; coinMin: number | null; coinMax: number | null };
  const [trigs, setTrigs] = useState<Record<string, Trig>>({});
  useEffect(() => {
    apiRequest<Record<string, Trig>>("/api/v1/admin/manage/gifts/triggers")
      .then((m) => setTrigs(m ?? {}))
      .catch(() => undefined);
  }, [version]);
  const saveTrig = async (id: string, next: Trig) => {
    try {
      await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(id)}/triggers`, { method: "PUT", body: next });
      setTrigs((m) => ({ ...m, [id]: next }));
      toast("Saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save", "error");
    }
  };
  // Charm a gift earns a CP couple when the partners send it to each other (blank = 1 per 10 coins)
  const [cpCharms, setCpCharms] = useState<Record<string, number>>({});
  useEffect(() => {
    apiRequest<Record<string, number>>("/api/v1/admin/manage/gifts/cp-charm")
      .then((m) => setCpCharms(m ?? {}))
      .catch(() => undefined);
  }, [version]);
  const saveCpCharm = async (id: string, raw: string) => {
    const v = raw.trim() === "" ? null : Math.max(0, Math.round(Number(raw)));
    if (v !== null && !Number.isFinite(v)) return;
    if ((cpCharms[id] ?? null) === v) return;
    try {
      await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(id)}/cp-charm`, { method: "PUT", body: { charm: v } });
      setCpCharms((m) => {
        const n = { ...m };
        if (v === null) delete n[id];
        else n[id] = v;
        return n;
      });
      toast(v === null ? "CP Charm back to 1 per 10 coins" : `CP Charm set to ${v}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save");
    }
  };
  // The VIP level a gift needs (VIP 3, VIP 5 ...): it unlocks level by level in the app
  const [vipLevels, setVipLevels] = useState<Record<string, number>>({});
  useEffect(() => {
    apiRequest<Record<string, number>>("/api/v1/admin/manage/gifts/vip-levels")
      .then((m) => setVipLevels(m ?? {}))
      .catch(() => undefined);
  }, [version]);
  const saveVipLevel = async (id: string, level: number | null) => {
    setVipLevels((m) => {
      const n = { ...m };
      if (level) n[id] = level;
      else delete n[id];
      return n;
    });
    try {
      await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(id)}/vip-level`, { method: "PUT", body: { vipLevel: level } });
      toast(level ? `Now unlocks at VIP${level}` : "Anyone can send it now");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save");
    }
  };

  // Per gift: an extra perk line ("VR Bullet Screen") and an Avatar Frame the sender gets in their Bag
  type Perk = { frameUrl?: string | null; frameDays?: number | null; perk?: string | null };
  const [perks, setPerks] = useState<Record<string, Perk>>({});
  const loadPerks = () =>
    apiRequest<Record<string, Perk>>("/api/v1/admin/manage/gifts/perks")
      .then((m) => setPerks(m ?? {}))
      .catch(() => undefined);
  useEffect(() => {
    void loadPerks();
  }, [version]);
  const [frameBusy, setFrameBusy] = useState<string | null>(null);
  const savePerk = async (id: string, text: string) => {
    if (text === (perks[id]?.perk ?? "")) return;
    try {
      await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(id)}/perk`, { method: "PUT", body: { text } });
      toast(text ? "Perk line saved" : "Perk line removed");
      void loadPerks();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save");
    }
  };
  const uploadFrame = async (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    form.append("days", String(perks[id]?.frameDays ?? 7));
    setFrameBusy(id);
    try {
      await apiUpload(`/api/v1/admin/manage/gifts/${encodeURIComponent(id)}/frame`, form).promise;
      toast("Avatar Frame added to this gift");
      void loadPerks();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't upload the frame");
    } finally {
      setFrameBusy(null);
    }
  };
  const saveFrameDays = async (id: string, raw: string) => {
    const days = Number(raw);
    if (!days || days === perks[id]?.frameDays) return;
    try {
      await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(id)}/frame`, { method: "PUT", body: { days } });
      toast(`Frame now lasts ${days} days per gift`);
      void loadPerks();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save");
    }
  };
  const removeFrame = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(id)}/frame`, { method: "DELETE" });
      toast("Frame removed from this gift");
      void loadPerks();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't remove it");
    }
  };

  const setAnnounce = async (id: string, on: boolean) => {
    setAnnounced((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
    try {
      await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(id)}/announce`, { method: "PUT", body: { announce: on } });
      toast(on ? "Server notification on for this gift" : "Server notification off");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save");
    }
  };

  return (
    <>
      <PageHeader
        title="Gifts"
        sub="Live from the server. Add gifts with a picture, an SVGA or MP4 animation and an MP3 sound, set prices, and choose what's on sale."
        right={
          <span className="flex gap-2">
            <Button onClick={() => setCatsOpen(true)}>Categories</Button>
            <Button variant="primary" onClick={() => setDialog({ kind: "add" })}>
              <Plus className="h-4 w-4" /> Add gift
            </Button>
          </span>
        }
      />
      <LuckyCard />
      <TagTypesCard canSave={can("catalog.delete")} />
      <TagSlotsCard />
      <MusicSongsCard />
      {list.error ? <ListProblem error={list.error} onRetry={list.retry} /> : null}
      <Card
        title={list.data ? `${gifts.length} gifts · ${gifts.filter((g) => g.active).length} on sale` : "Gifts"}
        action={<SearchBox value={q} onChange={setQ} label="Search gifts" />}
      >
        <div className="border-b border-line px-4 py-3">
          <Chips label="Category" value={cat} onChange={setCat} options={[{ value: null, label: "All" }, ...cats.map((c) => ({ value: c.name, label: c.kind === "VIP" ? `👑 ${c.name}` : c.kind === "CP" ? `💞 ${c.name}` : c.name }))]} />
        </div>
        {list.loading && !list.data ? (
          <Loading />
        ) : !shown.length ? (
          <Empty>{gifts.length ? "No gifts match." : "No gifts yet. Add the first one."}</Empty>
        ) : (
          <ul className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((g) => (
              <li key={g.id} className={`flex gap-3 rounded-2xl border border-line bg-ink/40 p-3 ${g.active ? "" : "opacity-70"}`}>
                <MediaPreview media={{ url: g.imageUrl, format: null }} size={64} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{g.name}</p>
                  <p className="flex items-center gap-1 text-sm text-gold">
                    <Coins className="h-3.5 w-3.5" aria-hidden /> {fmtCoins(g.price)}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <Badge tone={g.active ? "ok" : "muted"}>{g.active ? "On sale" : "Off"}</Badge>
                    <Badge>{g.category}</Badge>
                    {g.animationFormat ? <Badge tone="info">{g.animationFormat}</Badge> : null}
                    {g.soundUrl ? <Badge tone="gold">MP3</Badge> : null}
                  </div>
                  <TriggerInputs key={`${g.id}-${JSON.stringify(trigs[g.id] ?? null)}`} gift={g} value={trigs[g.id]} onSave={(v) => void saveTrig(g.id, v)} />
                  <div className="mt-2 flex items-center gap-2">
                    <label className="text-xs font-semibold text-muted" htmlFor={`cpcharm-${g.id}`}>
                      CP Charm
                    </label>
                    <input
                      id={`cpcharm-${g.id}`}
                      key={`cp-${g.id}-${cpCharms[g.id] ?? ""}`}
                      className="field h-8 w-24 py-1 text-sm"
                      inputMode="numeric"
                      placeholder={String(Math.floor(g.price / 10))}
                      defaultValue={cpCharms[g.id] ?? ""}
                      onBlur={(e) => void saveCpCharm(g.id, e.target.value.replace(/\D/g, ""))}
                      aria-label={`CP Charm for ${g.name}`}
                    />
                    <span className="text-[11px] text-muted">when sent to a CP</span>
                  </div>
                  <div className="mt-2">
                    <Toggle checked={announced.has(g.id)} onChange={(v) => void setAnnounce(g.id, v)} label="Server notification" hint="Everyone sees a banner when someone sends it" />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="w-[70px] text-xs font-semibold text-muted">VIP unlock</span>
                    <select className="field h-8 w-36 text-xs" value={vipLevels[g.id] ?? ""} onChange={(e) => void saveVipLevel(g.id, e.target.value ? Number(e.target.value) : null)} aria-label={`VIP level needed for ${g.name}`}>
                      <option value="">Anyone (no VIP)</option>
                      {Array.from({ length: 11 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          VIP{n} and above
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-muted">badge + lock in the gift panel</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="w-[70px] text-xs font-semibold text-muted">Perk line</span>
                    <input
                      key={perks[g.id]?.perk ?? ""}
                      className="field h-8 min-w-0 flex-1 text-xs"
                      maxLength={60}
                      placeholder="e.g. VR Bullet Screen (optional)"
                      defaultValue={perks[g.id]?.perk ?? ""}
                      onBlur={(e) => void savePerk(g.id, e.target.value.trim())}
                      aria-label={`Perk line for ${g.name}`}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="w-[70px] text-xs font-semibold text-muted">Avatar Frame</span>
                    {perks[g.id]?.frameUrl ? (
                      <>
                        <Badge tone="gold">Frame on</Badge>
                        <input
                          key={perks[g.id]?.frameDays ?? 7}
                          className="field h-8 w-16 text-xs"
                          inputMode="numeric"
                          defaultValue={perks[g.id]?.frameDays ?? 7}
                          onBlur={(e) => void saveFrameDays(g.id, e.target.value.replace(/\D/g, ""))}
                          aria-label={`Frame days for ${g.name}`}
                        />
                        <span className="text-[11px] text-muted">days per gift</span>
                        <Button size="sm" variant="danger" onClick={() => void removeFrame(g.id)} aria-label={`Remove frame from ${g.name}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : (
                      <span className="text-[11px] text-muted">None</span>
                    )}
                    <label className={`cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-line ${frameBusy === g.id ? "pointer-events-none opacity-50" : ""}`}>
                      {frameBusy === g.id ? "Uploading…" : perks[g.id]?.frameUrl ? "Replace .svga" : "Add frame .svga"}
                      <input
                        type="file"
                        accept=".svga"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void uploadFrame(g.id, f);
                        }}
                      />
                    </label>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">The sender gets the frame in their Bag (days × gifts sent). The app shows it with Charm and coins above the gifts.</p>
                </div>
                <div className="flex shrink-0 flex-col gap-1.5">
                  <Button size="sm" onClick={() => setDialog({ kind: "edit", id: g.id })} aria-label={`Edit ${g.name}`}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  {can("catalog.delete") ? (
                    <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "delete", gift: g })} aria-label={`Delete ${g.name}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <GiftCategoriesDialog open={catsOpen} onClose={() => setCatsOpen(false)} cats={cats} onChanged={() => void reloadCats()} />
      <Modal open={dialog?.kind === "add"} onClose={() => setDialog(null)} title="Add a gift" wide>
        {dialog?.kind === "add" ? (
          <GiftDetails
            cats={cats}
            gift={null}
            onSaved={(g) => {
              put(g);
              setDialog({ kind: "edit", id: g.id });
            }}
          />
        ) : null}
      </Modal>
      <Modal open={Boolean(editing)} onClose={() => setDialog(null)} title={editing ? `Edit ${editing.name}` : ""} wide>
        {editing ? <GiftEditor key={editing.id} cats={cats} gift={editing} onChange={put} onClose={() => setDialog(null)} /> : null}
      </Modal>
      {dialog?.kind === "delete" ? <DeleteGift gift={dialog.gift} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

/** Name, price, category, order. New gifts start off sale until they have a picture. */
function GiftDetails({ gift, onSaved, cats }: { gift: ServerGift | null; onSaved: (g: ServerGift) => void; cats: GiftCategory[] }) {
  const { toast, changed } = useAdmin();
  const [name, setName] = useState(gift?.name ?? "");
  const [price, setPrice] = useState(gift?.price ?? 1000);
  const [category, setCategory] = useState(gift?.category ?? "Popular");
  const [order, setOrder] = useState(gift?.sortOrder ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = !gift || name !== gift.name || price !== gift.price || category !== gift.category || order !== gift.sortOrder;

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError("Give the gift a name.");
    if (!(price >= 1)) return setError("Set a price of at least 1 coin.");
    setBusy(true);
    try {
      const body = { name: name.trim(), price, category, sortOrder: order };
      const g = gift ? await giftCatalogService.update(gift.id, body) : await giftCatalogService.create({ ...body, sortOrder: order || undefined, active: false });
      toast(gift ? "Gift saved" : "Gift added. Now upload its picture.");
      changed();
      onSaved(g);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the gift.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <Field id="gift-name" label="Gift name">
        <input id="gift-name" className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Golden Lotus" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="gift-price" label="Price (coins)">
          <NumberField id="gift-price" value={price} onChange={setPrice} suffix="coins" />
        </Field>
        <Field id="gift-order" label="Order" hint={gift ? undefined : "0 = at the end"}>
          <NumberField id="gift-order" value={order} onChange={setOrder} />
        </Field>
      </div>
      <Field id="gift-cat" label="Category">
        <select id="gift-cat" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
          {cats.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
              {c.kind === "VIP" ? " (VIP gifts)" : c.kind === "CP" ? " (CP gifts)" : ""}
            </option>
          ))}
        </select>
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-[#ff9095]">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button variant="primary" busy={busy} disabled={!dirty} onClick={save}>
          {gift ? "Save details" : "Add gift"}
        </Button>
      </div>
    </div>
  );
}

/** How big the video animation plays in the app: full screen, or a shape that floats across the width. */
const SIZE_PRESETS: { label: string; ratio: string }[] = [
  { label: "Full screen", ratio: "" },
  { label: "Savanna King", ratio: "510 / 534" },
  { label: "Sunset Romance", ratio: "510 / 704" },
  { label: "Star Prince", ratio: "510 / 604" },
  { label: "City Fireworks", ratio: "510 / 756" },
  { label: "Crystal Palace", ratio: "510 / 798" },
];

export function AnimationSize({ gift, onChange }: { gift: ServerGift; onChange: (g: ServerGift) => void }) {
  const { toast, changed } = useAdmin();
  const [ratio, setRatio] = useState(gift.animationRatio ?? "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await giftCatalogService.setDisplay(gift.id, ratio.trim());
      onChange({ ...gift, animationRatio: ratio.trim() || null });
      changed();
      toast("Animation size saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save the size.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2.5 border-t border-line pt-4">
      <p className="label">Animation size in the app</p>
      <div className="flex flex-wrap items-center gap-2">
        <select className="field max-w-[220px]" value={SIZE_PRESETS.some((p) => p.ratio === ratio) ? ratio : "custom"} onChange={(e) => e.target.value !== "custom" && setRatio(e.target.value)}>
          {SIZE_PRESETS.map((p) => (
            <option key={p.label} value={p.ratio}>
              {p.label}
              {p.ratio ? ` (${p.ratio})` : ""}
            </option>
          ))}
          <option value="custom">Custom…</option>
        </select>
        <input className="field w-32" value={ratio} onChange={(e) => setRatio(e.target.value)} placeholder="510 / 534" aria-label="Width / height" />
        <Button variant="primary" busy={busy} disabled={ratio.trim() === (gift.animationRatio ?? "")} onClick={save}>
          Save size
        </Button>
      </div>
      <p className="text-xs text-muted">Empty plays it full screen. A shape like 510 / 534 (width / height) floats it across the width, like Savanna King.</p>
    </div>
  );
}

type HomeFx = { homeUrl?: string | null; homeFormat?: string | null; homeOn?: boolean };

/** The Home animation the receiver of this gift gets on their profile: 24 hours per gift, kept in their Bag. */
function HomeAnimation({ giftId }: { giftId: string }) {
  const { toast } = useAdmin();
  const [fx, setFx] = useState<HomeFx | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = `/api/v1/admin/manage/gifts/${encodeURIComponent(giftId)}/home-animation`;
  const err = (m: string) => toast(m, "error");
  useEffect(() => {
    let live = true;
    apiRequest<Record<string, HomeFx>>("/api/v1/admin/manage/gifts/perks")
      .then((m) => {
        if (!live) return;
        const f = m?.[giftId] ?? {};
        setFx(f);
        setOpen(f.homeOn === true);
      })
      .catch((e) => live && toast(e instanceof Error ? e.message : "Couldn't load the home animation.", "error"));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giftId]);

  const flip = async (on: boolean) => {
    // Nothing uploaded yet: the switch only opens the upload box; uploading turns it on
    if (!fx?.homeUrl) return setOpen(on);
    setBusy(true);
    try {
      await apiRequest(url, { method: "PUT", body: { on } });
      setFx({ ...fx, homeOn: on });
      setOpen(on);
      toast(on ? "Home animation on" : "Home animation off");
    } catch (e) {
      err(e instanceof Error ? e.message : "Couldn't change it.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5 border-t border-line pt-4">
      <Toggle checked={open} disabled={busy || !fx} onChange={(v) => void flip(v)} label="Add home animation" hint="Plays on the receiver's profile for 24 hours. Each one more of this gift adds 24 hours. It goes to their Bag, where they can wear it or take it off." />
      {open && fx ? (
        <>
          <UploadSlot<HomeFx>
            label="Home animation"
            hint="SVGA, MP4, PNG, JPG, WEBP or GIF · animations up to 100 MB, pictures 10 MB · 1080 × 2340"
            exts={["svga", "mp4", "png", "jpg", "jpeg", "webp", "gif"]}
            current={{ url: fx.homeUrl ?? null, format: fx.homeFormat ?? null }}
            upload={(f, p) => {
              const form = new FormData();
              form.append("file", f);
              return apiUpload<HomeFx>(url, form, p);
            }}
            onDone={(r) => {
              setFx(r);
              toast("Home animation on");
            }}
            onRemove={async () => {
              await apiRequest(url, { method: "DELETE" });
              setFx({});
              setOpen(false);
              toast("Home animation removed");
            }}
            onError={err}
          />
          <p className="text-[11px] text-muted">Best: an SVGA with a see-through background. MP4 and JPG have no see-through parts, so they cover the top of the profile.</p>
        </>
      ) : null}
    </div>
  );
}

function GiftEditor({ gift, onChange, onClose, cats }: { gift: ServerGift; onChange: (g: ServerGift) => void; onClose: () => void; cats: GiftCategory[] }) {
  const { toast, changed } = useAdmin();
  const [busy, setBusy] = useState(false);
  const done = (g: ServerGift, msg: string) => {
    onChange(g);
    changed();
    toast(msg);
  };
  const err = (m: string) => toast(m, "error");
  const setActive = async (active: boolean) => {
    setBusy(true);
    try {
      done(await giftCatalogService.update(gift.id, { active }), active ? "On sale in the app" : "Taken off sale");
    } catch (e) {
      err(e instanceof Error ? e.message : "Couldn't change it.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <GiftDetails cats={cats} gift={gift} onSaved={onChange} />
      {gift.animationUrl && gift.animationFormat === "MP4" ? <AnimationSize gift={gift} onChange={onChange} /> : null}
      <div className="space-y-2.5 border-t border-line pt-4">
        <p className="label">Files</p>
        <UploadSlot
          label="Picture (required)"
          hint="PNG, JPG or JPEG · up to 10 MB · shown in the gift panel"
          exts={["png", "jpg", "jpeg"]}
          current={{ url: gift.imageUrl, format: null }}
          upload={(f, p) => giftCatalogService.upload(gift.id, "image", f, p)}
          onDone={(g) => done(g, "Picture uploaded")}
          onError={err}
        />
        <UploadSlot
          label="Animation"
          hint="SVGA or MP4 · up to 100 MB · plays when the gift is sent"
          exts={["svga", "mp4"]}
          current={{ url: gift.animationUrl, format: gift.animationFormat }}
          upload={(f, p) => giftCatalogService.upload(gift.id, "animation", f, p)}
          onDone={(g) => done(g, "Animation uploaded")}
          onRemove={async () => done(await giftCatalogService.removeFile(gift.id, "animation"), "Animation removed")}
          onError={err}
        />
        <UploadSlot
          label="Sound"
          hint="MP3 or M4A · up to 20 MB · plays with the animation"
          exts={["mp3", "m4a"]}
          current={{ url: gift.soundUrl, format: gift.soundUrl ? gift.soundUrl.toLowerCase().endsWith(".m4a") ? "M4A" : "MP3" : null }}
          upload={(f, p) => giftCatalogService.upload(gift.id, "sound", f, p)}
          onDone={(g) => done(g, "Sound uploaded")}
          onRemove={async () => done(await giftCatalogService.removeFile(gift.id, "sound"), "Sound removed")}
          onError={err}
        />
        {gift.soundUrl ? <audio src={mediaHref(gift.soundUrl) ?? undefined} controls className="w-full" /> : null}
      </div>
      <HomeAnimation giftId={gift.id} />
      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <Toggle
          checked={gift.active}
          disabled={busy || (!gift.active && !gift.imageUrl)}
          onChange={setActive}
          label="On sale"
          hint={gift.imageUrl ? "People can send it in the app" : "Upload a picture first"}
        />
        <Button onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}

function DeleteGift({ gift, onClose }: { gift: ServerGift; onClose: () => void }) {
  const { toast, changed } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await giftCatalogService.remove(gift.id);
      toast(`${gift.name} deleted`);
      changed();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete it.");
      setBusy(false);
    }
  };
  return (
    <ConfirmDialog open title={`Delete ${gift.name}?`} confirmLabel="Delete gift" busy={busy} error={error} onConfirm={go} onClose={onClose}>
      It's removed from the app and its files are deleted. Gifts already sent stay in people's history. To hide it for now, turn off “On sale” instead.
    </ConfirmDialog>
  );
}


type TrigValue = { charmMin: number | null; charmMax: number | null; coinMin: number | null; coinMax: number | null };

/** Charm and lucky coins a gift triggers: a minimum and a maximum, and a random number in between each time. */
function TriggerInputs({ gift, value, onSave }: { gift: ServerGift; value?: TrigValue; onSave: (v: TrigValue) => void }) {
  const [f, setF] = useState({ cMin: value?.charmMin ?? "", cMax: value?.charmMax ?? "", kMin: value?.coinMin ?? "", kMax: value?.coinMax ?? "" } as Record<"cMin" | "cMax" | "kMin" | "kMax", string | number>);
  const num = (v: string | number) => (String(v).trim() === "" ? null : Math.max(0, Math.round(Number(v))));
  const commit = () => {
    const next = { charmMin: num(f.cMin), charmMax: num(f.cMax), coinMin: num(f.kMin), coinMax: num(f.kMax) };
    const same = next.charmMin === (value?.charmMin ?? null) && next.charmMax === (value?.charmMax ?? null) && next.coinMin === (value?.coinMin ?? null) && next.coinMax === (value?.coinMax ?? null);
    if (!same) onSave(next);
  };
  const box = (k: "cMin" | "cMax" | "kMin" | "kMax", ph: string, label: string) => (
    <input
      className="field h-8 w-[84px] py-1 text-sm"
      inputMode="numeric"
      placeholder={ph}
      value={f[k]}
      onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value.replace(/\D/g, "") }))}
      onBlur={commit}
      aria-label={`${label} for ${gift.name}`}
    />
  );
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex items-center gap-1.5">
        <span className="w-[70px] text-xs font-semibold text-muted">Lucky coins</span>
        {box("kMin", "min", "Lucky coins minimum")}
        <span className="text-muted">–</span>
        {box("kMax", "max", "Lucky coins maximum")}
      </div>
      <div className="flex items-center gap-1.5">
        <span className="w-[70px] text-xs font-semibold text-muted">Charm</span>
        {box("cMin", `${Math.floor(gift.price / 5)}`, "Charm minimum")}
        <span className="text-muted">–</span>
        {box("cMax", `${Math.floor(gift.price / 5)}`, "Charm maximum")}
      </div>
      <p className="text-[11px] text-muted">A random number from min to max each time it is sent. Leave empty for the default.</p>
    </div>
  );
}


type LuckTier = { name: string; minPct: number | string; maxPct: number | string; chance: number | string };
type Lucky = { enabled: boolean; chancePercent: number; defaultMin: number; defaultMax: number; highChance: number; middleChance: number; minGiftCoins: number; dailyCap: number; pairDailyLimit: number; coinsPerCharm: number; tiers: string; mode: "RETURN" | "RANGE"; payee: "RECEIVER" | "SENDER"; returnTiers: LuckTier[] };
type LuckyLog = { todayCount: number; todayCoins: number; recent: { id: number; receiver?: string; receiverId: number; sender?: string; senderId?: number; giftId?: string; count: number; giftCoins: number; amount: number; luckName?: string; returnPct?: number; paidToName?: string; paidTo?: number; createdAt: string }[] };

/** Fields that apply in both modes (Charm rate and the limits). */
const LUCKY_COMMON: (keyof Lucky)[] = ["coinsPerCharm", "minGiftCoins", "dailyCap", "pairDailyLimit"];

const LUCKY_FIELDS: { key: keyof Lucky; label: string; hint?: string }[] = [
  { key: "coinsPerCharm", label: "Coins = 1 Charm (every gift in rooms)", hint: "5 means a 2,000 coin gift gives 400 Charm. This is locked for every gift. 0 = use each gift's own Charm numbers." },
  { key: "chancePercent", label: "Chance a gift is lucky (%)", hint: "100 = every gift can be lucky." },
  { key: "defaultMin", label: "Least lucky coins", hint: "Used when a gift has no range of its own." },
  { key: "defaultMax", label: "Most lucky coins" },
  { key: "highChance", label: "Big win chance (%)", hint: "Top third of the range." },
  { key: "middleChance", label: "Middle win chance (%)", hint: "Middle third; the rest are small wins." },
  { key: "minGiftCoins", label: "Gift must cost at least (coins)", hint: "Smaller gifts never pay lucky coins. 0 = all gifts." },
  { key: "dailyCap", label: "Most per person per day (coins)", hint: "Stops coin farming between two accounts. 0 = no limit." },
  { key: "pairDailyLimit", label: "Lucky wins per sender and receiver per day", hint: "0 = no limit." },
];

/** Chance by gift price: "gift costs at least X coins → Y% chance". A dearer gift can be given a bigger chance. */
function TierEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const rows = value ? value.split(";").map((p) => p.split(":")) : [];
  const write = (r: string[][]) => onChange(r.filter((x) => x[0] !== "" && x[1] !== "").map((x) => `${x[0]}:${x[1]}`).join(";"));
  const set = (i: number, j: number, val: string) => {
    const next = rows.map((r) => [...r]);
    next[i][j] = val.replace(/[^\d.]/g, "");
    onChange(next.map((x) => `${x[0]}:${x[1]}`).join(";"));
  };
  return (
    <div className="sm:col-span-2">
      <p className="label">Chance by gift price</p>
      <p className="mb-2 text-xs text-muted">A gift that costs at least this many coins (one gift) gets that chance. The highest price it reaches is used; gifts under every row use the plain chance above. Example: 0 coins → 5%, 10,000 → 15%, 50,000 → 40%.</p>
      {rows.map((r, i) => (
        <div key={i} className="mb-2 flex items-center gap-2">
          <span className="text-xs text-muted">Costs at least</span>
          <input className="field h-9 w-32" inputMode="numeric" value={r[0]} onChange={(e) => set(i, 0, e.target.value)} aria-label="Gift price" />
          <span className="text-xs text-muted">coins → chance</span>
          <input className="field h-9 w-20" inputMode="decimal" value={r[1]} onChange={(e) => set(i, 1, e.target.value)} aria-label="Chance percent" />
          <span className="text-xs text-muted">%</span>
          <Button size="sm" onClick={() => write(rows.filter((_, k) => k !== i))}>
            Remove
          </Button>
        </div>
      ))}
      <Button size="sm" onClick={() => onChange(value ? `${value};0:0` : "0:0")}>
        + Add price rule
      </Button>
    </div>
  );
}

/**
 * The luck table: each row is a category with the part of the gift's price it pays back (a random % between min and max)
 * and its chance. Chances must add up to 100.
 */
function ReturnTierEditor({ rows, onChange }: { rows: LuckTier[]; onChange: (r: LuckTier[]) => void }) {
  const total = rows.reduce((a, r) => a + (Number(r.chance) || 0), 0);
  const set = (i: number, k: keyof LuckTier, val: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: k === "name" ? val.slice(0, 40) : val.replace(/[^\d.]/g, "") } : r)));
  const ok = Math.abs(total - 100) < 0.01;
  return (
    <div className="sm:col-span-2">
      <p className="label">Luck table</p>
      <p className="mb-2 text-xs text-muted">
        Every gift draws one row by its chance and pays a random % of that gift&apos;s own price between min and max. Example: a 1,000 coin gift in &quot;Good Luck&quot; (5%–10%) pays 50 to 100 coins. A dearer gift pays more, and every gift pays a different amount.
      </p>
      <div className="scroll-thin overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[520px] text-left text-xs">
          <thead className="bg-surface text-[11px] tracking-wide text-muted uppercase">
            <tr>
              <th className="px-2 py-2">#</th>
              <th className="px-2 py-2">Luck category</th>
              <th className="px-2 py-2">Return % (min – max)</th>
              <th className="px-2 py-2">Chance %</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="px-2 py-1.5 text-muted">{i + 1}</td>
                <td className="px-2 py-1.5">
                  <input className="field h-9 w-40" value={r.name} onChange={(e) => set(i, "name", e.target.value)} aria-label={`Row ${i + 1} name`} />
                </td>
                <td className="px-2 py-1.5">
                  <span className="flex items-center gap-1">
                    <input className="field h-9 w-20" inputMode="decimal" value={String(r.minPct)} onChange={(e) => set(i, "minPct", e.target.value)} aria-label={`Row ${i + 1} minimum return percent`} />
                    <span className="text-muted">–</span>
                    <input className="field h-9 w-20" inputMode="decimal" value={String(r.maxPct)} onChange={(e) => set(i, "maxPct", e.target.value)} aria-label={`Row ${i + 1} maximum return percent`} />
                    <span className="text-muted">%</span>
                  </span>
                </td>
                <td className="px-2 py-1.5">
                  <input className="field h-9 w-20" inputMode="decimal" value={String(r.chance)} onChange={(e) => set(i, "chance", e.target.value)} aria-label={`Row ${i + 1} chance percent`} />
                </td>
                <td className="px-2 py-1.5 text-right">
                  <Button size="sm" onClick={() => onChange(rows.filter((_, k) => k !== i))}>
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
            <tr>
              <td />
              <td className="px-2 py-2 font-bold">Total</td>
              <td />
              <td className={`px-2 py-2 font-bold ${ok ? "text-gold" : "text-red-400"}`}>{Math.round(total * 100) / 100}%</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      {!ok ? <p className="mt-1 text-xs text-red-400">Chances must add up to 100% before saving.</p> : null}
      <div className="mt-2">
        <Button size="sm" onClick={() => onChange([...rows, { name: "New luck", minPct: 1, maxPct: 5, chance: 0 }])}>
          + Add luck row
        </Button>
      </div>
    </div>
  );
}

/** Lucky coins on gifts: the luck table (return % of the gift's price) or the old fixed range. Every rule is set here. */
function LuckyCard() {
  const { toast } = useAdmin();
  const [v, setV] = useState<Lucky | null>(null);
  const [log, setLog] = useState<LuckyLog | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const load = () => {
    apiRequest<Lucky>("/api/v1/admin/manage/gifts/lucky").then(setV).catch(() => undefined);
    apiRequest<LuckyLog>("/api/v1/admin/manage/gifts/lucky/log").then(setLog).catch(() => undefined);
  };
  useEffect(load, []);
  if (!v) return null;
  const save = async () => {
    setBusy(true);
    try {
      setV(await apiRequest<Lucky>("/api/v1/admin/manage/gifts/lucky", { method: "PUT", body: v }));
      toast("Saved");
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title="Lucky coins on gifts"
      className="mb-4"
      action={
        <span className="flex items-center gap-3">
          <Toggle checked={v.enabled} onChange={(on) => setV({ ...v, enabled: on })} label={v.enabled ? "On" : "Off"} />
          <Button size="sm" onClick={() => setOpen((o) => !o)}>
            {open ? "Hide rules" : "Rules"}
          </Button>
        </span>
      }
    >
      <div className="p-4">
        <p className="text-sm text-muted">
          {v.mode === "RETURN" ? "Every gift draws a luck category and pays back a random part of its own price" : "A random number of coins from a fixed range"}, to the {v.payee === "SENDER" ? "person who sends" : "person who receives"} the gift. Today: <b>{fmtCoins(log?.todayCount ?? 0)}</b> payouts, <b>{fmtCoins(log?.todayCoins ?? 0)}</b> coins. Press Save after changing the switch or any rule.
        </p>
        {open ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="lk-mode">
                How lucky coins are worked out
              </label>
              <select id="lk-mode" className="field h-10 w-full max-w-xs" value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value as Lucky["mode"] })}>
                <option value="RETURN">Luck table: % of the gift&apos;s price</option>
                <option value="RANGE">Old rule: fixed coin range</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="lk-payee">
                Who gets the lucky coins
              </label>
              <select id="lk-payee" className="field h-10 w-full max-w-xs" value={v.payee} onChange={(e) => setV({ ...v, payee: e.target.value as Lucky["payee"] })}>
                <option value="RECEIVER">The person who receives the gift</option>
                <option value="SENDER">The person who sends the gift</option>
              </select>
            </div>
            {v.mode === "RETURN" ? <ReturnTierEditor rows={v.returnTiers ?? []} onChange={(r) => setV({ ...v, returnTiers: r })} /> : null}
            {LUCKY_FIELDS.filter((f) => v.mode === "RANGE" || LUCKY_COMMON.includes(f.key)).map((f) => (
              <div key={f.key}>
                <label className="label" htmlFor={`lk-${f.key}`}>
                  {f.label}
                </label>
                <input id={`lk-${f.key}`} className="field h-10 w-44" inputMode="decimal" value={String(v[f.key])} onChange={(e) => setV({ ...v, [f.key]: e.target.value.replace(/[^\d.]/g, "") as unknown as number })} />
                {f.hint ? <p className="mt-1 text-xs text-muted">{f.hint}</p> : null}
              </div>
            ))}
            {v.mode === "RANGE" ? <TierEditor value={v.tiers ?? ""} onChange={(t) => setV({ ...v, tiers: t })} /> : null}
          </div>
        ) : null}
        <div className="mt-4 flex justify-end">
          <Button variant="gold" busy={busy} onClick={save}>
            Save
          </Button>
        </div>
        {log?.recent.length ? (
          <div className="scroll-thin mt-4 max-h-64 overflow-auto rounded-xl border border-line">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-surface text-[11px] tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-3 py-2">Sender → Receiver</th>
                  <th className="px-3 py-2">Gift</th>
                  <th className="px-3 py-2">Luck</th>
                  <th className="px-3 py-2">Lucky coins</th>
                  <th className="px-3 py-2">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {log.recent.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-1.5">
                      {r.sender ?? r.senderId ?? "?"} → {r.receiver ?? r.receiverId}
                    </td>
                    <td className="px-3 py-1.5">
                      {r.count}× {r.giftId} ({fmtCoins(r.giftCoins)})
                    </td>
                    <td className="px-3 py-1.5">{r.luckName ? `${r.luckName} · ${r.returnPct}%` : "—"}</td>
                    <td className="px-3 py-1.5 font-bold text-gold">
                      {fmtCoins(r.amount)}
                      {r.paidToName ? <span className="block text-[10px] font-normal text-muted">to {r.paidToName}</span> : null}
                    </td>
                    <td className="px-3 py-1.5">{new Date(r.createdAt).toLocaleString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

type TagRules = { baseSlots: number; maxSlots: number; slotPrice: number; vipBonus: boolean; unlimited: boolean };

/** BFF tags: how many tags a person can hold, and what opening an extra slot costs in coins. Everyone can hold many tags of the same type. */
function TagSlotsCard() {
  const { toast } = useAdmin();
  const [v, setV] = useState<TagRules | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    apiRequest<TagRules>("/api/v1/admin/tags/settings").then(setV).catch(() => undefined);
  }, []);
  if (!v) return null;
  const save = async () => {
    setBusy(true);
    try {
      setV(await apiRequest<TagRules>("/api/v1/admin/tags/settings", { method: "PUT", body: v }));
      toast("Saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save", "error");
    } finally {
      setBusy(false);
    }
  };
  const num = (k: keyof TagRules, label: string, hint: string) => (
    <div>
      <label className="label" htmlFor={`tg-${k}`}>
        {label}
      </label>
      <input id={`tg-${k}`} className="field h-10 w-44" inputMode="numeric" value={String(v[k])} onChange={(e) => setV({ ...v, [k]: Number(e.target.value.replace(/\D/g, "")) })} />
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </div>
  );
  return (
    <Card title="BFF tag slots" className="mb-4">
      <div className="p-4">
        <p className="text-sm text-muted">A person can hold many BFF tags, even several of the same type (Confidant, Apprentice, Sibling, Bro and sis, Brothers), each with a different person. Every tag uses one slot.</p>
        <div className="mt-4">
          <Toggle checked={v.unlimited} onChange={(on) => setV({ ...v, unlimited: on })} label="Unlimited BFF tags" hint="On: nobody runs out of slots, so the limits below don't apply and nothing is sold. Off: the slot rules below are used." />
        </div>
        <div className={`mt-4 grid gap-4 sm:grid-cols-2 ${v.unlimited ? "pointer-events-none opacity-40" : ""}`}>
          {num("baseSlots", "Free slots for everyone", "How many tags everyone can hold without paying.")}
          {num("maxSlots", "Most slots a person can have", "Free, bought and VIP slots together never go above this.")}
          {num("slotPrice", "Price of one extra slot (coins)", "Paid from the person's wallet when they open a slot. 0 = free.")}
          <div className="flex items-end">
            <Toggle checked={v.vipBonus} onChange={(on) => setV({ ...v, vipBonus: on })} label="Each VIP level adds a slot" />
          </div>
        </div>
        <div className="mt-4">
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            Save
          </Button>
        </div>
      </div>
    </Card>
  );
}

type MusicRow = { id: number; title: string; artist: string; duration: number; size_bytes: number; status: "LIVE" | "HIDDEN"; created_at: string; uploader?: string; uploader_email?: string };

/** Room music: the songs people uploaded (live for everyone at once). An admin can hide or delete one that breaks the rules. */
function MusicSongsCard() {
  const { toast } = useAdmin();
  const [rows, setRows] = useState<MusicRow[] | null>(null);
  const load = () => {
    apiRequest<MusicRow[]>("/api/v1/admin/music/songs").then(setRows).catch(() => setRows([]));
  };
  useEffect(load, []);
  if (!rows) return null;
  const act = async (id: number, what: "hide" | "show" | "delete") => {
    if (what === "delete" && !window.confirm("Delete this song for good?")) return;
    try {
      await apiRequest(`/api/v1/admin/music/songs/${id}${what === "delete" ? "" : `/${what}`}`, { method: what === "delete" ? "DELETE" : "PUT" });
      toast(what === "delete" ? "Song deleted" : what === "hide" ? "Song hidden" : "Song shown again");
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't do that", "error");
    }
  };
  return (
    <Card title={`Room music (${rows.length})`} className="mb-4">
      <div className="p-4">
        <p className="text-sm text-muted">Songs people uploaded go live for everyone at once. Hide one to take it out of the library (you can show it again), or delete it for good.</p>
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No songs uploaded yet.</p>
        ) : (
          <div className="scroll-thin mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-[11px] tracking-wide text-muted uppercase">
                <tr>
                  <th className="py-2 text-left font-bold">Song</th>
                  <th className="py-2 text-left font-bold">Uploaded by</th>
                  <th className="py-2 text-left font-bold">Size</th>
                  <th className="py-2 text-left font-bold">Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="py-2 pr-2">
                      <span className="font-semibold">{r.title}</span>
                      <span className="block text-xs text-muted">{r.artist}</span>
                    </td>
                    <td className="py-2 pr-2 text-xs">{r.uploader ?? "?"}<span className="block text-muted">{r.uploader_email}</span></td>
                    <td className="py-2 pr-2 text-xs">{(r.size_bytes / 1024 / 1024).toFixed(1)} MB</td>
                    <td className="py-2 pr-2"><Badge>{r.status === "LIVE" ? "Live" : "Hidden"}</Badge></td>
                    <td className="py-2 text-right">
                      <span className="inline-flex gap-1.5">
                        <Button size="sm" onClick={() => void act(r.id, r.status === "LIVE" ? "hide" : "show")}>{r.status === "LIVE" ? "Hide" : "Show"}</Button>
                        <Button size="sm" variant="danger" onClick={() => void act(r.id, "delete")}>Delete</Button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
