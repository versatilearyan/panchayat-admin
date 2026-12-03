/**
 * Hidden sections (Private chat access, internal IDs): not in the menu. Tap the Panchayat logo 5 times quickly,
 * or press Ctrl + Shift + L, and enter the authenticator code: they show for 10 minutes, then hide again
 * (a code typed for a ban or coins doesn't show them). The server also refuses them without the code
 * (X-Action-Session), so they are not only hidden on screen.
 */
import { useEffect, useState } from "react";
import { ACTION_UNLOCK_EVENT, actionUnlockedUntil, requestActionUnlock, setActionSession } from "./api";

let revealUntil = 0;

function shownUntil(): number | null {
  const u = actionUnlockedUntil();
  return u && revealUntil > Date.now() ? Math.min(u, revealUntil) : null;
}

/** Asks for the authenticator code (when needed) and shows the hidden sections. */
export async function openHidden(): Promise<boolean> {
  // Always a fresh code for the hidden sections
  if (!shownUntil()) setActionSession(null);
  const ok = await requestActionUnlock();
  if (!ok) return false;
  revealUntil = actionUnlockedUntil() ?? 0;
  window.dispatchEvent(new Event(ACTION_UNLOCK_EVENT));
  return true;
}

/** Hides them again now (and ends the unlock). */
export function closeHidden() {
  revealUntil = 0;
  setActionSession(null);
}

export function useHiddenUnlocked(): boolean {
  const [until, setUntil] = useState<number | null>(shownUntil);
  useEffect(() => {
    const on = () => setUntil(shownUntil());
    window.addEventListener(ACTION_UNLOCK_EVENT, on);
    return () => window.removeEventListener(ACTION_UNLOCK_EVENT, on);
  }, []);
  // Hide again the moment the 10 minutes are over
  useEffect(() => {
    if (!until) return;
    const t = window.setTimeout(() => setUntil(shownUntil()), Math.max(0, until - Date.now()) + 500);
    return () => window.clearTimeout(t);
  }, [until]);
  return Boolean(until && until > Date.now());
}
