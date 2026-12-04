import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, RotateCcw, X } from "lucide-react";
import { BACKEND_ENABLED } from "../config/api";
import { apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Card, Chips, Empty, Loading, PageHeader, timeAgo } from "../components/ui";

type Status = "OPEN" | "RESOLVED" | "DISMISSED";
type Report = {
  id: number;
  targetType: "USER" | "MESSAGE" | "ROOM";
  targetRef?: string | null;
  snippet?: string | null;
  reason: string;
  note?: string | null;
  status: Status;
  handledBy?: string | null;
  createdAt: string;
  reporterId: number;
  reporterName?: string | null;
  reporterPublicId?: number | null;
  targetUserId?: number | null;
  targetName?: string | null;
  targetPublicId?: number | null;
  totalAgainst: number;
  warnings?: number;
  proof?: { url: string; kind: "image" | "video" }[];
};

const DEFAULT_WARNING =
  "Your account has been reported for breaking the Panchayat rules. This is a warning: please be respectful and follow the rules. If it happens again, your account can be muted or banned.";

const REASON: Record<string, string> = { SPAM: "Spam", ABUSE: "Abuse", HARASSMENT: "Harassment", NUDITY: "Nudity", HATE: "Hate / violence", SCAM: "Scam", UNDERAGE: "Under 13", OTHER: "Other" };
const WHAT: Record<string, string> = { USER: "a person", MESSAGE: "a chat message", ROOM: "a room" };

/** Reports people send from a profile, a chat message or a room. Review the person (mute / ban from the user page), then resolve or dismiss. */
export function ReportsPage() {
  const { version, openUser, changed, toast } = useAdmin();
  const [status, setStatus] = useState<Status>("OPEN");
  const [rows, setRows] = useState<Report[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** The report whose Warn box is open, its message and whether to resolve that person's open reports too. */
  const [warnFor, setWarnFor] = useState<number | null>(null);
  const [warnText, setWarnText] = useState(DEFAULT_WARNING);
  const [warnResolve, setWarnResolve] = useState(true);

  const warn = async (r: Report) => {
    if (!r.targetUserId) return;
    setBusy(r.id + "WARN");
    try {
      const res = await apiRequest<{ resolved: number }>("/api/v1/admin/reports/warn", { method: "POST", body: { userId: r.targetUserId, message: warnText.trim(), resolve: warnResolve } });
      toast(`Daroga ji warned ${r.targetName ?? "them"}${res.resolved ? ` · ${res.resolved} report(s) resolved, reporters told` : ""}`);
      setWarnFor(null);
      changed();
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
    } finally {
      setBusy(null);
    }
  };
  const load = useCallback(() => {
    setRows(null);
    apiRequest<Report[]>(`/api/v1/admin/reports?status=${status}`).then(setRows).catch(() => setRows([]));
  }, [status]);
  useEffect(load, [load, version]);

  const decide = async (id: number, next: Status) => {
    setBusy(id + next);
    try {
      await apiRequest(`/api/v1/admin/reports/${id}`, { method: "PATCH", body: { status: next } });
      toast(next === "RESOLVED" ? "Report resolved" : next === "DISMISSED" ? "Report dismissed" : "Report reopened");
      changed();
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
    } finally {
      setBusy(null);
    }
  };

  if (!BACKEND_ENABLED) return <Empty>Reports need the live backend.</Empty>;
  return (
    <>
      <PageHeader title="Reports" sub="Reports people send from a profile, a chat message or a room. Daroga ji tells the reporter it arrived, warns a person automatically once 5 people report them, and sends your Warn message. Resolve or dismiss to tell the reporter the outcome." />
      <div className="mb-4">
        <Chips
          label="Report status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "OPEN", label: "Open" },
            { value: "RESOLVED", label: "Resolved" },
            { value: "DISMISSED", label: "Dismissed" },
          ]}
        />
      </div>
      <Card>
        {!rows ? (
          <Loading />
        ) : rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="coral">{REASON[r.reason] ?? r.reason}</Badge>
                    <span className="font-semibold">
                      {r.targetName ?? (r.targetType === "ROOM" ? `Room ${r.targetRef ?? ""}` : "Unknown")}
                      {r.targetPublicId ? <span className="ml-1 text-xs font-normal text-muted">#{r.targetPublicId}</span> : null}
                    </span>
                    <span className="text-xs text-muted">reported as {WHAT[r.targetType]}</span>
                    {r.totalAgainst > 1 ? <Badge tone="muted">{r.totalAgainst} reports against them</Badge> : null}
                    {r.warnings ? <Badge tone="coral">{r.warnings} warning{r.warnings > 1 ? "s" : ""}</Badge> : null}
                  </div>
                  {r.snippet ? <p className="mt-1 rounded-lg bg-ink px-2.5 py-1.5 text-sm text-cream/85">“{r.snippet}”</p> : null}
                  {r.note ? <p className="mt-1 text-sm text-cream/80">Note: {r.note}</p> : null}
                  {r.proof?.length ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {r.proof.map((p, i) => (
                        <a key={i} href={p.url} target="_blank" rel="noreferrer" title="Open proof" className="block h-20 w-20 overflow-hidden rounded-lg bg-ink ring-1 ring-line">
                          {p.kind === "video" ? <video src={p.url} muted preload="metadata" className="h-full w-full object-cover" /> : <img src={p.url} alt="Proof" className="h-full w-full object-cover" />}
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {warnFor === r.id ? (
                    <div className="mt-2 rounded-lg bg-ink p-3 ring-1 ring-line">
                      <p className="mb-1 text-xs font-semibold text-muted">Daroga ji will send this warning to {r.targetName ?? "them"}:</p>
                      <textarea value={warnText} onChange={(e) => setWarnText(e.target.value)} maxLength={900} rows={3} className="w-full rounded-md bg-black/30 p-2 text-sm text-cream ring-1 ring-line focus:outline-none" />
                      <label className="mt-2 flex items-center gap-2 text-xs text-cream/80">
                        <input type="checkbox" checked={warnResolve} onChange={(e) => setWarnResolve(e.target.checked)} />
                        Also resolve all their open reports (each reporter gets a message from Daroga ji)
                      </label>
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="ok" busy={busy === r.id + "WARN"} onClick={() => void warn(r)}>
                          Send warning
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setWarnFor(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : null}
                  <p className="mt-1 text-xs text-muted">
                    From {r.reporterName ?? r.reporterId}
                    {r.reporterPublicId ? ` #${r.reporterPublicId}` : ""} · {timeAgo(new Date(r.createdAt).getTime())}
                    {r.handledBy ? ` · ${r.status.toLowerCase()} by ${r.handledBy}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {r.targetUserId ? (
                    <Button size="sm" variant="ghost" onClick={() => openUser(String(r.targetUserId))}>
                      Review user
                    </Button>
                  ) : null}
                  {r.targetUserId ? (
                    <Button
                      size="sm"
                      variant="soft"
                      onClick={() => {
                        setWarnText(DEFAULT_WARNING);
                        setWarnResolve(true);
                        setWarnFor(warnFor === r.id ? null : r.id);
                      }}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" /> Warn
                    </Button>
                  ) : null}
                  {r.status === "OPEN" ? (
                    <>
                      <Button size="sm" variant="ok" busy={busy === r.id + "RESOLVED"} onClick={() => void decide(r.id, "RESOLVED")}>
                        <Check className="h-3.5 w-3.5" /> Resolve
                      </Button>
                      <Button size="sm" variant="soft" busy={busy === r.id + "DISMISSED"} onClick={() => void decide(r.id, "DISMISSED")}>
                        <X className="h-3.5 w-3.5" /> Dismiss
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="soft" busy={busy === r.id + "OPEN"} onClick={() => void decide(r.id, "OPEN")}>
                      <RotateCcw className="h-3.5 w-3.5" /> Reopen
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No {status.toLowerCase()} reports.</Empty>
        )}
      </Card>
    </>
  );
}
