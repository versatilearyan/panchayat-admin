/**
 * Private chat access (Super Admin only), for safety, abuse reports, fraud, support or a lawful request.
 * Never silent: a 15-minute session for ONE person needs an authenticator code and a written reason; every list,
 * read, photo and export is written to an append-only, hash-chained audit log (Audit log tab, with a check).
 * View Once photos are never shown. These chats are not end-to-end encrypted: that's why this is logged.
 */
import { useCallback, useEffect, useState } from "react";
import { Download, Eye, KeyRound, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { apiFetch, apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Card, Chips, Empty, ErrorNote, Loading, PageHeader } from "../components/ui";

const base = "/api/v1/admin/privacy";
const REASONS = [
  ["USER_REPORT", "A user report"],
  ["SAFETY", "Safety of a person"],
  ["FRAUD", "Fraud / scam"],
  ["SUPPORT", "Support request"],
  ["LEGAL_REQUEST", "Lawful request (police / court)"],
] as const;
type Conv = { id: string; kind: string; name?: string; messages: number; lastAt?: string; others?: string };
type Msg = { id: string; senderUserId: string; senderName?: string; type: string; at: string; text?: string; hasImage?: boolean };
type AuditRow = { id: string; admin: string; role?: string; action: string; resourceType?: string; resourceId?: string; targetUserId?: string; reason?: string; metadata?: string; at: string };

export function PrivateChatsPage() {
  const [tab, setTab] = useState<"Access" | "Audit log" | "Action code">("Access");
  return (
    <>
      <PageHeader title="Private chat access" sub="Super Admin only. Needs your authenticator code and a reason every time. Everything you open is logged and can't be changed." />
      <Chips
        label="Section"
        value={tab}
        onChange={setTab}
        options={[
          { value: "Access", label: "Access" },
          { value: "Audit log", label: "Audit log" },
          { value: "Action code", label: "Code for actions" },
        ]}
      />
      <div className="mt-4">{tab === "Access" ? <AccessTab /> : tab === "Audit log" ? <AuditTab /> : <ActionCodeTab />}</div>
    </>
  );
}

function AccessTab() {
  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [session, setSession] = useState<{ token: string; until: number; user: string } | null>(null);
  useEffect(() => {
    apiRequest<{ enrolled: boolean }>(`${base}/mfa`).then((r) => setEnrolled(r.enrolled)).catch(() => setEnrolled(false));
  }, []);
  if (enrolled === null) return <Loading />;
  if (!enrolled) return <MfaSetup onDone={() => setEnrolled(true)} />;
  if (!session || session.until < Date.now()) return <StartSession onStart={setSession} />;
  return <Viewer session={session} onEnd={() => setSession(null)} />;
}

function MfaSetup({ onDone }: { onDone: () => void }) {
  const { toast } = useAdmin();
  const [secret, setSecret] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  return (
    <Card title="Step 1: set up your authenticator app">
      <div className="space-y-3 p-4 text-sm">
        <p>Use Google Authenticator, Microsoft Authenticator or any TOTP app. This is needed once; after that every access asks for its 6-digit code.</p>
        {!secret ? (
          <Button variant="primary" onClick={() => apiRequest<{ secret: string; otpauthUrl: string }>(`${base}/mfa/setup`, { method: "POST", body: {} }).then(setSecret).catch((e) => setError(e instanceof Error ? e.message : "Couldn't start"))}>
            <KeyRound className="h-4 w-4" /> Show my setup key
          </Button>
        ) : (
          <>
            <p>
              In the app choose <b>Enter a setup key</b>, and type this key (time based):
            </p>
            <p className="select-all rounded-xl bg-black/30 p-3 font-mono text-base tracking-widest">{secret.secret}</p>
            <p className="break-all text-xs text-muted">or open: {secret.otpauthUrl}</p>
            <div className="flex items-center gap-2">
              <input className="field !w-40 font-mono" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" aria-label="Authenticator code" />
              <Button
                variant="primary"
                disabled={code.length !== 6}
                onClick={() =>
                  apiRequest(`${base}/mfa/confirm`, { method: "POST", body: { code } })
                    .then(() => {
                      toast("Authenticator set up", "ok");
                      onDone();
                    })
                    .catch((e) => setError(e instanceof Error ? e.message : "That code didn't match"))
                }
              >
                Confirm
              </Button>
            </div>
          </>
        )}
        {error ? <ErrorNote>{error}</ErrorNote> : null}
      </div>
    </Card>
  );
}

function StartSession({ onStart }: { onStart: (s: { token: string; until: number; user: string }) => void }) {
  const [user, setUser] = useState("");
  const [reason, setReason] = useState<string>("USER_REPORT");
  const [detail, setDetail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await apiRequest<{ session: string; expiresAt: string; targetUserId: string }>(`${base}/session`, { method: "POST", body: { user: user.trim(), reason, detail: detail.trim(), code } });
      onStart({ token: r.session, until: Date.parse(r.expiresAt), user: user.trim() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start");
      setCode("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Start an access session (15 minutes, one person)">
      <div className="grid gap-3 p-4 text-sm sm:grid-cols-2">
        <label className="block">
          <span className="label">Person's ID</span>
          <input className="field font-mono" value={user} onChange={(e) => setUser(e.target.value.replace(/\D/g, ""))} placeholder="e.g. 4228012" />
        </label>
        <label className="block">
          <span className="label">Why</span>
          <select className="field" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REASONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Reason (report number, ticket or what happened)</span>
          <textarea className="field resize-none" rows={2} maxLength={500} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="e.g. Report #1234: harassment in chat with user 5119003" />
        </label>
        <label className="block">
          <span className="label">Authenticator code</span>
          <input className="field font-mono" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6 digits" />
        </label>
        <div className="flex items-end">
          <Button variant="primary" busy={busy} disabled={!user || detail.trim().length < 10 || code.length !== 6} onClick={() => void start()}>
            <Lock className="h-4 w-4" /> Start session
          </Button>
        </div>
        <p className="text-xs text-muted sm:col-span-2">This is logged with your name, the reason and the time. View Once photos are never shown.</p>
        {error ? (
          <div className="sm:col-span-2">
            <ErrorNote>{error}</ErrorNote>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function Viewer({ session, onEnd }: { session: { token: string; until: number; user: string }; onEnd: () => void }) {
  const { toast } = useAdmin();
  const [convs, setConvs] = useState<Conv[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [error, setError] = useState("");
  const [left, setLeft] = useState(Math.max(0, session.until - Date.now()));
  const get = useCallback(<T,>(path: string) => sessionFetch<T>(path, session.token), [session.token]);
  useEffect(() => {
    get<Conv[]>(`${base}/conversations`).then(setConvs).catch((e) => setError(String(e.message ?? e)));
    const t = window.setInterval(() => {
      const l = session.until - Date.now();
      setLeft(Math.max(0, l));
      if (l <= 0) onEnd();
    }, 1000);
    return () => window.clearInterval(t);
  }, [get, session.until, onEnd]);
  const openConv = (id: string) => {
    setOpen(id);
    setMsgs(null);
    get<{ messages: Msg[] }>(`${base}/conversations/${id}/messages`).then((r) => setMsgs(r.messages)).catch((e) => setError(String(e.message ?? e)));
  };
  const exportConv = async (id: string) => {
    if (!window.confirm("Export this chat as a text file? The export is logged separately.")) return;
    const res = await apiFetch(`${base}/conversations/${id}/export`, { method: "POST", headers: { "X-Access-Session": session.token } }).catch(() => null);
    if (!res) return toast("Couldn't export", "error");
    if (!res.ok) return toast("Couldn't export", "error");
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `chat-${id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <Card title={`Chats of ID ${session.user}`}>
        <div className="flex items-center gap-3 p-3 text-sm">
          <Badge tone="warn">
            <ShieldCheck className="mr-1 inline h-3.5 w-3.5" /> Session ends in {Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}
          </Badge>
          <Button variant="ghost" onClick={onEnd}>
            End session
          </Button>
        </div>
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        {!convs ? (
          <Loading />
        ) : convs.length === 0 ? (
          <Empty>No chats.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {convs.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <b>{c.kind === "GROUP" ? c.name ?? "Group" : c.others ?? "Chat"}</b>
                  <span className="block text-xs text-muted">
                    #{c.id} · {c.messages} messages{c.lastAt ? ` · last ${new Date(c.lastAt).toLocaleString()}` : ""}
                  </span>
                </span>
                <Button variant={open === c.id ? "primary" : "soft"} onClick={() => openConv(c.id)}>
                  <Eye className="h-4 w-4" /> Read
                </Button>
                <Button variant="ghost" onClick={() => void exportConv(c.id)}>
                  <Download className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {open ? (
        <Card title={`Chat #${open}`} className="mt-4">
          {!msgs ? (
            <Loading />
          ) : msgs.length === 0 ? (
            <Empty>No messages.</Empty>
          ) : (
            <ul className="max-h-[520px] space-y-1 overflow-y-auto p-3 text-sm">
              {[...msgs].reverse().map((m) => (
                <li key={m.id} className={`rounded-xl px-3 py-2 ${m.senderUserId === session.user ? "bg-white/5" : "bg-black/20"}`}>
                  <span className="text-xs text-muted">
                    {m.senderName ?? "User"} ({m.senderUserId}) · {new Date(m.at).toLocaleString()}
                  </span>
                  {m.hasImage ? <PhotoButton conv={open} msg={m.id} token={session.token} /> : <p className="whitespace-pre-wrap">{m.text}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </>
  );
}

/** A chat photo: loaded only when asked (each view is logged), never cached. */
function PhotoButton({ conv, msg, token }: { conv: string; msg: string; token: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);
  if (src) return <img src={src} alt="" className="mt-1 max-h-64 rounded-lg" />;
  return (
    <button
      type="button"
      className="mt-1 text-xs font-bold text-gold underline"
      onClick={async () => {
        try {
          const res = await apiFetch(`${base}/conversations/${conv}/messages/${msg}/image`, { headers: { "X-Access-Session": token } });
          if (!res.ok) throw new Error("Not available");
          setSrc(URL.createObjectURL(await res.blob()));
        } catch {
          setErr("Not available");
        }
      }}
    >
      {err || "Photo dekho (logged)"}
    </button>
  );
}

async function sessionFetchAudit<T>(path: string, token: string): Promise<T> {
  const res = await apiFetch(path, { headers: { "X-Audit-Session": token, Accept: "application/json" } });
  if (!res.ok) throw new Error("The audit log view ended");
  return (await res.json()) as T;
}

async function sessionFetch<T>(path: string, token: string): Promise<T> {
  const res = await apiFetch(path, { headers: { "X-Access-Session": token, Accept: "application/json" } });
  const text = await res.text();
  if (!res.ok) {
    let m = "Couldn't load";
    try {
      m = JSON.parse(text).message ?? m;
    } catch {
      /* not json */
    }
    throw new Error(m);
  }
  return JSON.parse(text) as T;
}

/** The audit log opens only with an authenticator code (a 10-minute view, kept only in this tab's memory). */
function AuditTab() {
  const [view, setView] = useState<{ token: string; until: number } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await apiRequest<{ session: string; expiresAt: string }>(`${base}/audit/session`, { method: "POST", body: { code: code.trim() } });
      setView({ token: r.session, until: Date.parse(r.expiresAt) });
      setCode("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open the audit log");
    } finally {
      setBusy(false);
    }
  };
  if (!view || view.until < Date.now()) {
    return (
      <Card title="Audit log (append-only)">
        <div className="max-w-sm space-y-3 p-4">
          <p className="flex items-center gap-2 text-sm text-muted">
            <Lock className="h-4 w-4" /> Enter the 6-digit code from your authenticator app to open the audit log. It stays open for 10 minutes.
          </p>
          <input
            className="field h-10 w-full tracking-[0.3em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && code.length === 6) void open();
            }}
            aria-label="Authenticator code"
          />
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <Button variant="gold" busy={busy} disabled={code.length !== 6} onClick={() => void open()}>
            <KeyRound className="h-4 w-4" /> Open audit log
          </Button>
        </div>
      </Card>
    );
  }
  return <AuditTable token={view.token} onEnd={() => setView(null)} />;
}

function AuditTable({ token, onEnd }: { token: string; onEnd: () => void }) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [check, setCheck] = useState<{ ok: boolean; checked: number; brokenAt?: string } | null>(null);
  const load = useCallback(() => {
    sessionFetchAudit<AuditRow[]>(`${base}/audit?limit=200`, token)
      .then(setRows)
      .catch(() => onEnd());
  }, [token, onEnd]);
  useEffect(load, [load]);
  return (
    <Card title="Audit log (append-only)">
      <div className="flex items-center gap-2 p-3">
        <Button variant="soft" onClick={() => sessionFetchAudit<{ ok: boolean; checked: number; brokenAt?: string }>(`${base}/audit/verify`, token).then(setCheck).catch(() => onEnd())}>
          <ShieldCheck className="h-4 w-4" /> Check the chain
        </Button>
        <Button variant="ghost" onClick={load}>
          <RefreshCw className="h-4 w-4" />
        </Button>
        {check ? <Badge tone={check.ok ? "ok" : "coral"}>{check.ok ? `Intact · ${check.checked} entries checked` : `Changed at entry #${check.brokenAt}`}</Badge> : null}
      </div>
      {!rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>Nothing logged yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Who</th>
                <th className="px-3 py-2">What</th>
                <th className="px-3 py-2">On</th>
                <th className="px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-3 py-2">{new Date(r.at).toLocaleString()}</td>
                  <td className="px-3 py-2">{r.admin}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.action.includes("DENIED") ? "coral" : r.action.includes("EXPORT") ? "warn" : "muted"}>{r.action}</Badge>
                  </td>
                  <td className="px-3 py-2">
                    {r.resourceType ?? ""} {r.resourceId ?? ""} {r.targetUserId ? `· user ${r.targetUserId}` : ""}
                  </td>
                  <td className="max-w-[280px] truncate px-3 py-2" title={r.reason}>
                    {r.reason ?? ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/**
 * The panel-wide switch: ban / unban, restrictions, coins, red packets, internal IDs and resolving reports need
 * the authenticator code. Turning it on is free; turning it off needs a fresh code (both are logged).
 */
export function ActionCodeTab() {
  const { toast } = useAdmin();
  const [st, setSt] = useState<{ required: boolean; enrolled: boolean; canChange: boolean; unlockMinutes: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    apiRequest<typeof st>("/api/v1/admin/security/action-code").then(setSt).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load"));
  }, []);
  useEffect(load, [load]);
  if (!st) return error ? <ErrorNote>{error}</ErrorNote> : <Loading />;

  const save = async (on: boolean) => {
    setBusy(true);
    setError("");
    try {
      setSt(await apiRequest<NonNullable<typeof st>>("/api/v1/admin/security/action-code", { method: "PUT", body: { on, code: on ? undefined : code } }));
      setAsking(false);
      setCode("");
      toast(on ? "The code is on for sensitive actions" : "The code is off for sensitive actions", "ok");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Authenticator code for sensitive actions">
      <div className="space-y-4 p-4 text-sm">
        <p className="text-muted">
          While this is on, these need the 6-digit code from the admin&apos;s own authenticator app: <b>ban / unban</b>, <b>Chat and Moments restrictions</b>,{" "}
          <b>adding or removing coins</b> (one user or everyone), <b>red packets</b> (to a user, to everyone, to a Parivar), <b>Parivar bans</b>,{" "}
          <b>VIP</b> (give, extend, reduce, level, remove, VIP points, give to everyone, Royal Pack), <b>internal IDs</b> (silent observer on / off) and <b>resolving or dismissing reports</b>. One code unlocks them for {st.unlockMinutes} minutes.
        </p>
        <div className="flex items-center gap-3">
          <Badge tone={st.required ? "ok" : "coral"}>{st.required ? "ON" : "OFF"}</Badge>
          <span>{st.required ? "Sensitive actions ask for the code." : "Sensitive actions don't ask for a code."}</span>
        </div>
        {!st.enrolled ? <ErrorNote>Your account has no authenticator yet. Set it up on the Access tab first.</ErrorNote> : null}
        {!st.canChange ? (
          <p className="text-muted">Only a Super Admin can change this.</p>
        ) : st.required ? (
          !asking ? (
            <Button variant="danger" onClick={() => setAsking(true)} disabled={!st.enrolled}>
              <Lock className="h-4 w-4" /> Turn off
            </Button>
          ) : (
            <div className="space-y-2">
              <p>Enter your authenticator code to turn it off:</p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  autoFocus
                  className="field !w-40 font-mono"
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={(e) => e.key === "Enter" && code.length === 6 && void save(false)}
                  placeholder="6-digit code"
                  aria-label="Authenticator code"
                />
                <Button variant="danger" busy={busy} disabled={code.length !== 6} onClick={() => void save(false)}>
                  Turn off
                </Button>
                <Button variant="ghost" onClick={() => (setAsking(false), setCode(""), setError(""))}>
                  Cancel
                </Button>
              </div>
            </div>
          )
        ) : (
          <Button variant="primary" busy={busy} onClick={() => void save(true)}>
            <ShieldCheck className="h-4 w-4" /> Turn on
          </Button>
        )}
        {error && st ? <ErrorNote>{error}</ErrorNote> : null}
      </div>
    </Card>
  );
}
