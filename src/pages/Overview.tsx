import { ArrowRight } from "lucide-react";
import { adminApi } from "../api";
import { BACKEND_ENABLED } from "../config/api";
import { apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { Avatar, Badge, Button, Card, Empty, ErrorNote, fmtCoins, Loading, PageHeader, StatusBadge, timeAgo, untilText, useLoad } from "../components/ui";
import { ActivityRow } from "./Activity";

export function Overview() {
  return BACKEND_ENABLED ? <LiveOverview /> : <DemoOverview />;
}

type OverviewData = {
  users: number;
  onlineNow: number;
  inRoomsNow: number;
  newToday: number;
  openReports: number;
  reports: { id: string; reason: string; targetType: string; snippet?: string; createdAt: string; userId?: string; userName?: string; reporterName?: string }[];
  banned: number;
  restricted: number;
  restrictedUsers: { id: string; name?: string; kind: string; reason?: string; until?: string | null }[];
  coinsAdded7Days: number;
  actionsToday: number;
  recent: { id: string; admin?: string; role?: string; method: string; path: string; status: number; createdAt: string }[];
};

const KIND: Record<string, string> = {
  BAN: "Banned",
  CHAT_BAN: "Chat ban",
  MOMENT_BAN: "Moment ban",
  SEAT_BAN: "Seat ban",
  EMOTE_BAN: "Emote ban",
  GIFT_BAN: "Gifting ban",
  COIN_FREEZE: "Coins freeze",
  TOPUP_FREEZE: "Top-up freeze",
};

/** A staff action from the audit log in plain words ("PUT /api/v1/admin/users/12/restrictions" → "Changed: users › restrictions (#12)"). */
function describe(method: string, path: string) {
  const p = path.replace(/^\/api\/v1\/admin\//, "").replace(/^\/api\/v1\//, "");
  const parts = p.split("/").filter(Boolean);
  const id = parts.find((x) => /^\d+$/.test(x));
  const words = parts.filter((x) => !/^\d+$/.test(x)).map((x) => x.replace(/-/g, " "));
  const verb = method === "DELETE" ? "Removed" : method === "POST" ? "Added / sent" : "Changed";
  return `${verb}: ${words.join(" › ") || p}${id ? ` (#${id})` : ""}`;
}

/** Overview, live from the server (GET /api/v1/admin/overview). */
function LiveOverview() {
  const { version, go, openUser, session, can } = useAdmin();
  const o = useLoad(() => apiRequest<OverviewData>("/api/v1/admin/overview"), [version]);
  const s = o.data;
  const tiles: [string, string, string?][] = s
    ? ([
        ["Users", s.users.toLocaleString("en-IN"), `${s.onlineNow.toLocaleString("en-IN")} online now · ${s.inRoomsNow} in rooms`],
        ["Open reports", String(s.openReports), s.openReports ? "Waiting for review" : "All clear"],
        ["Banned", String(s.banned)],
        ["Restricted", String(s.restricted), "Chat, seat, gift… bans"],
        ["Coins added (7 days)", fmtCoins(s.coinsAdded7Days), "By staff"],
        ["Actions today", String(s.actionsToday), `${s.newToday} new users today`],
      ] as [string, string, string?][]).filter(([label]) => can("users.coins") || !label.startsWith("Coins"))
    : [];
  return (
    <>
      <PageHeader title={`Namaste, ${session.name}`} sub="Here's what needs attention on Panchayat. Live from the server." />
      {o.error ? <ErrorNote>{o.error}</ErrorNote> : null}
      {s ? (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {tiles.map(([label, value, sub]) => (
            <div key={label} className="rounded-2xl border border-line bg-ink-2 px-4 py-3.5">
              <p className="text-[11px] font-bold tracking-wider text-muted uppercase">{label}</p>
              <p className={`mt-1 font-display text-[26px] leading-none font-extrabold ${label === "Open reports" && s.openReports ? "text-coral" : label.startsWith("Coins") ? "text-gold" : ""}`}>{value}</p>
              {sub ? <p className="mt-1.5 text-xs text-muted">{sub}</p> : null}
            </div>
          ))}
        </div>
      ) : o.loading ? (
        <Loading />
      ) : null}
      {s ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card
            title="Open reports"
            action={
              <Button size="sm" variant="ghost" onClick={() => go("reports")}>
                All reports <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            }
          >
            {s.reports.length ? (
              <ul className="divide-y divide-line">
                {s.reports.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => (r.userId ? openUser(r.userId) : go("reports"))} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-cream/[0.03]">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {r.userName ?? (r.userId ? `User #${r.userId}` : r.targetType)} <span className="font-normal text-muted">· {r.reason.toLowerCase()}</span>
                        </p>
                        <p className="truncate text-xs text-muted">
                          Reported by {r.reporterName ?? "someone"} · {timeAgo(Date.parse(r.createdAt))}
                          {r.snippet ? ` · “${r.snippet}”` : ""}
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No open reports. 🎉</Empty>
            )}
          </Card>

          <Card title="Banned and restricted">
            {s.restrictedUsers.length ? (
              <ul className="divide-y divide-line">
                {s.restrictedUsers.map((u, i) => (
                  <li key={`${u.id}-${u.kind}-${i}`}>
                    <button type="button" onClick={() => openUser(u.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-cream/[0.03]">
                      <Avatar name={u.name ?? u.id} color="#7b5cff" size={34} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{u.name ?? `User #${u.id}`}</p>
                        <p className="truncate text-xs text-muted">
                          {u.reason || "No reason given"} · {u.until ? `until ${new Date(u.until).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "until lifted"}
                        </p>
                      </div>
                      <Badge tone={u.kind === "BAN" ? "coral" : "gold"}>{KIND[u.kind] ?? u.kind}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Nobody is banned or restricted.</Empty>
            )}
          </Card>

          <Card
            className="lg:col-span-2"
            title="Recent staff actions"
            action={
              <Button size="sm" variant="ghost" onClick={() => go("activity")}>
                Full log <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            }
          >
            {s.recent.length ? (
              <ul className="divide-y divide-line">
                {s.recent.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{describe(e.method, e.path)}</p>
                      <p className="truncate text-xs text-muted">
                        {e.admin ?? "staff"} · {timeAgo(Date.parse(e.createdAt))}
                      </p>
                    </div>
                    <Badge tone={e.status < 400 ? "ok" : "coral"}>{e.status < 400 ? "Done" : `Failed ${e.status}`}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No staff actions yet.</Empty>
            )}
          </Card>
        </div>
      ) : null}
    </>
  );
}

/** The demo Overview (no server). */
function DemoOverview() {
  const { version, go, openUser, session, can } = useAdmin();
  const stats = useLoad(() => adminApi.stats(), [version]);
  const reports = useLoad(() => adminApi.listReports("open"), [version]);
  const restricted = useLoad(() => adminApi.listUsers("", "all").then((us) => us.filter((u) => u.status !== "active")), [version]);
  const users = useLoad(() => adminApi.listUsers(), [version]);
  const log = useLoad(() => adminApi.listAudit(8), [version]);
  const nameOf = (id: string) => users.data?.find((u) => u.id === id)?.name ?? id;

  const s = stats.data;
  const tiles: [string, string, string?][] = s
    ? [
        ["Users", s.users.toLocaleString("en-IN"), `${s.online} online now`],
        ["Open reports", String(s.openReports), s.openReports ? "Waiting for review" : "All clear"],
        ["Banned", String(s.banned)],
        ["Muted", String(s.muted)],
        ["Coins added (7 days)", fmtCoins(s.coinsGranted7d)],
        ["Actions today", String(s.actionsToday)],
      ].filter(([label]) => can("users.coins") || !label.startsWith("Coins")) as [string, string, string?][]
    : [];

  return (
    <>
      <PageHeader title={`Namaste, ${session.name}`} sub="Here's what needs attention on Panchayat." />
      {stats.error ? <ErrorNote>{stats.error}</ErrorNote> : null}
      {s ? (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {tiles.map(([label, value, sub]) => (
            <div key={label} className="rounded-2xl border border-line bg-ink-2 px-4 py-3.5">
              <p className="text-[11px] font-bold tracking-wider text-muted uppercase">{label}</p>
              <p className={`mt-1 font-display text-[26px] leading-none font-extrabold ${label === "Open reports" && s.openReports ? "text-coral" : label.startsWith("Coins") ? "text-gold" : ""}`}>{value}</p>
              {sub ? <p className="mt-1.5 text-xs text-muted">{sub}</p> : null}
            </div>
          ))}
        </div>
      ) : stats.loading ? (
        <Loading />
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card
          title="Open reports"
          action={
            <Button size="sm" variant="ghost" onClick={() => go("reports")}>
              All reports <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          }
        >
          {reports.data?.length ? (
            <ul className="divide-y divide-line">
              {reports.data.slice(0, 5).map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => openUser(r.userId)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-cream/[0.03]">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {nameOf(r.userId)} <span className="font-normal text-muted">· {r.reason}</span>
                      </p>
                      <p className="truncate text-xs text-muted">
                        Reported by {nameOf(r.reporterId)} · {timeAgo(r.createdAt)}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          ) : reports.loading ? (
            <Loading />
          ) : (
            <Empty>No open reports. 🎉</Empty>
          )}
        </Card>

        <Card title="Banned and muted">
          {restricted.data?.length ? (
            <ul className="divide-y divide-line">
              {restricted.data.map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => openUser(u.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-cream/[0.03]">
                    <Avatar name={u.name} color={u.color} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{u.name}</p>
                      <p className="truncate text-xs text-muted">
                        {(u.ban ?? u.mute)!.reason} · {untilText((u.ban ?? u.mute)!)}
                      </p>
                    </div>
                    <StatusBadge status={u.status} />
                  </button>
                </li>
              ))}
            </ul>
          ) : restricted.loading ? (
            <Loading />
          ) : (
            <Empty>Nobody is banned or muted.</Empty>
          )}
        </Card>

        <Card
          className="lg:col-span-2"
          title="Recent activity"
          action={
            <Button size="sm" variant="ghost" onClick={() => go("activity")}>
              Full log <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          }
        >
          {log.data?.length ? (
            <ul className="divide-y divide-line">
              {log.data.map((e) => (
                <ActivityRow key={e.id} entry={e} />
              ))}
            </ul>
          ) : log.loading ? (
            <Loading />
          ) : (
            <Empty>
              Nothing yet. Open <button type="button" className="font-semibold text-gold underline-offset-2 hover:underline" onClick={() => go("users")}>Users</button> to get started. <Badge>Logged here</Badge>
            </Empty>
          )}
        </Card>
      </div>
    </>
  );
}
