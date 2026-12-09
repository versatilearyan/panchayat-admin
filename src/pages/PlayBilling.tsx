/**
 * App payments (Google Play): everything for selling inside the Android app, in one place.
 * 1. Paste the Google key (checked with Google at once; kept encrypted on the server and never shown again).
 * 2. "Set up everything": every coin pack and CP Room Pass goes on sale in the app, and into the Play Console.
 * 3. Each item's own app rate, apart from the website's. Saving it changes the rate in the Play Console too.
 */
import { useState } from "react";
import { CheckCircle2, KeyRound, RefreshCw, Trash2, Wand2 } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Card, ErrorNote, Loading, PageHeader, Toggle, useLoad } from "../components/ui";

type Purpose = "COIN_PACK" | "VIP" | "RED_PACKET" | "CP_ROOM";
type Row = { purpose: Purpose; productId: number; name: string; priceInRupees: number; active: boolean; playProductId: string | null; appPrice: number | null; syncedAt: string | null; syncError: string | null };
type Settings = { hasKey: boolean; pasted: boolean; clientEmail: string | null; selling: boolean; packageName: string };
type Check = { ok: boolean; problem?: string };

const base = "/api/v1/admin/play-settings";
const GROUPS: { purpose: Purpose; title: string }[] = [
  { purpose: "COIN_PACK", title: "Coin packs" },
  { purpose: "CP_ROOM", title: "CP Room Pass" },
];
const text = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong");

export function PlayBillingPage() {
  const { version, changed, toast, session } = useAdmin();
  const superAdmin = /super/i.test(session.role);
  const data = useLoad(() => Promise.all([apiRequest<Settings>(base), apiRequest<Row[]>("/api/v1/admin/play-products")]), [version]);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [rates, setRates] = useState<Record<string, string>>({});

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try {
      await fn();
    } catch (e) {
      toast(text(e), "error");
    } finally {
      setBusy(null);
      changed();
    }
  };

  if (!data.data) return data.error ? <ErrorNote>{data.error}</ErrorNote> : <Loading />;
  const [st, rows] = data.data;
  const id = (r: Row) => `${r.purpose}:${r.productId}`;

  const saveKey = () =>
    run("key", async () => {
      const r = await apiRequest<Check>(`${base}/key`, { method: "PUT", body: { key } });
      setKey("");
      setCheck(r);
      toast(r.ok ? "Key saved. Google Play is connected" : "Key saved, but one step is left", r.ok ? "ok" : "error");
    });

  const save = (r: Row, onSale: boolean) =>
    run(id(r), async () => {
      const rate = Number(rates[id(r)] ?? r.appPrice ?? r.priceInRupees);
      if (onSale && !(rate >= 10)) throw new Error("The app rate must be at least ₹10.");
      const out = await apiRequest<{ syncError?: string | null }>("/api/v1/admin/play-products", { method: "PUT", body: { purpose: r.purpose, productId: r.productId, appPrice: onSale ? rate : null, onSale } });
      setRates(({ [id(r)]: _, ...rest }) => rest);
      if (!onSale) toast("Off sale in the app");
      else if (out?.syncError) toast(`Saved here, but not in Google Play: ${out.syncError}`, "error");
      else toast("Saved, and changed in Google Play");
    });

  return (
    <>
      <PageHeader title="App payments (Google Play)" sub="Sell coins and the CP Room Pass inside the Android app. The website keeps its own rates and payments." />

      <Card title="1. Google key" action={st.hasKey ? <Badge tone="ok">Key saved</Badge> : <Badge tone="warn">No key yet</Badge>}>
        <div className="space-y-3 p-4">
          {st.hasKey ? (
            <>
              <p className="text-sm">
                {st.clientEmail ? (
                  <>
                    Key of <b className="break-all">{st.clientEmail}</b>
                  </>
                ) : (
                  "The key set on the server."
                )}
              </p>
              {superAdmin ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" busy={busy === "test"} onClick={() => void run("test", async () => setCheck(await apiRequest<Check>(`${base}/test`, { method: "POST" })))}>
                    <RefreshCw className="h-3.5 w-3.5" /> Test the key
                  </Button>
                  {st.pasted ? (
                    <Button
                      size="sm"
                      variant="danger"
                      busy={busy === "remove"}
                      onClick={() => {
                        if (window.confirm("Remove the key? People who pay in the app won't get their items until a key is saved again.")) void run("remove", async () => {
                          await apiRequest(`${base}/key`, { method: "DELETE" });
                          setCheck(null);
                        });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
          {check ? (
            check.ok ? (
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ok">
                <CheckCircle2 className="h-4 w-4" /> Google Play is connected.
              </p>
            ) : (
              <ErrorNote>{check.problem ?? "Google Play couldn't be reached."}</ErrorNote>
            )
          ) : null}
          {superAdmin ? (
            <>
              <label className="block">
                <span className="label">{st.hasKey ? "Replace the key" : "Paste the key (everything in the .json file)"}</span>
                <textarea className="field min-h-24 font-mono text-xs" value={key} onChange={(e) => setKey(e.target.value)} placeholder='{ "type": "service_account", … }' spellCheck={false} autoComplete="off" />
              </label>
              <Button variant="gold" busy={busy === "key"} disabled={!key.trim()} onClick={() => void saveKey()}>
                <KeyRound className="h-4 w-4" /> Save key
              </Button>
              <details className="text-sm text-muted">
                <summary className="cursor-pointer font-semibold text-cream">Where do I get the key?</summary>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5">
                  <li>Play Console: set up a payments profile (bank account) if it isn't done, and upload an app version that has buying in it (1.0.24 or later).</li>
                  <li>
                    <a className="underline" href="https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com" target="_blank" rel="noreferrer">
                      Google Cloud
                    </a>
                    : turn on "Google Play Android Developer API".
                  </li>
                  <li>
                    <a className="underline" href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noreferrer">
                      Service accounts
                    </a>
                    : create one, then Keys, Add key, JSON. A .json file downloads.
                  </li>
                  <li>Play Console, Users and permissions, Invite new user: the service account's email. Allow: View financial data, Manage orders, Manage store presence.</li>
                  <li>Open the .json file, copy everything, paste it above. Never send this file to anyone.</li>
                </ol>
              </details>
            </>
          ) : (
            <p className="text-sm text-muted">Only a Super Admin can change the key.</p>
          )}
        </div>
      </Card>

      <Card
        title="2. What's on sale in the app"
        className="mt-4"
        action={
          superAdmin ? (
            <Button
              size="sm"
              variant="gold"
              busy={busy === "all"}
              disabled={!st.hasKey}
              onClick={() =>
                void run("all", async () => {
                  const r = await apiRequest<{ done: number; failed: number; error: string | null }>("/api/v1/admin/play-products/set-up-all", { method: "POST" });
                  if (r.failed) toast(`${r.done} done. ${r.error ?? "Some didn't work"}`, "error");
                  else toast(`${r.done} items are on sale in the app`);
                })
              }
            >
              <Wand2 className="h-3.5 w-3.5" /> Set up everything
            </Button>
          ) : null
        }
      >
        <div className="space-y-5 p-4">
          <Toggle
            checked={st.selling}
            disabled={!superAdmin || busy === "selling"}
            onChange={(v) => void run("selling", async () => void (await apiRequest(`${base}/selling`, { method: "PUT", body: { selling: v } })))}
            label="Selling in the app"
            hint="Off: nothing can be bought in the app. The website isn't changed."
          />
          <p className="text-xs text-muted">The app rate is only for the app. Google keeps its own fee (about 15 to 30%) from it. A new rate can take a few hours to show in the app.</p>
          {GROUPS.map((g) => (
            <div key={g.purpose}>
              <h3 className="text-sm font-bold">{g.title}</h3>
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[620px] text-sm">
                  <thead className="text-[11px] tracking-wide text-muted uppercase">
                    <tr>
                      <th className="py-2 text-left font-bold">Item</th>
                      <th className="py-2 text-left font-bold">Website</th>
                      <th className="py-2 text-left font-bold">App rate (₹)</th>
                      <th className="py-2 text-left font-bold">Google Play</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .filter((r) => r.purpose === g.purpose)
                      .map((r) => {
                        const on = Boolean(r.playProductId);
                        const now = String(r.appPrice ?? r.priceInRupees);
                        const value = rates[id(r)] ?? now;
                        return (
                          <tr key={id(r)} className="border-t border-line">
                            <td className="py-2 pr-2 font-semibold">
                              {r.name}
                              {r.active ? null : <span className="block text-xs font-normal text-muted">Off sale on the website, so not in the app either</span>}
                            </td>
                            <td className="py-2 pr-2">₹{r.priceInRupees}</td>
                            <td className="py-2 pr-2">
                              <input className="field h-9 w-28 py-1" inputMode="decimal" value={value} onChange={(e) => setRates((d) => ({ ...d, [id(r)]: e.target.value.replace(/[^\d.]/g, "") }))} aria-label={`App rate of ${r.name}`} />
                            </td>
                            <td className="max-w-60 py-2 pr-2 text-xs">
                              {!on ? <Badge>Not in the app</Badge> : r.syncError ? <span className="text-[#ff9095]">{r.syncError}</span> : r.syncedAt ? <Badge tone="ok">On sale</Badge> : <Badge tone="warn">Not sent yet</Badge>}
                            </td>
                            <td className="py-2 text-right whitespace-nowrap">
                              <Button size="sm" variant={on ? "soft" : "ok"} busy={busy === id(r)} disabled={on && value === now && !r.syncError && Boolean(r.syncedAt)} onClick={() => void save(r, true)}>
                                {on ? "Save rate" : "Sell in app"}
                              </Button>
                              {on ? (
                                <Button size="sm" variant="ghost" className="ml-2" disabled={busy === id(r)} onClick={() => void save(r, false)}>
                                  Remove
                                </Button>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
