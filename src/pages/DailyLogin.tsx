/**
 * Daily login: a 7-day calendar for every user. Each day: coins plus any items (Shop items such as frames, bubbles,
 * entries, rings; gifts; VIP days). The week starts on a person's first visit; a missed day is lost; after day 7 a new
 * week starts. Reads /api/v1/admin/daily-login.
 */
import { useCallback, useEffect, useState } from "react";
import { useAdmin } from "../context";
import { apiRequest } from "../lib/api";
import { Button, Card, ErrorNote, Loading, PageHeader, Toggle } from "../components/ui";
import { RewardItemsEditor, toItems, type RewardItem, type RewardPreview } from "../components/RewardItemsEditor";

type Day = { day: number; coins: number; items: RewardItem[]; preview: RewardPreview[] };
type Data = { enabled: boolean; days: Day[]; claimsToday: number; claims7Days: number; coins7Days: number };

const base = "/api/v1/admin/daily-login";
const fmt = (n: number) => n.toLocaleString("en-IN");

export function DailyLoginPage() {
  const { toast } = useAdmin();
  const [data, setData] = useState<Data | null>(null);
  const [days, setDays] = useState<Day[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    apiRequest<Data>(base)
      .then((d) => {
        setData(d);
        setDays((cur) => cur ?? d.days.map((x) => ({ ...x, items: toItems(x.items) })));
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load."));
  }, []);
  useEffect(() => load(), [load]);

  const put = async (body: { enabled?: boolean; days?: { day: number; coins: number; items: RewardItem[] }[] }) => {
    setBusy(true);
    try {
      const d = await apiRequest<Data>(base, { method: "PUT", body });
      setData(d);
      setDays(d.days.map((x) => ({ ...x, items: toItems(x.items) })));
      toast("Save ho gaya");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  if (!data || !days) return error ? <ErrorNote>{error}</ErrorNote> : <Loading />;
  const setDay = (n: number, patch: Partial<Day>) => setDays(days.map((d) => (d.day === n ? { ...d, ...patch } : d)));
  const saveAll = () => void put({ days: days.map((d) => ({ day: d.day, coins: d.coins, items: toItems(d.items) })) });

  return (
    <>
      <PageHeader
        title="Daily login"
        sub="7 din ka calendar: har din coins + items (frame, bubble, entry, ring, gift, VIP). User app kholte hi popup dekhta hai. Din miss = woh din gaya."
        right={
          <Button variant="primary" busy={busy} onClick={saveAll}>
            Save all days
          </Button>
        }
      />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Card title="Switch">
        <Toggle checked={data.enabled} onChange={(v) => void put({ enabled: v })} label="Chalu hai" hint="ON karte hi sab users ko app me Daily login popup dikhega." />
        <p className="mt-3 text-xs text-muted">
          Aaj {fmt(data.claimsToday)} claims · pichhle 7 din {fmt(data.claims7Days)} claims, {fmt(data.coins7Days)} coins.
        </p>
      </Card>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        {days.map((d) => (
          <Card key={d.day} title={d.day === 7 ? "⭐ Day 7 (big reward)" : `Day ${d.day}`}>
            <label className="block text-sm font-semibold">
              Coins
              <input className="field mt-1" type="number" min={0} value={d.coins} onChange={(e) => setDay(d.day, { coins: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
            <p className="mb-2 mt-4 text-sm font-semibold">Items</p>
            <RewardItemsEditor value={d.items} onChange={(items) => setDay(d.day, { items })} disabled={busy} />
          </Card>
        ))}
      </div>
      <div className="mt-5 flex justify-end">
        <Button variant="primary" busy={busy} onClick={saveAll}>
          Save all days
        </Button>
      </div>
    </>
  );
}
