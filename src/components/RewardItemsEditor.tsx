/**
 * A list of reward items (used by Daily login and Coin packs). Each item is one of:
 *   Shop item  frames, chat bubbles, entries, profile cards, badges, rings, Shop gifts (from the Shop page)
 *   Gift       a gift from the gift list (goes to the Package tab of "Send a gift")
 *   VIP        days of VIP
 * Quantity and days are set per item (days 0 = for ever; Shop item days empty = the item's own length).
 */
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../lib/api";
import { Button } from "./ui";

export type RewardItem = { type: "PRODUCT" | "GIFT" | "VIP"; productId?: number | null; giftId?: string | null; quantity?: number | null; days?: number | null };
/** What the server sends back for showing: the item plus name, kind and picture. */
export type RewardPreview = RewardItem & { name?: string; kind?: string; image?: string | null; animation?: string | null };

type ProductOpt = { id: number; name: string; wearSlot?: string | null; categoryName?: string | null; category?: { name?: string } | null; assetUrl?: string | null; validDays?: number | null };
type GiftOpt = { id: string; name: string; imageUrl?: string | null; coins?: number | null; price?: number | null };

let productsCache: Promise<ProductOpt[]> | null = null;
let giftsCache: Promise<GiftOpt[]> | null = null;
function loadProducts() {
  productsCache ??= apiRequest<ProductOpt[] | { content: ProductOpt[] }>("/api/v1/admin/shop/products?size=500")
    .then((r) => (Array.isArray(r) ? r : r?.content ?? []))
    .catch(() => {
      productsCache = null;
      return [];
    });
  return productsCache;
}
function loadGifts() {
  giftsCache ??= apiRequest<GiftOpt[]>("/api/v1/admin/manage/gifts")
    .then((g) => g ?? [])
    .catch(() => {
      giftsCache = null;
      return [];
    });
  return giftsCache;
}

/** Strips preview fields so only what the server stores is sent back. */
export function toItems(list: RewardPreview[] | RewardItem[] | null | undefined): RewardItem[] {
  return (list ?? []).map((i) => ({ type: i.type, productId: i.productId ?? null, giftId: i.giftId ?? null, quantity: i.quantity ?? 1, days: i.days ?? null }));
}

const kindOf = (p: ProductOpt) => p.wearSlot && p.wearSlot !== "NONE" ? p.wearSlot.toLowerCase() : (p.categoryName ?? p.category?.name ?? "item").toLowerCase();

export function RewardItemsEditor({ value, onChange, disabled }: { value: RewardItem[]; onChange: (v: RewardItem[]) => void; disabled?: boolean }) {
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [gifts, setGifts] = useState<GiftOpt[]>([]);
  useEffect(() => {
    void loadProducts().then(setProducts);
    void loadGifts().then(setGifts);
  }, []);

  const set = (i: number, patch: Partial<RewardItem>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const add = (type: RewardItem["type"]) =>
    onChange([...value, type === "PRODUCT" ? { type, productId: products[0]?.id ?? null, quantity: 1, days: null } : type === "GIFT" ? { type, giftId: gifts[0]?.id ?? null, quantity: 1, days: 0 } : { type, days: 7, quantity: 1 }]);

  return (
    <div className="space-y-2">
      {value.length === 0 ? <p className="text-xs text-muted">Koi item nahi. Neeche se Shop item, Gift ya VIP add karo.</p> : null}
      {value.map((it, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2 rounded-xl border border-line p-2">
          <span className="mb-2 w-16 text-xs font-bold uppercase text-muted">{it.type === "PRODUCT" ? "Shop" : it.type === "GIFT" ? "Gift" : "VIP"}</span>
          {it.type === "PRODUCT" ? (
            <label className="min-w-[200px] flex-1 text-xs font-semibold">
              Item
              <select className="field mt-1" disabled={disabled} value={it.productId ?? ""} onChange={(e) => set(i, { productId: Number(e.target.value) })}>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {kindOf(p)}
                  </option>
                ))}
              </select>
            </label>
          ) : it.type === "GIFT" ? (
            <label className="min-w-[200px] flex-1 text-xs font-semibold">
              Gift
              <select className="field mt-1" disabled={disabled} value={it.giftId ?? ""} onChange={(e) => set(i, { giftId: e.target.value })}>
                {gifts.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="mb-2 flex-1 text-sm font-semibold">VIP membership</span>
          )}
          {it.type !== "VIP" ? (
            <label className="w-20 text-xs font-semibold">
              Qty
              <input className="field mt-1" type="number" min={1} max={999} disabled={disabled} value={it.quantity ?? 1} onChange={(e) => set(i, { quantity: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
          ) : null}
          <label className="w-28 text-xs font-semibold">
            Days {it.type === "PRODUCT" ? <span className="text-muted">(khali = item ke)</span> : it.type === "GIFT" ? <span className="text-muted">(0 = hamesha)</span> : null}
            <input
              className="field mt-1"
              type="number"
              min={it.type === "VIP" ? 1 : 0}
              disabled={disabled}
              value={it.days ?? ""}
              placeholder={it.type === "PRODUCT" ? "auto" : ""}
              onChange={(e) => set(i, { days: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <Button size="sm" variant="ghost" onClick={() => remove(i)} disabled={disabled} aria-label="Remove item">
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => add("PRODUCT")} disabled={disabled || products.length === 0}>
          <Plus className="h-4 w-4" /> Shop item (frame, bubble, entry, ring…)
        </Button>
        <Button size="sm" onClick={() => add("GIFT")} disabled={disabled || gifts.length === 0}>
          <Plus className="h-4 w-4" /> Gift
        </Button>
        <Button size="sm" onClick={() => add("VIP")} disabled={disabled}>
          <Plus className="h-4 w-4" /> VIP days
        </Button>
      </div>
    </div>
  );
}
