/**
 * Billboard (the app's Discover → Billboard): everyone who tops up (payment gateway or manual UPI) goes up for a
 * day, Times Square style, with what they got and the title that came with it. Here: put anyone up by hand, hide or
 * take an entry down, and the switches (on/off, automatic payments, how many hours).
 */
import { useCallback, useEffect, useState } from "react";
import { Megaphone, RefreshCw } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Card, Empty, ErrorNote, Loading, NumberField, PageHeader, Toggle } from "../components/ui";

const base = "/api/v1/admin/billboard";
type Settings = { enabled: boolean; autoPayments: boolean; hours: number };
type Entry = { id: string; userId: string; publicId?: string; name?: string; what: string; title?: string; message?: string; at: string; until: string; source: "GATEWAY" | "MANUAL" | "ADMIN"; hidden: boolean; createdBy?: string };

const SOURCE: Record<Entry["source"], string> = { GATEWAY: "Payment gateway", MANUAL: "Manual UPI", ADMIN: "Added by admin" };
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function BillboardPage() {
  const { toast } = useAdmin();
  const [data, setData] = useState<{ settings: Settings; entries: Entry[] } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    apiRequest<{ settings: Settings; entries: Entry[] }>(base)
      .then((d) => {
        setData(d);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load"));
  }, []);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok, "ok");
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save", "error");
    }
  };

  return (
    <>
      <PageHeader
        title="Billboard"
        sub="The app's Discover → Billboard: everyone who tops up shows there for a day with what they got and their title, with a congratulations. Put anyone up by hand too."
        right={
          <Button onClick={load}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {!data ? (
        error ? null : <Loading />
      ) : (
        <div className="space-y-5">
          <SettingsCard key={JSON.stringify(data.settings)} s={data.settings} onSave={(b) => run(() => apiRequest(`${base}/settings`, { method: "PUT", body: b }), "Saved")} />
          <AddCard hours={data.settings.hours} onAdd={(b) => run(() => apiRequest(base, { method: "POST", body: b }), `${b.user} is on the billboard`)} />
          <Card title={`Last 7 days (${data.entries.length})`}>
            {!data.entries.length ? (
              <Empty>Nobody on the billboard yet. Top-ups show up here within a minute.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {data.entries.map((e) => {
                  const live = !e.hidden && Date.parse(e.until) > Date.now();
                  return (
                    <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                          {e.name || "No name"} <span className="font-mono text-xs text-muted">ID {e.publicId ?? e.userId}</span>
                          {live ? <Badge tone="ok">On the billboard</Badge> : e.hidden ? <Badge tone="warn">Hidden</Badge> : <Badge tone="muted">Finished</Badge>}
                          <Badge tone="info">{SOURCE[e.source]}</Badge>
                        </p>
                        <p className="mt-0.5 text-sm">
                          {e.what}
                          {e.title ? <span className="text-gold"> · {e.title}</span> : null}
                        </p>
                        {e.message ? <p className="text-xs text-muted">“{e.message}”</p> : null}
                        <p className="text-xs text-muted">
                          {when(e.at)} → {when(e.until)}
                          {e.createdBy ? ` · by ${e.createdBy}` : ""}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => void run(() => apiRequest(`${base}/${e.id}`, { method: "PATCH", body: { hidden: !e.hidden } }), e.hidden ? "Shown again" : "Hidden")}>
                          {e.hidden ? "Show" : "Hide"}
                        </Button>
                        {Date.parse(e.until) > Date.now() ? (
                          <Button size="sm" variant="danger" onClick={() => void run(() => apiRequest(`${base}/${e.id}/end`, { method: "POST" }), "Taken down")}>
                            Take down
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function SettingsCard({ s, onSave }: { s: Settings; onSave: (b: Settings) => void }) {
  const [f, setF] = useState(s);
  const dirty = JSON.stringify(f) !== JSON.stringify(s);
  return (
    <Card title="Switches">
      <div className="space-y-4 p-4">
        <Toggle checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label="Billboard is on in the app" hint="Off: the Billboard tab says it's closed and shows nobody." />
        <Toggle checked={f.autoPayments} onChange={(v) => setF({ ...f, autoPayments: v })} label="Put every top-up on the billboard by itself" hint="Payment gateway and approved manual UPI top-ups (coin packs, VIP, Royal Pack, CP Room Pass), with the title that came with them." />
        <label className="block text-sm font-semibold">
          Each person stays up for
          <div className="mt-1 max-w-[200px]">
            <NumberField value={f.hours} onChange={(v) => setF({ ...f, hours: v })} suffix="hours" />
          </div>
          <span className="mt-1 block text-xs font-normal text-muted">24 = one day, then they go off by themselves.</span>
        </label>
        <Button variant="primary" disabled={!dirty} onClick={() => onSave({ ...f, hours: Number.isFinite(f.hours) ? f.hours : 24 })}>
          Save
        </Button>
      </div>
    </Card>
  );
}

function AddCard({ hours, onAdd }: { hours: number; onAdd: (b: { user: string; what: string; title?: string; message?: string; hours: number }) => void }) {
  const [user, setUser] = useState("");
  const [what, setWhat] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [h, setH] = useState(hours);
  const ok = user.trim() && what.trim();
  return (
    <Card title="Put someone on the billboard">
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          User ID
          <input className="field mt-1 font-mono" value={user} onChange={(e) => setUser(e.target.value.replace(/\D/g, ""))} placeholder="e.g. 4228012" inputMode="numeric" />
        </label>
        <label className="block text-sm font-semibold">
          What they got
          <input className="field mt-1" value={what} maxLength={160} onChange={(e) => setWhat(e.target.value)} placeholder="Royal Pack · VIP 30 days · 5,00,000 coins" />
        </label>
        <label className="block text-sm font-semibold">
          Title (optional)
          <input className="field mt-1" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Royal King · Diamond Patron" />
        </label>
        <label className="block text-sm font-semibold">
          Stays up for
          <div className="mt-1 max-w-[200px]">
            <NumberField value={h} onChange={setH} suffix="hours" />
          </div>
        </label>
        <label className="block text-sm font-semibold sm:col-span-2">
          Congratulation line (optional)
          <input className="field mt-1" value={message} maxLength={300} onChange={(e) => setMessage(e.target.value)} placeholder="Panchayat ki taraf se dil se shukriya! Aap hamare precious member ho 💛" />
        </label>
        <div className="sm:col-span-2">
          <Button
            variant="primary"
            disabled={!ok}
            onClick={() => {
              onAdd({ user: user.trim(), what: what.trim(), title: title.trim() || undefined, message: message.trim() || undefined, hours: Number.isFinite(h) ? h : hours });
              setUser("");
              setWhat("");
              setTitle("");
              setMessage("");
            }}
          >
            <Megaphone className="h-4 w-4" /> Put on the billboard
          </Button>
        </div>
      </div>
    </Card>
  );
}
