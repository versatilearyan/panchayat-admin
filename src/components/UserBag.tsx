/**
 * One user's Bag in the admin panel: everything they own (worn items, package gifts, Shop items, CP rings),
 * with a Remove button on each. Uses /api/v1/admin/users/{id}/bag (Admins and Super Admins).
 */
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { apiRequest, unwrap } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Empty, ErrorNote, Loading, Modal } from "./ui";

type BagItem = { source: "REWARD" | "SHOP" | "RING"; id: string; name: string; kind: string; qty: number; worn: boolean; from: string | null; expiresAt: string | null };
type BagUser = { id: number; name?: string | null };

const KIND: Record<string, string> = { FRAME: "Frame", BUBBLE: "Chat bubble", ENTRY: "Entry", PROFILE: "Profile effect", BADGE: "Badge", RING: "Ring", GIFT: "Gift", SHOP: "Shop item" };

export function UserBagDialog({ user, onClose }: { user: BagUser | null; onClose: () => void }) {
  const { toast } = useAdmin();
  const [items, setItems] = useState<BagItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!user) return;
    let live = true;
    setItems(null);
    setError(null);
    apiRequest(`/api/v1/admin/users/${user.id}/bag`)
      .then((b) => live && setItems(unwrap<{ items: BagItem[] }>(b).items))
      .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't load the Bag."));
    return () => {
      live = false;
    };
  }, [user, tick]);

  const remove = async (it: BagItem) => {
    if (!user || !window.confirm(`Remove "${it.name}" from ${user.name ?? "this user"}'s Bag?`)) return;
    const key = `${it.source}:${it.id}`;
    setBusy(key);
    try {
      await apiRequest(`/api/v1/admin/users/${user.id}/bag/${it.source}/${encodeURIComponent(it.id)}`, { method: "DELETE" });
      toast(`${it.name} removed from the Bag`);
      setTick((n) => n + 1);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't remove it", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal open={Boolean(user)} onClose={onClose} title={`${user?.name ?? "User"}'s Bag`} wide>
      <div className="p-5">
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        {!items && !error ? (
          <Loading />
        ) : items && !items.length ? (
          <Empty>Their Bag is empty.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {(items ?? []).map((it) => (
              <li key={`${it.source}:${it.id}`} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{it.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <Badge>{KIND[it.kind] ?? it.kind}</Badge>
                    {it.qty > 1 ? <span>×{it.qty}</span> : null}
                    {it.worn ? <Badge tone="ok">Wearing</Badge> : null}
                    {it.from ? <span>from {it.from}</span> : null}
                    <span>{it.expiresAt ? `ends ${new Date(it.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "no end date"}</span>
                  </span>
                </span>
                <Button size="sm" variant="danger" busy={busy === `${it.source}:${it.id}`} onClick={() => void remove(it)} aria-label={`Remove ${it.name}`}>
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
