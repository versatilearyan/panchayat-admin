/**
 * Blocked emails (live backend): temporary / throwaway email services nobody may sign in with. The backend has a
 * built-in list of the well-known ones; add any new one you see here and it is refused at once (no app update).
 *
 *   GET    /api/v1/admin/blocked-email-domains                  { custom, fromSettings, builtIn }
 *   POST   /api/v1/admin/blocked-email-domains   { domain }     add one
 *   DELETE /api/v1/admin/blocked-email-domains/{domain}         remove one added here
 *   GET    /api/v1/admin/blocked-email-domains/check?value=…    would this address be refused?
 */
import { useCallback, useEffect, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { BACKEND_ENABLED } from "../config/api";
import { useAdmin } from "../context";
import { apiRequest } from "../lib/api";
import { Button, Card, ErrorNote, Loading, PageHeader } from "../components/ui";
import { NeedsBackend } from "../components/WalletParts";

type Custom = { domain: string; addedAt: string; addedBy: string | null };
type Overview = { custom: Custom[]; fromSettings: string[]; builtIn: string[] };
const BASE = "/api/v1/admin/blocked-email-domains";

export function BlockedEmailsPage() {
  if (!BACKEND_ENABLED) return <NeedsBackend what="Blocked emails" />;
  return <Live />;
}

function Live() {
  const { toast, version } = useAdmin();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState("");
  const [result, setResult] = useState<{ value: string; blocked: boolean } | null>(null);
  const [showBuiltIn, setShowBuiltIn] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await apiRequest<Overview>(BASE));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the blocked emails.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, version]);

  const add = async () => {
    const d = domain.trim();
    if (!d) return;
    setBusy(true);
    try {
      setData(await apiRequest<Overview>(BASE, { method: "POST", body: { domain: d } }));
      setDomain("");
      toast(`${d.replace(/^.*@/, "")} is blocked now.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't add it", "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d: string) => {
    if (!window.confirm(`Allow sign-in with @${d} again?`)) return;
    try {
      setData(await apiRequest<Overview>(`${BASE}/${encodeURIComponent(d)}`, { method: "DELETE" }));
      toast(`${d} removed.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't remove it", "error");
    }
  };

  const check = async () => {
    const v = test.trim();
    if (!v) return;
    try {
      setResult(await apiRequest<{ value: string; blocked: boolean }>(`${BASE}/check?value=${encodeURIComponent(v)}`));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't check it", "error");
    }
  };

  return (
    <>
      <PageHeader
        title="Blocked emails"
        sub="Temporary email services (mailinator, yopmail, temp-mail …) can't be used to sign up, sign in or change an account's email. The well-known ones are blocked already; add any new one you spot. Subdomains are blocked too."
      />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {!data ? (
        <Loading />
      ) : (
        <div className="grid gap-4">
          <Card title="Block a domain">
            <div className="flex flex-wrap items-end gap-2 px-4 py-3">
              <label className="text-xs font-semibold text-muted">
                Domain (or a whole address)
                <input
                  className="field mt-1 h-9 w-72 py-1 text-sm"
                  placeholder="tempmail.xyz"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void add();
                  }}
                />
              </label>
              <Button variant="gold" size="sm" onClick={() => void add()} disabled={busy || !domain.trim()}>
                <Plus className="h-4 w-4" aria-hidden />
                {busy ? "Adding…" : "Block"}
              </Button>
            </div>
          </Card>

          <Card title="Check an address">
            <div className="flex flex-wrap items-end gap-2 px-4 py-3">
              <label className="text-xs font-semibold text-muted">
                Email or domain
                <input
                  className="field mt-1 h-9 w-72 py-1 text-sm"
                  placeholder="someone@example.com"
                  value={test}
                  onChange={(e) => {
                    setTest(e.target.value);
                    setResult(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void check();
                  }}
                />
              </label>
              <Button variant="soft" size="sm" onClick={() => void check()} disabled={!test.trim()}>
                <Search className="h-4 w-4" aria-hidden />
                Check
              </Button>
              {result ? (
                <span className={`text-sm font-semibold ${result.blocked ? "text-red-400" : "text-emerald-400"}`}>
                  {result.blocked ? "Blocked: can't sign in with this" : "Allowed"}
                </span>
              ) : null}
            </div>
          </Card>

          <Card title={`Added here (${data.custom.length})`}>
            {data.custom.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted">Nothing added yet. The built-in list below is already blocked.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.custom.map((c) => (
                  <li key={c.domain} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="font-semibold text-cream">@{c.domain}</span>
                    <span className="text-xs text-muted">
                      {new Date(c.addedAt).toLocaleString()}
                      {c.addedBy ? ` · ${c.addedBy}` : ""}
                    </span>
                    <span className="ml-auto">
                      <Button variant="danger" size="sm" onClick={() => void remove(c.domain)} aria-label={`Remove ${c.domain}`}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {data.fromSettings.length ? (
            <Card title={`From the server settings (${data.fromSettings.length})`}>
              <p className="px-4 py-3 text-sm text-muted">{data.fromSettings.map((d) => `@${d}`).join("  ")}</p>
            </Card>
          ) : null}

          <Card
            title={`Built in (${data.builtIn.length})`}
            action={
              <Button variant="ghost" size="sm" onClick={() => setShowBuiltIn((v) => !v)}>
                {showBuiltIn ? "Hide" : "Show"}
              </Button>
            }
          >
            {showBuiltIn ? <p className="px-4 py-3 text-xs leading-6 text-muted">{data.builtIn.map((d) => `@${d}`).join("  ")}</p> : <p className="px-4 py-3 text-sm text-muted">Always blocked; part of the backend.</p>}
          </Card>
        </div>
      )}
    </>
  );
}
