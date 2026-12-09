/**
 * An Official ID's chats, read only (Super Admin): everyone who wrote to it and what was said both ways. The staff member
 * running the Official ID answers in the app or on the website. Refreshes itself every 15 seconds; never marks as read.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useAdmin } from "../context";
import { Avatar, Badge, Button, Card, Empty, Loading, timeAgo } from "../components/ui";

type Chat = { conversationId: string; userId: string | null; name: string | null; avatarUrl?: string | null; publicId?: number | null; lastMessage?: string | null; lastMessageType?: string | null; lastMessageAt?: string | null; lastFromThem: boolean; unread: number; online: boolean };
type Msg = { id: string; fromOfficial: boolean; type: string; text: string | null; at: string | null };

export function OfficialInbox({ official, onClose }: { official: { userId: string; code: string; name: string }; onClose: () => void }) {
  const { toast, openUser } = useAdmin();
  const base = `/api/v1/admin/officials/${official.userId}/inbox`;
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [open, setOpen] = useState<Chat | null>(null);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const loadChats = useCallback(() => {
    apiRequest<Chat[]>(base)
      .then(setChats)
      .catch((e) => {
        setChats([]);
        toast(e instanceof Error ? e.message : "Couldn't load the inbox", "error");
      });
  }, [base, toast]);
  const loadThread = useCallback(
    (c: Chat) => {
      apiRequest<{ messages: Msg[] }>(`${base}/${c.conversationId}`)
        .then((r) => setMsgs([...r.messages].reverse()))
        .catch(() => setMsgs([]));
    },
    [base],
  );

  useEffect(() => {
    loadChats();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") loadChats();
    }, 15_000);
    return () => window.clearInterval(t);
  }, [loadChats]);
  useEffect(() => {
    if (!open) return;
    setMsgs(null);
    loadThread(open);
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") loadThread(open);
    }, 15_000);
    return () => window.clearInterval(t);
  }, [open, loadThread]);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [msgs?.length]);

  return (
    <Card
      className="mt-4"
      title={
        <span className="flex items-center gap-2">
          <button type="button" onClick={open ? () => setOpen(null) : onClose} className="rounded-lg p-1 hover:bg-white/5" aria-label="Back">
            <ArrowLeft className="h-4 w-4" />
          </button>
          {open ? `${open.name ?? "User"} → ${official.name} (${official.code})` : `Inbox of ${official.name} (${official.code})`}
        </span>
      }
      action={
        <Button size="sm" variant="ghost" onClick={() => (open ? loadThread(open) : loadChats())}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      }
    >
      {!open ? (
        !chats ? (
          <Loading />
        ) : chats.length ? (
          <ul className="divide-y divide-line">
            {chats.map((c) => (
              <li key={c.conversationId}>
                <button type="button" onClick={() => setOpen(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.03]">
                  <Avatar name={c.name ?? "User"} color="#64748b" photoUrl={c.avatarUrl ?? undefined} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate font-semibold text-cream">
                      {c.name ?? "User"} {c.publicId ? <span className="text-xs font-normal text-muted">ID {c.publicId}</span> : null}
                      {c.online ? <span className="h-2 w-2 rounded-full bg-emerald-400" aria-label="Online" /> : null}
                    </p>
                    <p className={`truncate text-xs ${c.unread ? "font-semibold text-cream" : "text-muted"}`}>
                      {c.lastFromThem ? "" : "You: "}
                      {c.lastMessage || (c.lastMessageType === "IMAGE" ? "📷 Photo" : "")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {c.lastMessageAt ? <span className="text-[11px] text-muted">{timeAgo(Date.parse(c.lastMessageAt))}</span> : null}
                    {c.unread ? <Badge tone="warn">{c.unread} new</Badge> : c.lastFromThem ? <Badge tone="info">Waiting</Badge> : null}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Nobody has written to {official.name} yet.</Empty>
        )
      ) : (
        <div className="flex h-[60vh] flex-col">
          <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-xs text-muted">
            {open.userId ? (
              <Button size="sm" variant="ghost" onClick={() => openUser(open.userId!)}>
                Open user
              </Button>
            ) : null}
            Read only. Blue messages are from {official.name} ({official.code}); its staff answer in the app or on the website.
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
            {!msgs ? (
              <Loading />
            ) : msgs.length ? (
              msgs.map((m) => (
                <div key={m.id} className={`flex ${m.fromOfficial ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${m.fromOfficial ? "bg-[#3b82f6] text-white" : "bg-white/[0.06] text-cream"}`}>
                    <p className="whitespace-pre-wrap break-words">{m.text ?? `[${m.type.toLowerCase()}]`}</p>
                    {m.at ? <p className={`mt-0.5 text-[10px] ${m.fromOfficial ? "text-white/70" : "text-muted"}`}>{new Date(m.at).toLocaleString("en-IN")}</p> : null}
                  </div>
                </div>
              ))
            ) : (
              <Empty>No messages.</Empty>
            )}
            <div ref={end} />
          </div>
        </div>
      )}
    </Card>
  );
}
