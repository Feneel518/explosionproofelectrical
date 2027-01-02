"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

const OFTEN = 4_000, IDLE = 15_000, IDLE_AFTER = 5 * 60_000, GIVE_UP = 10_000;

/** Keeps a shop screen up to date when someone else changes something. Nothing typed is lost. `hold` waits, for example while a card is being dragged. */
export function useLive(version: string, hold = false) {
  const router = useRouter();
  const [refreshing, start] = React.useTransition();
  const now = React.useRef({ version, wait: false });
  React.useEffect(() => { now.current = { version, wait: hold || refreshing }; });

  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, busy = false, closed = false, touched = Date.now();
    const visible = () => document.visibilityState === "visible";
    const check = async () => {
      if (busy || closed) return;
      busy = true;
      clearTimeout(timer);
      if (visible() && !now.current.wait) {
        const stop = new AbortController(), late = setTimeout(() => stop.abort(), GIVE_UP);
        try {
          const reply = await fetch("/work/live", { cache: "no-store", signal: stop.signal });
          const changed = reply.status === 401 || (reply.ok && (await reply.text()) !== now.current.version);
          if (changed && !closed && !now.current.wait) start(() => router.refresh());
        } catch { /* No internet: the next check tries again. */ }
        clearTimeout(late);
      }
      busy = false;
      // A hidden screen stops asking, and starts again when it is opened.
      if (!closed && visible()) timer = setTimeout(check, Date.now() - touched > IDLE_AFTER ? IDLE : OFTEN);
    };
    const wake = () => { if (visible()) { touched = Date.now(); void check(); } };
    const touch = () => { touched = Date.now(); };
    timer = setTimeout(check, OFTEN);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("pointerdown", touch);
    return () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("pointerdown", touch);
    };
  }, [router]);
}

export function LiveRefresh({ version }: { version: string }) {
  useLive(version);
  return null;
}
