/**
 * Asks for the authenticator code when a sensitive action needs it (ban, restrictions, coins, red packets,
 * internal IDs, resolving reports). One code unlocks those actions for 10 minutes in this tab, then the
 * action that asked is sent again by lib/api.ts. Staff without an authenticator can set it up right here.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { apiRequest, setActionCodePrompt, setActionSession, type ActionCodeNeed } from "../lib/api";
import { Button, ErrorNote, Modal } from "./ui";

const base = "/api/v1/admin/security";

export function ActionCodeDialog() {
  const [need, setNeed] = useState<ActionCodeNeed | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    setActionCodePrompt(
      (n) =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve;
          setNeed(n);
        }),
    );
    return () => setActionCodePrompt(null);
  }, []);

  const finish = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setNeed(null);
  }, []);

  if (!need) return null;
  return (
    <div className="relative z-[70]">
      <Modal open onClose={() => finish(false)} title={need === "SETUP" ? "Set up your authenticator" : "Authenticator code"}>
        {need === "SETUP" ? <Setup onDone={() => setNeed("REQUIRED")} /> : <EnterCode onDone={() => finish(true)} onCancel={() => finish(false)} />}
      </Modal>
    </div>
  );
}

function CodeInput({ value, onChange, onEnter }: { value: string; onChange: (v: string) => void; onEnter?: () => void }) {
  return (
    <input
      autoFocus
      className="field !w-44 text-center font-mono text-lg tracking-[0.3em]"
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      onKeyDown={(e) => e.key === "Enter" && value.length === 6 && onEnter?.()}
      placeholder="000000"
      aria-label="Authenticator code"
    />
  );
}

function EnterCode({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await apiRequest<{ session: string; expiresAt: string }>(`${base}/action-code/unlock`, { method: "POST", body: { code } });
      setActionSession(r.session, r.expiresAt);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That code didn't match");
      setCode("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4 text-sm">
      <p className="flex items-start gap-2 text-muted">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />
        This action needs the 6-digit code from your authenticator app. After that, bans, restrictions, coins, red packets, VIP, internal IDs and reports work for 10 minutes without asking again.
      </p>
      <div className="flex items-center gap-2">
        <CodeInput value={code} onChange={setCode} onEnter={() => void submit()} />
        <Button variant="primary" busy={busy} disabled={code.length !== 6} onClick={() => void submit()}>
          Confirm
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </div>
  );
}

function Setup({ onDone }: { onDone: () => void }) {
  const [secret, setSecret] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`${base}/mfa/confirm`, { method: "POST", body: { code } });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That code didn't match");
      setCode("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 text-sm">
      <p>Your account has no authenticator yet. Use Google Authenticator, Microsoft Authenticator or any TOTP app. You only do this once.</p>
      {!secret ? (
        <Button
          variant="primary"
          busy={busy}
          onClick={() => {
            setBusy(true);
            apiRequest<{ secret: string; otpauthUrl: string }>(`${base}/mfa/setup`, { method: "POST", body: {} })
              .then(setSecret)
              .catch((e) => setError(e instanceof Error ? e.message : "Couldn't start"))
              .finally(() => setBusy(false));
          }}
        >
          <KeyRound className="h-4 w-4" /> Show my setup key
        </Button>
      ) : (
        <>
          <p>
            In the app choose <b>Enter a setup key</b> and type this key (time based):
          </p>
          <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono text-base tracking-widest">{secret.secret}</p>
          <p className="break-all text-xs text-muted">or open: {secret.otpauthUrl}</p>
          <p>Then type the code the app shows:</p>
          <div className="flex items-center gap-2">
            <CodeInput value={code} onChange={setCode} onEnter={() => void confirm()} />
            <Button variant="primary" busy={busy} disabled={code.length !== 6} onClick={() => void confirm()}>
              Confirm
            </Button>
          </div>
        </>
      )}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </div>
  );
}
