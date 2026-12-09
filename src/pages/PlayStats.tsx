/**
 * Play Store numbers.
 * - From the Play Console (its daily install reports, read with the Google key from "App payments"): downloads,
 *   uninstalls, devices that have the app now, and everyone who ever installed it. Google writes these once a day.
 * - From our own server, live: how many people used the Play app, the old Play app and the website today, this week
 *   and this month, and which app versions they're on.
 */
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Card, ErrorNote, Loading, PageHeader, useLoad } from "../components/ui";

type Day = { date: string; installs: number; uninstalls: number; upgrades: number; activeDevices: number; totalUserInstalls: number };
type Reports = {
  bucket: string | null;
  problem?: "NO_BUCKET" | "NO_KEY" | "DENIED" | "NO_FILES" | "KEY" | "ERROR";
  message?: string;
  days?: Day[];
  summary?: { lastDate: string; activeDevices: number; totalUserInstalls: number; installs7: number; uninstalls7: number; installs30: number; uninstalls30: number };
};
type Counts = { APP: number; PLAY_OLD: number; WEB: number; all: number };
type AppUsers = { today: Counts; last7: Counts; last30: Counts; versions: { version: string; users: number }[]; daily: ({ date: string } & Omit<Counts, "all">)[]; newAppUsers7: number };
type Stats = { packageName: string; reports: Reports; appUsers: AppUsers };

const n = (v: number | undefined) => (v ?? 0).toLocaleString("en-IN");
const text = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong");

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-ink p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl font-extrabold">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-muted">{sub}</p> : null}
    </div>
  );
}

export function PlayStatsPage() {
  const { session, toast } = useAdmin();
  const superAdmin = /super/i.test(session.role);
  const [tick, setTick] = useState(0);
  const [fresh, setFresh] = useState(false);
  const data = useLoad(() => apiRequest<Stats>(`/api/v1/admin/play-stats${fresh ? "?fresh=true" : ""}`), [tick]);
  const [bucket, setBucket] = useState("");
  const [busy, setBusy] = useState(false);

  if (data.loading && !data.data) return <Loading />;
  if (data.error || !data.data) return <ErrorNote>{data.error ?? "Couldn't load"}</ErrorNote>;
  const { reports: r, appUsers: u, packageName } = data.data;

  const saveBucket = async () => {
    setBusy(true);
    try {
      await apiRequest("/api/v1/admin/play-settings/reports-bucket", { method: "PUT", body: { bucket } });
      setBucket("");
      toast("Saved. Reading the reports…");
      setTick((t) => t + 1);
    } catch (e) {
      toast(text(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const days = (r.days ?? []).slice(-30).reverse();
  const usage = [...u.daily].reverse();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Play Store numbers"
        sub={`Downloads and active users of ${packageName}, and who uses which app.`}
        right={
          <Button
            size="sm"
            onClick={() => {
              setFresh(true);
              setTick((t) => t + 1);
            }}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      <Card title="People using Panchayat (live, from our server)" action={<Badge tone="ok">Live</Badge>}>
        <div className="grid gap-3 p-4 sm:grid-cols-3">
          <Tile label="Play app users today" value={n(u.today.APP)} sub={`${n(u.last7.APP)} this week · ${n(u.last30.APP)} in 30 days`} />
          <Tile label="Old Play app users today" value={n(u.today.PLAY_OLD)} sub={`${n(u.last7.PLAY_OLD)} this week · ${n(u.last30.PLAY_OLD)} in 30 days`} />
          <Tile label="Website users today" value={n(u.today.WEB)} sub={`${n(u.last7.WEB)} this week · ${n(u.last30.WEB)} in 30 days`} />
          <Tile label="Everyone today" value={n(u.today.all)} sub={`${n(u.last7.all)} this week · ${n(u.last30.all)} in 30 days`} />
          <Tile label="New Play app users (7 days)" value={n(u.newAppUsers7)} sub="First time in the new app this week" />
          <div className="rounded-2xl border border-line bg-ink p-4">
            <p className="text-xs text-muted">Play app versions (7 days)</p>
            {u.versions.length ? (
              <ul className="mt-1 space-y-0.5 text-sm">
                {u.versions.map((v) => (
                  <li key={v.version} className="flex justify-between gap-3">
                    <span className="font-semibold">{v.version}</span>
                    <span className="text-muted">{n(v.users)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">Nobody on the new app yet.</p>
            )}
          </div>
        </div>
        <p className="px-4 pb-3 text-xs text-muted">Counted from when this was switched on: the new app (1.0.27 and later), the old Play app, and the website. One person counts once per app per day.</p>
        {usage.length ? (
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2">Day</th>
                  <th className="px-4 py-2">Play app</th>
                  <th className="px-4 py-2">Old Play app</th>
                  <th className="px-4 py-2">Website</th>
                </tr>
              </thead>
              <tbody>
                {usage.map((d) => (
                  <tr key={d.date} className="border-t border-line">
                    <td className="px-4 py-2">{d.date}</td>
                    <td className="px-4 py-2">{n(d.APP)}</td>
                    <td className="px-4 py-2">{n(d.PLAY_OLD)}</td>
                    <td className="px-4 py-2">{n(d.WEB)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>

      <Card title="Play Console: downloads and installs" action={r.summary ? <Badge tone="ok">Updated {r.summary.lastDate}</Badge> : <Badge tone="warn">Not connected</Badge>}>
        <div className="space-y-4 p-4">
          {r.summary ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <Tile label="Phones that have the app now" value={n(r.summary.activeDevices)} sub="Active device installs" />
              <Tile label="People who ever installed it" value={n(r.summary.totalUserInstalls)} sub="Total user installs" />
              <Tile label="Downloads, last 7 days" value={n(r.summary.installs7)} sub={`${n(r.summary.uninstalls7)} uninstalls`} />
              <Tile label="Downloads, last 30 days" value={n(r.summary.installs30)} sub={`${n(r.summary.uninstalls30)} uninstalls`} />
            </div>
          ) : (
            <div className="rounded-2xl border border-line bg-ink p-4 text-sm">
              {r.problem === "NO_BUCKET" ? (
                <>
                  <p className="font-semibold">Connect the Play Console reports (one time)</p>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
                    <li>Play Console → Download reports → Statistics → Copy Cloud Storage URI (starts with gs://pubsite_prod_).</li>
                    <li>Play Console → Users and permissions → the service account from "App payments" → Account permissions → turn on "View app information and download bulk reports".</li>
                    <li>Paste the URI below. Google can take up to a day before the key can read the reports.</li>
                  </ol>
                </>
              ) : r.problem === "NO_KEY" ? (
                <p>Save the Google key first (App payments (Google Play) → 1. Google key).</p>
              ) : (
                <p>{r.message ?? "Couldn't read the reports."}</p>
              )}
            </div>
          )}
          {superAdmin ? (
            <div className="flex flex-wrap items-end gap-2">
              <label className="block min-w-[280px] flex-1 text-sm font-semibold">
                Reports bucket {r.bucket ? <span className="font-normal text-muted">(now: gs://{r.bucket})</span> : null}
                <input value={bucket} onChange={(e) => setBucket(e.target.value)} placeholder="gs://pubsite_prod_…" className="mt-1 w-full rounded-xl border border-line bg-ink px-3 py-2 text-sm outline-none focus:border-gold" />
              </label>
              <Button busy={busy} disabled={!bucket.trim()} onClick={() => void saveBucket()}>
                Save
              </Button>
            </div>
          ) : null}
        </div>
        {days.length ? (
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2">Day</th>
                  <th className="px-4 py-2">Downloads</th>
                  <th className="px-4 py-2">Uninstalls</th>
                  <th className="px-4 py-2">Updates</th>
                  <th className="px-4 py-2">Phones with the app</th>
                  <th className="px-4 py-2">Ever installed</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.date} className="border-t border-line">
                    <td className="px-4 py-2">{d.date}</td>
                    <td className="px-4 py-2">{n(d.installs)}</td>
                    <td className="px-4 py-2">{n(d.uninstalls)}</td>
                    <td className="px-4 py-2">{n(d.upgrades)}</td>
                    <td className="px-4 py-2">{n(d.activeDevices)}</td>
                    <td className="px-4 py-2">{n(d.totalUserInstalls)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
