/**
 * Shop items when the panel is connected to the Spring Boot backend:
 * categories and products from /api/v1/admin/shop/*. The demo Shop (Shop.tsx) is used otherwise.
 */
import { useEffect, useMemo, useState } from "react";
import { Coins, FolderOpen, FolderPlus, ImageOff, Plus } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { AssetMedia, AssetUpload, useAsset, type AssetUploadState } from "../components/AssetUpload";
import { isMp4Ref, isSvgaRef } from "../services/shopAssetService";
import { Badge, Button, Card, Chips, Empty, ErrorNote, fmtCoins, Loading, Modal, PageHeader, timeAgo, Toggle, useLoad } from "../components/ui";
import { shopCategoryService, type CategoryInput, type ShopCategory } from "../services/shopCategoryService";
import { shopProductService, type ProductInput, type ShopProduct } from "../services/shopProductService";
import { giftCatalogService } from "../services/giftCatalogService";
import { AnimationSize } from "./GiftsLive";

type View = "products" | "categories";

const RARITIES = ["COMMON", "RARE", "EPIC", "LEGENDARY"];
const RARITY_TONE: Record<string, "gold" | "coral" | "info" | "muted"> = { LEGENDARY: "gold", EPIC: "coral", RARE: "info" };
const pretty = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

const isSvga = isSvgaRef;
const updatedText = (at?: string) => {
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) ? `Updated ${timeAgo(t)}` : null;
};

/** Empty or a full http(s) link. */
function urlProblem(v: string) {
  if (!v.trim()) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? null : "Use a link that starts with https://";
  } catch {
    return "That isn't a full link. It should start with https://";
  }
}

function Thumb({ url, name, size = 48 }: { url?: string | null; name: string; size?: number }) {
  const asset = useAsset(url);
  const [failed, setFailed] = useState(false);
  if (asset.url && !failed) return <AssetMedia key={asset.url} src={asset.url} kind={isSvga(url) ? "svga" : isMp4Ref(url) ? "mp4" : "image"} size={size} onFail={() => setFailed(true)} />;
  const broken = Boolean(url && (asset.error || failed));
  return (
    <span className="grid shrink-0 place-items-center rounded-xl bg-cream/[0.06] font-display font-bold text-cream/80" style={{ width: size, height: size }} title={asset.error ?? undefined}>
      {broken ? <ImageOff className="h-4 w-4 text-muted" aria-label="Picture didn't load" /> : asset.loading ? null : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

type Editing = { kind: "product"; item: ShopProduct | null } | { kind: "category"; item: ShopCategory | null } | null;

const TYPE_LABEL: Record<string, string> = { FRAME: "Frame", BUBBLE: "Chat bubble", ENTRY: "Entry", PROFILE: "Profile effect", BADGE: "Badge", RING: "Ring" };

export function ShopBackendPage() {
  const { version } = useAdmin();
  const [view, setView] = useState<View>("products");
  const [edit, setEdit] = useState<Editing>(null);
  const categories = useLoad(() => shopCategoryService.list(), [version]);
  const addCategory = () => setEdit({ kind: "category", item: null });

  return (
    <>
      <PageHeader
        title="Shop items"
        sub="Live from the server. Add categories and products, edit them, or take them off sale."
        right={
          <div className="flex flex-wrap gap-2">
            <Button variant={view === "categories" ? "primary" : "ghost"} onClick={addCategory}>
              <FolderPlus className="h-4 w-4" /> Add category
            </Button>
            {view === "products" ? (
              <Button variant="primary" onClick={() => setEdit({ kind: "product", item: null })}>
                <Plus className="h-4 w-4" /> Add product
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="mb-4">
        <Chips
          label="Show"
          value={view}
          onChange={setView}
          options={[
            { value: "products", label: "Products" },
            { value: "categories", label: `Categories${categories.data ? ` (${categories.data.length})` : ""}` },
          ]}
        />
      </div>
      {view === "products" ? (
        <Products categories={categories.data} onEdit={(item) => setEdit({ kind: "product", item })} onAddCategory={addCategory} />
      ) : (
        <Categories data={categories.data} error={categories.error} loading={categories.loading} onEdit={(item) => setEdit({ kind: "category", item })} onAdd={addCategory} />
      )}
      <Modal
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={!edit ? "" : edit.item ? `Edit ${edit.item.name}` : edit.kind === "product" ? "Add a product" : "Add a category"}
        wide={edit?.kind === "product"}
      >
        {!edit ? null : edit.kind === "product" ? (
          <ProductForm key={edit.item ? String(edit.item.id) : "new"} product={edit.item} categories={categories.data ?? []} onClose={() => setEdit(null)} onAddCategory={addCategory} />
        ) : (
          <CategoryForm key={edit.item ? String(edit.item.id) : "new"} category={edit.item} onClose={() => setEdit(null)} />
        )}
      </Modal>
    </>
  );
}

/* ---------------- products ---------------- */

function Products({ categories, onEdit, onAddCategory }: { categories: ShopCategory[] | null; onEdit: (p: ShopProduct) => void; onAddCategory: () => void }) {
  const { version } = useAdmin();
  const [cat, setCat] = useState<string>("all");
  const { data, error, loading } = useLoad(() => (cat === "all" ? shopProductService.list() : shopProductService.listByCategory(cat)), [version, cat]);
  const sorted = useMemo(() => [...(data ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || a.name.localeCompare(b.name)), [data]);
  const catName = (p: ShopProduct) => p.categoryName ?? categories?.find((c) => String(c.id) === String(p.categoryId))?.name ?? null;

  return (
    <>
      {categories?.length ? (
        <div className="mb-4">
          <Chips label="Category" value={cat} onChange={setCat} options={[{ value: "all", label: "All" }, ...categories.map((c) => ({ value: String(c.id), label: c.active ? c.name : `${c.name} (off)` }))]} />
        </div>
      ) : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Card>
        {loading && !data ? (
          <Loading />
        ) : sorted.length ? (
          <ul className="divide-y divide-line">
            {sorted.map((p) => (
              <li key={p.id} className={`flex items-center gap-3 px-4 py-3 ${p.active ? "" : "opacity-55"}`}>
                <button type="button" onClick={() => onEdit(p)} className="flex min-w-0 flex-1 items-center gap-3.5 text-left">
                  <Thumb url={p.assetUrl} name={p.name} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold">{p.name}</span>
                      {p.rarity ? <Badge tone={RARITY_TONE[p.rarity.toUpperCase()] ?? "muted"}>{pretty(p.rarity)}</Badge> : null}
                      {isSvga(p.assetUrl) ? <Badge tone="coral">SVGA</Badge> : null}
                      {p.validDays ? <Badge tone="muted">{p.validDays} days</Badge> : null}
                {p.giftId ? <Badge tone="info">Gift</Badge> : p.wearSlot && p.wearSlot !== "NONE" ? <Badge tone="info">{TYPE_LABEL[p.wearSlot] ?? p.wearSlot}</Badge> : null}
                      {!p.active ? <Badge>Off sale</Badge> : null}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm">
                      <span className="inline-flex items-center gap-1 text-gold">
                        <Coins className="h-3.5 w-3.5" aria-hidden /> {fmtCoins(Number(p.price))}
                      </span>
                      {catName(p) ? <span className="text-xs text-muted">{catName(p)}</span> : null}
                    </span>
                  </span>
                </button>
                <StatusToggle kind="product" item={p} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            {categories && !categories.length ? (
              <>
                Products go inside a category. Start by adding one.
                <span className="mt-3 flex justify-center">
                  <Button variant="primary" onClick={onAddCategory}>
                    <FolderPlus className="h-4 w-4" /> Add category
                  </Button>
                </span>
              </>
            ) : cat === "all" ? (
              "No products yet. Add the first one."
            ) : (
              "No products in this category yet."
            )}
          </Empty>
        )}
      </Card>
    </>
  );
}

/** On sale / visible switch in a list row. PATCH …/{id}/status. */
function StatusToggle({ kind, item }: { kind: "product" | "category"; item: ShopProduct | ShopCategory }) {
  const { changed, toast } = useAdmin();
  const [busy, setBusy] = useState(false);
  const flip = async (active: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await (kind === "product" ? shopProductService.setActive(item.id, active) : shopCategoryService.setActive(item.id, active));
      toast(active ? `${item.name} is ${kind === "product" ? "on sale" : "visible"} again` : `${item.name} ${kind === "product" ? "taken off sale" : "hidden"}`);
      changed();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't change it", "error");
    } finally {
      setBusy(false);
    }
  };
  return <Toggle checked={item.active} onChange={flip} disabled={busy} hideLabel label={kind === "product" ? `${item.name} on sale` : `${item.name} visible in the Shop`} />;
}

function ProductForm({ product, categories, onClose, onAddCategory }: { product: ShopProduct | null; categories: ShopCategory[]; onClose: () => void; onAddCategory: () => void }) {
  const { changed, toast } = useAdmin();
  const [f, setF] = useState({
    categoryId: product ? String(product.categoryId) : (categories.find((c) => c.active)?.id.toString() ?? ""),
    name: product?.name ?? "",
    description: product?.description ?? "",
    price: product ? String(product.price) : "",
    rarity: product?.rarity ?? "COMMON",
    assetUrl: product?.assetUrl ?? "",
    displayOrder: String(product?.displayOrder ?? 0),
    validDays: String(product?.validDays ?? 0),
    // A Shop item linked to a gift goes to the Package (like chest gifts): shown as "Gift" here
    wearSlot: product?.giftId ? "GIFT" : (product?.wearSlot ?? ""),
    entryMode: (product?.entryAvatar ?? "OVERLAY").startsWith("SLOT") ? "SLOT" : (product?.entryAvatar ?? "OVERLAY"),
    entryKey: (product?.entryAvatar ?? "").startsWith("SLOT:") ? (product?.entryAvatar ?? "").slice(5) : "",
    animationUrl: product?.animationUrl ?? "",
    giftId: product?.giftId ?? "",
    active: product?.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upload, setUpload] = useState<AssetUploadState>("idle");
  const [giftsVersion, setGiftsVersion] = useState(0);
  const gifts = useLoad(() => giftCatalogService.list(), [giftsVersion]);
  // A category sold for PK Coins: prices are PK Coins
  const pkCategory = categories.find((c) => String(c.id) === f.categoryId)?.currency === "PK_COINS";
  // Sizes saved from here, so the box shows the new one right away
  const [sizeSaved, setSizeSaved] = useState<Record<string, string | null>>({});
  const pickedGift = (() => {
    const g = (gifts.data ?? []).find((x) => x.id === f.giftId);
    return g ? { ...g, animationRatio: f.giftId in sizeSaved ? sizeSaved[f.giftId] : g.animationRatio } : null;
  })();
  const [animUpload, setAnimUpload] = useState<AssetUploadState>("idle");
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  // New products need an active category; an existing one keeps showing its current category
  const choices = categories.filter((c) => c.active || String(c.id) === f.categoryId);
  const price = Number(f.price);
  const order = Number(f.displayOrder);
  const days = Number(f.validDays);
  const problem = upload === "uploading" || animUpload === "uploading"
    ? "Wait for the image to finish uploading."
    : upload === "failed" || animUpload === "failed"
      ? "The image didn't upload. Try again, or remove it."
      : !f.categoryId
    ? categories.some((c) => c.active)
      ? "Pick a category."
      : "Add an active category first, on the Categories tab."
    : !f.name.trim()
      ? "Give it a name."
      : f.price.trim() === ""
        ? "Enter the price in coins."
        : !Number.isFinite(price) || price < 0
          ? "The price can't be below 0."
        : !Number.isInteger(order) || order < 0
          ? "Display order must be a whole number, 0 or more."
          : !Number.isInteger(days) || days < 0
            ? "Days must be a whole number, 0 or more (0 = forever)."
            : null;
  const rarities = RARITIES.includes(f.rarity.toUpperCase()) ? RARITIES : [f.rarity, ...RARITIES];

  const save = async () => {
    if (busy || problem) return;
    if (f.wearSlot === "GIFT" && !f.giftId.trim()) {
      setError("Choose which gift goes to the Package.");
      return;
    }
    setBusy(true);
    setError(null);
    const cat = categories.find((c) => String(c.id) === f.categoryId);
    const body: ProductInput = {
      categoryId: cat ? cat.id : f.categoryId,
      name: f.name.trim(),
      description: f.description.trim(),
      price,
      rarity: f.rarity,
      assetUrl: f.assetUrl.trim(),
      displayOrder: order,
      validDays: days,
      wearSlot: f.wearSlot === "GIFT" ? "NONE" : f.wearSlot,
      entryAvatar: f.entryMode === "SLOT" ? (f.entryKey.trim() ? `SLOT:${f.entryKey.trim()}` : "SLOT") : f.entryMode,
      animationUrl: f.animationUrl.trim(),
      animationFormat: f.animationUrl.trim() ? (f.animationUrl.split(/[?#]/)[0].split(".").pop() ?? "").toUpperCase() : "",
      // Only a "Gift" item keeps the gift link (changing it to something else removes the link)
      giftId: f.wearSlot === "GIFT" ? f.giftId.trim() : "",
    };
    try {
      const saved = product ? await shopProductService.update(product.id, body) : await shopProductService.create(body);
      const id = saved?.id ?? product?.id;
      if (product && f.active !== product.active && id !== undefined) await shopProductService.setActive(id, f.active);
      toast(product ? `${body.name} saved` : `${body.name} added to the Shop`);
      changed();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="bp-name">
            Name
          </label>
          <input id="bp-name" className="field" required maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} autoFocus={!product} />
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label className="label" htmlFor="bp-cat">
              Category
            </label>
            <button type="button" onClick={onAddCategory} className="mb-1.5 text-xs font-semibold text-gold hover:underline">
              + New category
            </button>
          </div>
          <select id="bp-cat" className="field" required value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
            <option value="">Pick a category…</option>
            {choices.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.active ? c.name : `${c.name} (hidden)`}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="bp-desc">
          Description
        </label>
        <textarea id="bp-desc" rows={2} maxLength={500} className="field resize-none" value={f.description} onChange={(e) => set("description", e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="bp-price">
            {pkCategory ? "Price (PK Coins)" : "Price (coins)"}
          </label>
          <input id="bp-price" className="field" type="number" inputMode="decimal" min={0} step="any" required value={f.price} onChange={(e) => set("price", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="bp-rarity">
            Rarity
          </label>
          <select id="bp-rarity" className="field" value={f.rarity} onChange={(e) => set("rarity", e.target.value)}>
            {rarities.map((r) => (
              <option key={r} value={r}>
                {pretty(r)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="bp-order">
            Display order
          </label>
          <input id="bp-order" className="field" type="number" inputMode="numeric" min={0} step={1} value={f.displayOrder} onChange={(e) => set("displayOrder", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="bp-days">
            Lasts (days)
          </label>
          <input id="bp-days" className="field" type="number" inputMode="numeric" min={0} step={1} value={f.validDays} onChange={(e) => set("validDays", e.target.value)} />
          <p className="mt-1 text-xs text-muted">0 = forever. After buying, it runs out of the Bag after this many days.</p>
        </div>
        <div>
          <label className="label" htmlFor="bp-wear">
            Worn as
          </label>
          <select id="bp-wear" className="field" value={f.wearSlot} onChange={(e) => set("wearSlot", e.target.value)}>
            <option value="">Automatic (from the category name: frame, bubble, entry, ring …)</option>
            <option value="FRAME">Avatar frame</option>
            <option value="BUBBLE">Chat bubble</option>
            <option value="ENTRY">Entry effect</option>
            <option value="PROFILE">Profile effect</option>
            <option value="BADGE">Badge</option>
            <option value="RING">Ring (goes to the Bag, used to propose in CP)</option>
            <option value="NONE">Not wearable (just kept in the Bag)</option>
            <option value="GIFT">Gift (goes to the Package, like chest gifts)</option>
          </select>
          {f.wearSlot === "GIFT" ? (
            <>
              <select className="field mt-2" value={f.giftId} onChange={(e) => set("giftId", e.target.value)} aria-label="Which gift">
                <option value="">Choose the gift…</option>
                {(gifts.data ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} · {fmtCoins(g.price)} coins{g.active ? "" : " (off sale)"}
                  </option>
                ))}
              </select>
              <NewShopGift onCreated={(id) => { setGiftsVersion((v) => v + 1); set("giftId", id); }} />
              <p className="mt-1 text-xs text-muted">After buying, this gift lands in the Package tab of "Send a gift" (free to send), the same place chest gifts go. Buying 2 gives 2.</p>
              {pickedGift ? (
                <div className="mt-3">
                  {/* The gift's own animation size: it plays at this size when sent from the Package. Saving here changes it for that gift everywhere. */}
                  <AnimationSize key={pickedGift.id} gift={pickedGift} onChange={(g) => setSizeSaved((s) => ({ ...s, [g.id]: g.animationRatio ?? null }))} />
                  <p className="mt-1 text-xs text-muted">Comes with the gift automatically. Changing it here changes it for &quot;{pickedGift.name}&quot; everywhere (also on the Gifts page).</p>
                  <PackageGiftTriggers key={`t-${pickedGift.id}`} giftId={pickedGift.id} />
                </div>
              ) : null}
            </>
          ) : (
            <p className="mt-1 text-xs text-muted">Wearable items go to the Bag, where the buyer can wear and take them off.</p>
          )}
        </div>
      </div>
      {f.wearSlot === "ENTRY" || (!f.wearSlot && /entry|entrance/i.test(categories.find((c) => String(c.id) === f.categoryId)?.name ?? "")) ? (
        <div className="grid gap-4 rounded-2xl bg-cream/[0.03] p-3 ring-1 ring-line sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="bp-entry-pic">
              Profile picture on the entry
            </label>
            <select id="bp-entry-pic" className="field" value={f.entryMode} onChange={(e) => set("entryMode", e.target.value)}>
              <option value="SLOT">Inside the animation (its avatar slot) + name</option>
              <option value="OVERLAY">On top of the banner, with the name</option>
              <option value="NONE">No picture, only the name</option>
            </select>
            <p className="mt-1 text-xs text-muted">Pick "Inside the animation" for SVGA entries made with an empty avatar circle: the wearer&apos;s picture fills it.</p>
          </div>
          {f.entryMode === "SLOT" ? (
            <div>
              <label className="label" htmlFor="bp-entry-key">
                Avatar slot name <span className="normal-case tracking-normal text-muted/70">(optional)</span>
              </label>
              <input id="bp-entry-key" className="field" maxLength={50} value={f.entryKey} onChange={(e) => set("entryKey", e.target.value.replace(/[^A-Za-z0-9_.-]/g, ""))} placeholder="Found automatically (avatar, head …)" />
              <p className="mt-1 text-xs text-muted">The image key inside the SVGA. Leave empty to find it by name; if none is found the picture shows on top.</p>
            </div>
          ) : null}
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor="bp-asset">
          Image or SVGA <span className="normal-case tracking-normal text-muted/70">(shown in the app's Shop)</span>
        </label>
        <AssetUpload id="bp-asset" value={f.assetUrl} onChange={(ref) => set("assetUrl", ref)} onStateChange={setUpload} />
      </div>
      <div>
        <label className="label" htmlFor="bp-animation">
          Animation <span className="normal-case tracking-normal text-muted/70">(optional, any category)</span>
        </label>
        <AssetUpload id="bp-animation" value={f.animationUrl} onChange={(ref) => set("animationUrl", ref)} onStateChange={setAnimUpload} />
        <p className="mt-1 text-xs text-muted">Leave empty if this item doesn't need one.</p>
      </div>
      
      {product ? <Toggle checked={f.active} onChange={(v) => set("active", v)} label="On sale in the Shop" hint="Turn off to stop selling it." /> : null}
      {product ? <p className="text-xs text-muted">{[`ID ${product.id}`, updatedText(product.updatedAt)].filter(Boolean).join(" · ")}</p> : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {product ? (
        <div className="rounded-xl bg-[#3a1418]/60 p-3 ring-1 ring-[#ff6b6b]/30">
          <p className="text-xs text-[#ffb0b4]">
            Delete takes it out of the Shop <b>and out of every user&apos;s Bag</b>. A ring also ends every CP made with it (both people get a message) and leaves every ring box. This can&apos;t be undone. To only stop selling it, turn off &quot;On sale&quot; instead.
          </p>
          <Button
            size="sm"
            variant="danger"
            className="mt-2"
            busy={busy}
            onClick={async () => {
              if (!window.confirm(`Delete "${product.name}" from the Shop and from every user's Bag?`)) return;
              setBusy(true);
              setError(null);
              try {
                const r = await apiRequest<{ removedFromBags?: number; cpEnded?: number } | null>(`/api/v1/admin/shop/products/${product.id}`, { method: "DELETE" });
                toast(`${product.name} deleted · removed from ${r?.removedFromBags ?? 0} Bags${r?.cpEnded ? ` · ${r.cpEnded} CP ended` : ""}`);
                changed();
                onClose();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Couldn't delete");
                setBusy(false);
              }
            }}
          >
            Delete from Shop and every Bag
          </Button>
        </div>
      ) : null}
      <div className="flex gap-2 pt-1">
        <Button variant="ghost" onClick={onClose} className="flex-1">
          Cancel
        </Button>
        <Button variant="primary" busy={busy} onClick={save} disabled={Boolean(problem)} title={problem ?? undefined} className="flex-[1.4]">
          {product ? "Save" : "Add to Shop"}
        </Button>
      </div>
      {problem && (f.name || f.price || product) ? <p className="-mt-2 text-right text-xs text-muted">{problem}</p> : null}
    </div>
  );
}

/* ---------------- categories ---------------- */

function Categories({ data, error, loading, onEdit, onAdd }: { data: ShopCategory[] | null; error: string | null; loading: boolean; onEdit: (c: ShopCategory) => void; onAdd: () => void }) {
  const sorted = useMemo(() => [...(data ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || a.name.localeCompare(b.name)), [data]);
  return (
    <>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Card>
        {loading && !data ? (
          <Loading />
        ) : sorted.length ? (
          <ul className="divide-y divide-line">
            {sorted.map((c) => (
              <li key={c.id} className={`flex items-center gap-3 px-4 py-3 ${c.active ? "" : "opacity-55"}`}>
                <button type="button" onClick={() => onEdit(c)} className="flex min-w-0 flex-1 items-center gap-3.5 text-left">
                  {c.imageUrl ? <Thumb url={c.imageUrl} name={c.name} /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-cream/[0.06]"><FolderOpen className="h-5 w-5 text-muted" aria-hidden /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold">{c.name}</span>
                      {!c.active ? <Badge>Hidden</Badge> : null}
                      {c.currency === "PK_COINS" ? <Badge tone="info">PK Coins</Badge> : null}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">{[`Order ${c.displayOrder ?? 0}`, c.description].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
                <StatusToggle kind="category" item={c} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            No categories yet. Add one, then add products to it.
            <span className="mt-3 flex justify-center">
              <Button variant="primary" onClick={onAdd}>
                <FolderPlus className="h-4 w-4" /> Add category
              </Button>
            </span>
          </Empty>
        )}
      </Card>
    </>
  );
}

function CategoryForm({ category, onClose }: { category: ShopCategory | null; onClose: () => void }) {
  const { changed, toast } = useAdmin();
  const [f, setF] = useState({
    name: category?.name ?? "",
    description: category?.description ?? "",
    imageUrl: category?.imageUrl ?? "",
    displayOrder: String(category?.displayOrder ?? 0),
    active: category?.active ?? true,
    currency: (category?.currency ?? "COINS") as "COINS" | "PK_COINS",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const order = Number(f.displayOrder);
  const urlErr = urlProblem(f.imageUrl);
  const problem = !f.name.trim() ? "Give it a name." : !Number.isInteger(order) || order < 0 ? "Display order must be a whole number, 0 or more." : urlErr;

  const save = async () => {
    if (busy || problem) return;
    setBusy(true);
    setError(null);
    const body: CategoryInput = { name: f.name.trim(), description: f.description.trim(), imageUrl: f.imageUrl.trim(), displayOrder: order, currency: f.currency };
    try {
      const saved = category ? await shopCategoryService.update(category.id, body) : await shopCategoryService.create(body);
      const id = saved?.id ?? category?.id;
      if (category && f.active !== category.active && id !== undefined) await shopCategoryService.setActive(id, f.active);
      toast(category ? `${body.name} saved` : `${body.name} category added`);
      changed();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <div>
          <label className="label" htmlFor="bc-name">
            Name
          </label>
          <input id="bc-name" className="field" required maxLength={100} value={f.name} onChange={(e) => set("name", e.target.value)} autoFocus={!category} />
        </div>
        <div>
          <label className="label" htmlFor="bc-order">
            Display order
          </label>
          <input id="bc-order" className="field" type="number" inputMode="numeric" min={0} step={1} value={f.displayOrder} onChange={(e) => set("displayOrder", e.target.value)} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="bc-currency">
          Bought with
        </label>
        <select id="bc-currency" className="field" value={f.currency} onChange={(e) => set("currency", e.target.value as "COINS" | "PK_COINS")}>
          <option value="COINS">Coins</option>
          <option value="PK_COINS">PK Coins (the PK Shop)</option>
        </select>
        {f.currency === "PK_COINS" ? (
          <p className="mt-1 text-xs text-muted">Items here are paid only in PK Coins and are never permanent: an item's own "valid days", else the PK default days (PK system page).</p>
        ) : null}
      </div>
      <div>
        <label className="label" htmlFor="bc-desc">
          Description
        </label>
        <textarea id="bc-desc" rows={2} maxLength={500} className="field resize-none" value={f.description} onChange={(e) => set("description", e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="bc-image">
          Image link
        </label>
        <div className="flex items-center gap-3">
          <input id="bc-image" className="field" type="url" inputMode="url" placeholder="https://…" value={f.imageUrl} aria-invalid={Boolean(urlErr)} onChange={(e) => set("imageUrl", e.target.value)} />
          {f.imageUrl && !urlErr ? <Thumb key={f.imageUrl} url={f.imageUrl.trim()} name={f.name || "?"} size={40} /> : null}
        </div>
      </div>
      {category ? <Toggle checked={f.active} onChange={(v) => set("active", v)} label="Visible in the Shop" hint="Hidden categories can't get new products." /> : null}
      {category ? <p className="text-xs text-muted">{[`ID ${category.id}`, updatedText(category.updatedAt)].filter(Boolean).join(" · ")}</p> : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex gap-2 pt-1">
        <Button variant="ghost" onClick={onClose} className="flex-1">
          Cancel
        </Button>
        <Button variant="primary" busy={busy} onClick={save} disabled={Boolean(problem)} title={problem ?? undefined} className="flex-[1.4]">
          {category ? "Save" : "Add category"}
        </Button>
      </div>
      {problem && (f.name || category) ? <p className="-mt-2 text-right text-xs text-muted">{problem}</p> : null}
    </div>
  );
}

/**
 * Make a gift right here that exists only for the Shop: never in the gift panel; people buy this Shop item, the
 * gift lands in their Package, and they send it from there in rooms.
 */
function NewShopGift({ onCreated }: { onCreated: (giftId: string) => void }) {
  const { toast } = useAdmin();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [anim, setAnim] = useState<File | null>(null);
  const [trig, setTrig] = useState<Triggers>({ charmMin: "", charmMax: "", coinMin: "", coinMax: "" });
  const [busy, setBusy] = useState(false);
  const ok = name.trim().length >= 2 && Number(value) >= 1 && image !== null;
  const create = async () => {
    if (!ok || !image) return;
    setBusy(true);
    try {
      const g = await giftCatalogService.create({ name: name.trim(), price: Math.round(Number(value)), category: "Popular", active: true, shopOnly: true });
      if (!g) throw new Error("The gift wasn't created.");
      await giftCatalogService.upload(g.id, "image", image).promise;
      if (anim) await giftCatalogService.upload(g.id, "animation", anim).promise;
      if (Object.values(trig).some((v) => v.trim() !== "")) await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(g.id)}/triggers`, { method: "PUT", body: triggersBody(trig) });
      toast(`${g.name} made (Shop only)`);
      onCreated(g.id);
      setOpen(false);
      setName("");
      setValue("");
      setImage(null);
      setAnim(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't make the gift", "error");
    } finally {
      setBusy(false);
    }
  };
  if (!open) {
    return (
      <button type="button" className="mt-2 text-xs font-semibold text-gold" onClick={() => setOpen(true)}>
        + Create a new Shop-only gift
      </button>
    );
  }
  return (
    <div className="mt-2 space-y-2 rounded-xl p-3 ring-1 ring-gold/40">
      <p className="text-xs font-bold">New Shop-only gift (never in the gift panel)</p>
      <input className="field" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Gift name" aria-label="Gift name" />
      <input className="field" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} placeholder="Gift value in coins (for Charm and rankings)" aria-label="Gift value" />
      <label className="block text-xs font-semibold">
        Picture (PNG / JPG) *
        <input type="file" accept="image/png,image/jpeg" className="mt-1 block text-xs" onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
      </label>
      <label className="block text-xs font-semibold">
        Animation (SVGA or MP4, optional)
        <input type="file" accept=".svga,video/mp4" className="mt-1 block text-xs" onChange={(e) => setAnim(e.target.files?.[0] ?? null)} />
      </label>
      <TriggerFields t={trig} onChange={setTrig} />
      <div className="flex gap-2">
        <Button size="sm" variant="gold" busy={busy} disabled={!ok} onClick={() => void create()}>
          Create gift
        </Button>
        <Button size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

type Triggers = { charmMin: string; charmMax: string; coinMin: string; coinMax: string };
const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
const triggersBody = (t: Triggers) => ({ charmMin: numOrNull(t.charmMin), charmMax: numOrNull(t.charmMax), coinMin: numOrNull(t.coinMin), coinMax: numOrNull(t.coinMax) });

/** The four boxes: coins the receiver gets and Charm, each a min and a max (a random number in between). */
function TriggerFields({ t, onChange }: { t: Triggers; onChange: (t: Triggers) => void }) {
  const box = (k: keyof Triggers, ph: string) => (
    <input className="field h-9" inputMode="numeric" value={t[k]} onChange={(e) => onChange({ ...t, [k]: e.target.value.replace(/\D/g, "") })} placeholder={ph} aria-label={ph} />
  );
  return (
    <div className="grid grid-cols-2 gap-2">
      <span className="col-span-2 text-xs font-semibold">Coins the receiver gets (min – max)</span>
      {box("coinMin", "Min coins")}
      {box("coinMax", "Max coins")}
      <span className="col-span-2 text-xs font-semibold">Charm the receiver gets (min – max)</span>
      {box("charmMin", "Min Charm")}
      {box("charmMax", "Max Charm")}
    </div>
  );
}

/** For the chosen gift: what it gives when sent from the Package (empty = the usual share of its value and its usual Charm). */
function PackageGiftTriggers({ giftId }: { giftId: string }) {
  const { toast } = useAdmin();
  const [t, setT] = useState<Triggers | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    apiRequest<Record<string, { charmMin: number | null; charmMax: number | null; coinMin: number | null; coinMax: number | null }>>("/api/v1/admin/manage/gifts/triggers")
      .then((all) => {
        const x = all[giftId];
        const s = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
        if (live) setT({ charmMin: s(x?.charmMin), charmMax: s(x?.charmMax), coinMin: s(x?.coinMin), coinMax: s(x?.coinMax) });
      })
      .catch(() => live && setT({ charmMin: "", charmMax: "", coinMin: "", coinMax: "" }));
    return () => {
      live = false;
    };
  }, [giftId]);
  if (!t) return null;
  const save = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/v1/admin/manage/gifts/${encodeURIComponent(giftId)}/triggers`, { method: "PUT", body: triggersBody(t) });
      toast("Saved: what this gift gives when sent");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 space-y-2 rounded-xl p-3 ring-1 ring-line">
      <p className="text-xs font-bold">When sent from the Package</p>
      <TriggerFields t={t} onChange={setT} />
      <p className="text-xs text-muted">Each gift sent gives a random amount between min and max. Leave a pair empty for the usual: coins = a share of its value, Charm = its usual Charm.</p>
      <Button size="sm" variant="primary" busy={busy} onClick={() => void save()}>
        Save
      </Button>
    </div>
  );
}
