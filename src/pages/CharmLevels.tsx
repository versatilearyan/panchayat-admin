/**
 * Charm levels (live backend): the ladder people climb with the Charm they get from gifts (Star 1 ... Crown 12, and
 * any level you add). For each level: its name, the Charm points needed, and optionally its own badge picture (the
 * app draws its built-in art when there is none). The apps read it from GET /api/v1/charm-levels.
 *
 *   GET  /api/v1/admin/charm-levels         the ladder
 *   PUT  /api/v1/admin/charm-levels         [{ name, points, iconUrl }] in order (the whole ladder)
 *   POST /api/v1/admin/charm-levels/icon    upload a picture -> { url }
 */
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { BACKEND_ENABLED } from "../config/api";
import { useAdmin } from "../context";
import { apiRequest, apiUpload } from "../lib/api";
import { Button, Card, ErrorNote, Loading, PageHeader, fmtCoins } from "../components/ui";
import { NeedsBackend } from "../components/WalletParts";
import { mediaHref } from "../components/MediaParts";

type Level = { rank: number; name: string; points: number; iconUrl: string | null };
type Row = { key: number; name: string; points: string; iconUrl: string | null };
const BASE = "/api/v1/admin/charm-levels";

let nextKey = 1;
const toRow = (l: Level): Row => ({ key: nextKey++, name: l.name, points: String(l.points), iconUrl: l.iconUrl });

export function CharmLevelsPage() {
  if (!BACKEND_ENABLED) return <NeedsBackend what="Charm levels" />;
  return <Live />;
}

function Live() {
  const { toast, version } = useAdmin();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows((await apiRequest<Level[]>(BASE)).map(toRow));
      setDirty(false);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the charm levels.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, version]);

  const edit = (key: number, patch: Partial<Row>) => {
    setRows((l) => (l ?? []).map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setDirty(true);
  };
  const move = (i: number, by: number) => {
    setRows((l) => {
      const list = [...(l ?? [])];
      const j = i + by;
      if (j < 0 || j >= list.length) return list;
      [list[i], list[j]] = [list[j], list[i]];
      return list;
    });
    setDirty(true);
  };
  const remove = (key: number) => {
    setRows((l) => (l ?? []).filter((r) => r.key !== key));
    setDirty(true);
  };
  const add = () => {
    setRows((l) => {
      const list = l ?? [];
      const last = list[list.length - 1];
      const lastPoints = Number(last?.points.replace(/\D/g, "") || 0);
      // A new top level: the next Crown, needing a bit more than the last one
      const n = list.length + 1;
      return [...list, { key: nextKey++, name: `Crown ${n}`, points: String(lastPoints ? Math.round(lastPoints * 1.5) : 10000), iconUrl: null }];
    });
    setDirty(true);
  };

  const upload = async (key: number, file: File) => {
    if (!/\.(png|jpe?g|gif|webp)$/i.test(file.name)) return toast("Choose a PNG, JPG, GIF or WEBP picture", "error");
    const form = new FormData();
    form.append("file", file, file.name);
    setUploading(key);
    try {
      const r = await apiUpload<{ url: string }>(`${BASE}/icon`, form).promise;
      edit(key, { iconUrl: r.url });
      toast("Picture uploaded. Save to put it live.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't upload the picture", "error");
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    if (!rows) return;
    setBusy(true);
    try {
      const body = rows.map((r) => ({ name: r.name.trim(), points: r.points.replace(/\D/g, ""), iconUrl: r.iconUrl }));
      setRows((await apiRequest<Level[]>(BASE, { method: "PUT", body })).map(toRow));
      setDirty(false);
      setError(null);
      toast("Charm levels saved. The apps pick them up on their next start.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the charm levels.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Charm levels"
        sub="Charm comes from gifts people receive. Set what each level is called, how many Charm points it needs, and its badge picture. Each level must need more points than the one before."
      />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Card
        title={rows ? `${rows.length} levels` : "Levels"}
        action={
          <span className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={add} disabled={!rows}>
              <Plus className="h-4 w-4" aria-hidden />
              Add level
            </Button>
            <Button variant="gold" size="sm" onClick={() => void save()} disabled={!rows || busy || !dirty}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </span>
        }
      >
        {!rows ? (
          <Loading />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={r.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="w-8 text-center text-sm font-bold text-muted">{i + 1}</span>
                <span className="relative grid h-12 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-ink ring-1 ring-line">
                  {r.iconUrl ? (
                    <img src={mediaHref(r.iconUrl) ?? r.iconUrl} alt="" className="h-full w-full object-contain" />
                  ) : (
                    <span className="px-1 text-center text-[10px] leading-tight text-muted">App art</span>
                  )}
                </span>
                <label className="text-xs font-semibold text-muted">
                  Name
                  <input className="field mt-1 h-9 w-40 py-1 text-sm" maxLength={40} value={r.name} onChange={(e) => edit(r.key, { name: e.target.value })} aria-label={`Name of level ${i + 1}`} />
                </label>
                <label className="text-xs font-semibold text-muted">
                  Charm points needed
                  <input
                    className="field mt-1 h-9 w-36 py-1 text-sm"
                    inputMode="numeric"
                    value={r.points}
                    onChange={(e) => edit(r.key, { points: e.target.value.replace(/\D/g, "") })}
                    aria-label={`Points for level ${i + 1}`}
                  />
                  <span className="mt-0.5 block text-[11px] font-normal">{r.points ? fmtCoins(Number(r.points)) : "—"}</span>
                </label>
                <span className="ml-auto flex items-center gap-1">
                  <label className="inline-flex h-8 cursor-pointer items-center rounded-xl border border-line-strong px-2 text-xs font-semibold text-cream hover:bg-cream/5" title="Upload a badge picture">
                    <ImagePlus className="h-4 w-4" aria-hidden />
                    <span className="ml-1">{uploading === r.key ? "Uploading…" : r.iconUrl ? "Change" : "Picture"}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/gif,image/webp"
                      className="hidden"
                      disabled={uploading !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) void upload(r.key, f);
                      }}
                    />
                  </label>
                  {r.iconUrl ? (
                    <Button variant="soft" size="sm" onClick={() => edit(r.key, { iconUrl: null })} title="Use the app's art again" aria-label="Remove picture">
                      <X className="h-4 w-4" />
                    </Button>
                  ) : null}
                  <Button variant="soft" size="sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button variant="soft" size="sm" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Move down">
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => remove(r.key)} disabled={rows.length <= 1} aria-label={`Remove level ${i + 1}`}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {dirty ? <p className="mt-2 text-xs text-gold">You have changes that aren't saved yet.</p> : null}
    </>
  );
}
