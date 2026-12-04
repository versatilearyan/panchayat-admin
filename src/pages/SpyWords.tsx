/**
 * Spy in the Village: the word pairs. Categories (switch on/off), every pair (search, add one, paste many, edit,
 * switch off, delete), the pairs players sent in (approve = add + pay gold, reject), and the gold per approved pair.
 * Pairs players keep rating "Bad One" switch themselves off; they show here with the switch off.
 */
import { useCallback, useEffect, useState } from "react";
import { Check, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { Badge, Button, Card, Chips, Empty, ErrorNote, Loading, Modal, NumberField, PageHeader, Toggle } from "../components/ui";

const base = "/api/v1/admin/manage/spy";
type Category = { key: string; name: string; icon: string; sort: number; enabled: boolean; pairs: number; live: number };
type Word = { id: number; category: string; a: string; b: string; enabled: boolean; nice: number; bad: number; played: number; source: string };
type Submission = { id: number; category: string; a: string; b: string; status: string; reward: number; note?: string; createdAt: string; userId: number; userName?: string; publicId?: string };
type Stats = { rooms: number; roomsInPlay: number; players: number; gamesSinceStart: number; reward: number; pending: number; photosWaiting?: number };
type Plan = { id?: string; days: number; price: number; enabled: boolean };
type AdvRoom = {
  id: number;
  code: string;
  title: string;
  ownerId: number;
  ownerName?: string;
  publicId?: number;
  expiresAt: string;
  active: boolean;
  guests: number;
  coins: number;
  background: string;
  photoUrl?: string | null;
  photoPending?: string | null;
  announcement?: string | null;
};

export function SpyWordsPage() {
  const { toast } = useAdmin();
  const [tab, setTab] = useState<"words" | "submissions" | "categories" | "advanced">("words");
  const [stats, setStats] = useState<Stats | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [error, setError] = useState("");

  const loadTop = useCallback(() => {
    Promise.all([apiRequest<Stats>(`${base}/stats`), apiRequest<{ categories: Category[] }>(`${base}/categories`)])
      .then(([s, c]) => {
        setStats(s);
        setCats(c.categories);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load"));
  }, []);
  useEffect(loadTop, [loadTop]);

  const run = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    try {
      await fn();
      toast(ok, "ok");
      loadTop();
      after?.();
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save", "error");
      return false;
    }
  };

  return (
    <>
      <PageHeader
        title="Spy in the Village"
        sub="Word pairs for the game. Players see one word; the spy sees the other (or none in Wordless Spy). Use simple English words."
        right={
          <Button onClick={loadTop}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {stats ? (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ["Rooms open", stats.rooms],
            ["Rooms playing", stats.roomsInPlay],
            ["People in rooms", stats.players],
            ["Games since restart", stats.gamesSinceStart],
            ["Pairs waiting", stats.pending],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-line bg-surface p-3">
              <p className="text-xs text-muted">{k}</p>
              <p className="text-2xl font-bold">{v}</p>
            </div>
          ))}
        </div>
      ) : null}
      <div className="mb-4">
        <Chips
          label="Section"
          value={tab}
          onChange={setTab}
          options={[
            { value: "words", label: `Word pairs (${cats.reduce((n, c) => n + c.pairs, 0)})` },
            { value: "submissions", label: `Sent by players${stats?.pending ? ` (${stats.pending})` : ""}` },
            { value: "categories", label: "Categories & reward" },
            { value: "advanced", label: `Advanced Rooms${stats?.photosWaiting ? ` (${stats.photosWaiting} photo${stats.photosWaiting === 1 ? "" : "s"})` : ""}` },
          ]}
        />
      </div>
      {tab === "words" ? <WordsTab cats={cats} run={run} /> : null}
      {tab === "submissions" ? <SubmissionsTab cats={cats} run={run} reward={stats?.reward ?? 0} /> : null}
      {tab === "categories" ? <CategoriesTab cats={cats} run={run} reward={stats?.reward ?? 0} /> : null}
      {tab === "advanced" ? <AdvancedTab run={run} /> : null}
    </>
  );
}

type Run = (fn: () => Promise<unknown>, ok: string, after?: () => void) => Promise<boolean>;

function WordsTab({ cats, run }: { cats: Category[]; run: Run }) {
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [onlyOff, setOnlyOff] = useState(false);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; words: Word[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<Word | null>(null);

  const load = useCallback(() => {
    const p = new URLSearchParams({ page: String(page) });
    if (category) p.set("category", category);
    if (q.trim()) p.set("q", q.trim());
    if (onlyOff) p.set("enabled", "false");
    apiRequest<{ total: number; words: Word[] }>(`${base}/words?${p}`)
      .then(setData)
      .catch(() => setData({ total: 0, words: [] }));
  }, [category, q, onlyOff, page]);
  useEffect(() => {
    const t = window.setTimeout(load, 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const catName = (k: string) => cats.find((c) => c.key === k)?.name ?? k;
  return (
    <Card
      title={data ? `${data.total} pairs` : "Pairs"}
      action={
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" /> Add pairs
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <select value={category} onChange={(e) => (setCategory(e.target.value), setPage(0))} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm">
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c.key} value={c.key}>
              {c.icon} {c.name} ({c.live}/{c.pairs})
            </option>
          ))}
        </select>
        <span className="flex h-9 items-center gap-1 rounded-lg border border-line bg-surface px-2">
          <Search className="h-4 w-4 text-muted" />
          <input value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} placeholder="Search a word" className="w-40 bg-transparent text-sm focus:outline-none" />
        </span>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={onlyOff} onChange={(e) => (setOnlyOff(e.target.checked), setPage(0))} /> Only switched off
        </label>
      </div>
      {!data ? (
        <Loading />
      ) : !data.words.length ? (
        <Empty>No pairs here.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="px-3 py-2">Word</th>
                <th className="px-3 py-2">Word</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Played</th>
                <th className="px-3 py-2">👍 / 👎</th>
                <th className="px-3 py-2">From</th>
                <th className="px-3 py-2">On</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.words.map((w) => (
                <tr key={w.id} className={w.enabled ? "" : "opacity-60"}>
                  <td className="px-3 py-2 font-semibold">{w.a}</td>
                  <td className="px-3 py-2 font-semibold">{w.b}</td>
                  <td className="px-3 py-2">{catName(w.category)}</td>
                  <td className="px-3 py-2">{w.played}</td>
                  <td className="px-3 py-2">
                    {w.nice} / <span className={w.bad > w.nice ? "text-red-500" : ""}>{w.bad}</span>
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={w.source === "PLAYER" ? "info" : w.source === "ADMIN" ? "ok" : "muted"}>{w.source === "SEED" ? "Built in" : w.source === "PLAYER" ? "Player" : "Admin"}</Badge>
                  </td>
                  <td className="px-3 py-2">
                    <Toggle hideLabel label="On" checked={w.enabled} onChange={(v) => void run(() => apiRequest(`${base}/words/${w.id}`, { method: "PUT", body: { enabled: v } }), v ? "Switched on" : "Switched off", load)} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <Button onClick={() => setEdit(w)}>Edit</Button>{" "}
                    <Button
                      variant="danger"
                      onClick={() => {
                        if (window.confirm(`Delete "${w.a} / ${w.b}"?`)) void run(() => apiRequest(`${base}/words/${w.id}`, { method: "DELETE" }), "Deleted", load);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-end gap-2 p-3 text-sm">
            <Button disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span>Page {page + 1} of {Math.max(1, Math.ceil(data.total / 50))}</span>
            <Button disabled={(page + 1) * 50 >= data.total} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
      <AddModal open={adding} cats={cats} onClose={() => setAdding(false)} run={run} after={load} />
      <EditModal word={edit} cats={cats} onClose={() => setEdit(null)} run={run} after={load} />
    </Card>
  );
}

function AddModal({ open, cats, onClose, run, after }: { open: boolean; cats: Category[]; onClose: () => void; run: Run; after: () => void }) {
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");
  useEffect(() => {
    if (open && !category && cats[0]) setCategory(cats[0].key);
  }, [open, cats, category]);
  return (
    <Modal open={open} onClose={onClose} title="Add word pairs">
      <div className="space-y-3">
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-2 text-sm">
          {cats.map((c) => (
            <option key={c.key} value={c.key}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} placeholder={"One pair per line, two similar English words:\nTea, Coffee\nLion, Tiger"} className="w-full rounded-lg border border-line bg-surface p-3 font-mono text-sm" />
        <p className="text-xs text-muted">Letters, numbers, spaces and &apos; &amp; . - only, up to 40 characters a word. Pairs already there are skipped.</p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!category || !text.trim()}
            onClick={async () => {
              const ok = await run(() => apiRequest(`${base}/words/bulk`, { method: "POST", body: { category, text } }), "Pairs added (lines that were already there are skipped)", after);
              if (ok) {
                setText("");
                onClose();
              }
            }}
          >
            Add
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function EditModal({ word, cats, onClose, run, after }: { word: Word | null; cats: Category[]; onClose: () => void; run: Run; after: () => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [category, setCategory] = useState("");
  useEffect(() => {
    if (word) {
      setA(word.a);
      setB(word.b);
      setCategory(word.category);
    }
  }, [word]);
  return (
    <Modal open={!!word} onClose={onClose} title="Edit pair">
      <div className="space-y-3">
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-2 text-sm">
          {cats.map((c) => (
            <option key={c.key} value={c.key}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input value={a} onChange={(e) => setA(e.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm" />
          <input value={b} onChange={(e) => setB(e.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm" />
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={async () => {
              if (word && (await run(() => apiRequest(`${base}/words/${word.id}`, { method: "PUT", body: { a, b, category } }), "Saved", after))) onClose();
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function SubmissionsTab({ cats, run, reward }: { cats: Category[]; run: Run; reward: number }) {
  const [status, setStatus] = useState<"PENDING" | "APPROVED" | "REJECTED">("PENDING");
  const [items, setItems] = useState<Submission[] | null>(null);
  const load = useCallback(() => {
    apiRequest<{ items: Submission[] }>(`${base}/submissions?status=${status}`)
      .then((d) => setItems(d.items))
      .catch(() => setItems([]));
  }, [status]);
  useEffect(load, [load]);
  const catName = (k: string) => cats.find((c) => c.key === k)?.name ?? k;
  return (
    <Card title="Pairs sent by players" action={<Chips label="Status" value={status} onChange={setStatus} options={[{ value: "PENDING", label: "Waiting" }, { value: "APPROVED", label: "Added" }, { value: "REJECTED", label: "Rejected" }]} />}>
      {status === "PENDING" ? <p className="border-b border-line px-4 py-2 text-xs text-muted">Approving adds the pair to the game and pays the player {reward} gold. You can fix the spelling first.</p> : null}
      {!items ? (
        <Loading />
      ) : !items.length ? (
        <Empty>Nothing here.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((s) => (
            <SubmissionRow key={s.id} s={s} cats={cats} catName={catName} run={run} after={load} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function SubmissionRow({ s, cats, catName, run, after }: { s: Submission; cats: Category[]; catName: (k: string) => string; run: Run; after: () => void }) {
  const [a, setA] = useState(s.a);
  const [b, setB] = useState(s.b);
  const [category, setCategory] = useState(s.category);
  const pending = s.status === "PENDING";
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-[160px] flex-1">
        <p className="text-sm font-semibold">
          {s.userName || "Player"} <span className="font-mono text-xs text-muted">ID {s.publicId ?? s.userId}</span>
        </p>
        <p className="text-xs text-muted">{new Date(s.createdAt).toLocaleString("en-IN")}</p>
      </div>
      {pending ? (
        <>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm">
            {cats.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
          <input value={a} onChange={(e) => setA(e.target.value)} className="h-9 w-32 rounded-lg border border-line bg-surface px-2 text-sm" />
          <input value={b} onChange={(e) => setB(e.target.value)} className="h-9 w-32 rounded-lg border border-line bg-surface px-2 text-sm" />
          <Button variant="primary" onClick={() => void run(() => apiRequest(`${base}/submissions/${s.id}/approve`, { method: "POST", body: { a, b, category } }), "Added and paid", after)}>
            <Check className="h-4 w-4" /> Approve
          </Button>
          <Button variant="danger" onClick={() => void run(() => apiRequest(`${base}/submissions/${s.id}/reject`, { method: "POST", body: {} }), "Rejected", after)}>
            <X className="h-4 w-4" /> Reject
          </Button>
        </>
      ) : (
        <p className="text-sm">
          <b>{s.a}</b> / <b>{s.b}</b> · {catName(s.category)} {s.status === "APPROVED" ? <Badge tone="ok">+{s.reward} gold</Badge> : <Badge tone="warn">Rejected</Badge>}
        </p>
      )}
    </li>
  );
}

function CategoriesTab({ cats, run, reward }: { cats: Category[]; run: Run; reward: number }) {
  const [coins, setCoins] = useState(reward);
  const [newKey, setNewKey] = useState("");
  const [newName, setNewName] = useState("");
  const [newIcon, setNewIcon] = useState("");
  useEffect(() => setCoins(reward), [reward]);
  return (
    <div className="space-y-5">
      <Card title="Gold for an approved pair">
        <div className="flex items-center gap-3 p-4">
          <NumberField value={coins} onChange={setCoins} suffix="gold" />
          <Button variant="primary" onClick={() => void run(() => apiRequest(`${base}/reward`, { method: "PUT", body: { coins } }), "Saved")}>
            Save
          </Button>
        </div>
      </Card>
      <Card title="Categories">
        <ul className="divide-y divide-line">
          {cats.map((c) => (
            <li key={c.key} className="flex items-center gap-3 px-4 py-3">
              <span className="text-2xl">{c.icon}</span>
              <span className="flex-1">
                <span className="block text-sm font-semibold">{c.name}</span>
                <span className="text-xs text-muted">
                  {c.key} · {c.live} on / {c.pairs} pairs
                </span>
              </span>
              <Toggle hideLabel label="On" checked={c.enabled} onChange={(v) => void run(() => apiRequest(`${base}/categories`, { method: "PUT", body: { key: c.key, enabled: v } }), v ? "Switched on" : "Switched off")} />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-4">
          <input value={newIcon} onChange={(e) => setNewIcon(e.target.value.slice(0, 4))} placeholder="🎈" className="h-9 w-14 rounded-lg border border-line bg-surface px-2 text-center text-sm" />
          <input value={newKey} onChange={(e) => setNewKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 24))} placeholder="KEY" className="h-9 w-32 rounded-lg border border-line bg-surface px-2 font-mono text-sm" />
          <input value={newName} onChange={(e) => setNewName(e.target.value.slice(0, 60))} placeholder="Category name" className="h-9 flex-1 rounded-lg border border-line bg-surface px-2 text-sm" />
          <Button
            variant="primary"
            disabled={!newKey || !newName}
            onClick={() =>
              void run(() => apiRequest(`${base}/categories`, { method: "PUT", body: { key: newKey, name: newName, icon: newIcon, enabled: true } }), "Category added", () => {
                setNewKey("");
                setNewName("");
                setNewIcon("");
              })
            }
          >
            <Plus className="h-4 w-4" /> Add category
          </Button>
        </div>
        <p className="px-4 pb-4 text-xs text-muted">A new category shows in the game once it has at least one pair.</p>
      </Card>
    </div>
  );
}

/* Advanced Rooms: plans and prices, the rooms, their photos */
function AdvancedTab({ run }: { run: Run }) {
  const [enabled, setEnabled] = useState(true);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [rooms, setRooms] = useState<AdvRoom[] | null>(null);
  const [q, setQ] = useState("");
  const [extend, setExtend] = useState<AdvRoom | null>(null);
  const [days, setDays] = useState(7);

  const loadPlans = useCallback(() => {
    apiRequest<{ enabled: boolean; plans: Plan[] }>(`${base}/advanced`)
      .then((d) => {
        setEnabled(d.enabled);
        setPlans(d.plans);
      })
      .catch(() => setPlans([]));
  }, []);
  const loadRooms = useCallback(() => {
    apiRequest<{ rooms: AdvRoom[] }>(`${base}/advanced/rooms${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
      .then((d) => setRooms(d.rooms))
      .catch(() => setRooms([]));
  }, [q]);
  useEffect(loadPlans, [loadPlans]);
  useEffect(() => {
    const t = window.setTimeout(loadRooms, 250);
    return () => window.clearTimeout(t);
  }, [loadRooms]);

  const setPlan = (i: number, p: Partial<Plan>) => setPlans((all) => (all ? all.map((x, k) => (k === i ? { ...x, ...p } : x)) : all));
  const savePlans = () => void run(() => apiRequest(`${base}/advanced`, { method: "PUT", body: { plans } }), "Plans saved", loadPlans);
  const daysLeft = (iso: string) => Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000);

  return (
    <div className="space-y-5">
      <Card
        title="Advanced Room plans"
        action={
          <Toggle
            label="Sell Advanced Rooms"
            checked={enabled}
            onChange={(v) => void run(() => apiRequest(`${base}/advanced`, { method: "PUT", body: { enabled: v } }), v ? "Advanced Rooms on" : "Advanced Rooms off", loadPlans)}
          />
        }
      >
        {plans === null ? (
          <Loading />
        ) : (
          <div className="space-y-2 p-4">
            {plans.map((p, i) => (
              <div key={p.id ?? `new-${i}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
                <span className="w-20 text-xs text-muted">Days</span>
                <NumberField value={p.days} onChange={(n) => setPlan(i, { days: n })} suffix="days" />
                <span className="w-16 text-xs text-muted">Price</span>
                <NumberField value={p.price} onChange={(n) => setPlan(i, { price: n })} suffix="gold" />
                <Toggle label="On" checked={p.enabled} onChange={(v) => setPlan(i, { enabled: v })} />
                <Button variant="danger" size="sm" disabled={plans.length <= 1} onClick={() => setPlans((all) => (all ? all.filter((_, k) => k !== i) : all))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <div className="flex gap-2 pt-1">
              <Button disabled={plans.length >= 8} onClick={() => setPlans((all) => [...(all ?? []), { days: 30, price: 1800, enabled: true }])}>
                <Plus className="h-4 w-4" /> Add plan
              </Button>
              <Button variant="primary" onClick={savePlans}>
                Save plans
              </Button>
            </div>
            <p className="text-xs text-muted">Players pick one of the plans that are on. Members can donate the same plans to keep a room going. Not offered in the Play Store app.</p>
          </div>
        )}
      </Card>

      <Card
        title="Advanced Rooms"
        action={
          <span className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2">
            <Search className="h-4 w-4 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, Room ID or owner" className="h-9 w-48 bg-transparent text-sm focus:outline-none" />
          </span>
        }
      >
        {rooms === null ? <Loading /> : rooms.length === 0 ? <Empty>No Advanced Rooms yet.</Empty> : null}
        <ul className="divide-y divide-line">
          {rooms?.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-[220px] flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  {r.title} <span className="font-mono text-xs text-muted">{r.code}</span>
                  {r.active ? <Badge tone="ok">{daysLeft(r.expiresAt)} days left</Badge> : <Badge tone="muted">Ran out</Badge>}
                </span>
                <span className="block text-xs text-muted">
                  Owner {r.ownerName ?? r.ownerId}
                  {r.publicId ? ` (ID ${r.publicId})` : ""} · {r.guests} guests · {Number(r.coins).toLocaleString()} gold paid · background {r.background.toLowerCase()}
                </span>
                {r.announcement ? <span className="mt-1 block text-xs italic text-muted">“{r.announcement}”</span> : null}
              </span>
              {r.photoUrl ? (
                <a href={r.photoUrl} target="_blank" rel="noreferrer" className="block">
                  <img src={r.photoUrl} alt="Live background" className="h-16 w-12 rounded-lg object-cover ring-1 ring-line" />
                </a>
              ) : null}
              {r.photoPending ? (
                <span className="flex items-center gap-2 rounded-xl border border-warn/40 bg-surface p-2">
                  <a href={r.photoPending} target="_blank" rel="noreferrer">
                    <img src={r.photoPending} alt="Photo waiting" className="h-16 w-12 rounded-lg object-cover" />
                  </a>
                  <span className="flex flex-col gap-1">
                    <Button size="sm" variant="primary" onClick={() => void run(() => apiRequest(`${base}/advanced/rooms/${r.id}/photo`, { method: "POST", body: { approve: true } }), "Photo approved", loadRooms)}>
                      <Check className="h-4 w-4" /> Approve
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void run(() => apiRequest(`${base}/advanced/rooms/${r.id}/photo`, { method: "POST", body: { approve: false } }), "Photo rejected", loadRooms)}>
                      <X className="h-4 w-4" /> Reject
                    </Button>
                  </span>
                </span>
              ) : null}
              <span className="flex gap-2">
                {r.photoUrl ? (
                  <Button size="sm" onClick={() => void run(() => apiRequest(`${base}/advanced/rooms/${r.id}/photo`, { method: "DELETE" }), "Photo removed", loadRooms)}>
                    Remove photo
                  </Button>
                ) : null}
                <Button size="sm" onClick={() => setExtend(r)}>
                  Change days
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Modal open={!!extend} onClose={() => setExtend(null)} title={`Change days · ${extend?.title ?? ""}`}>
        <div className="space-y-3">
          <p className="text-sm text-muted">Free for the owner. Use a minus number to take days away.</p>
          <input type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-10 w-40 rounded-lg border border-line bg-surface px-3 text-sm" />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setExtend(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!days}
              onClick={() => {
                const r = extend;
                if (!r) return;
                void run(() => apiRequest(`${base}/advanced/rooms/${r.id}/extend`, { method: "POST", body: { days } }), "Days changed", () => {
                  setExtend(null);
                  loadRooms();
                });
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
