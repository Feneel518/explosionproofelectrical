"use client";

import { Suspense, useCallback, useEffect, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";

const CHANGED = "exec:url-param";

function subscribe(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener(CHANGED, notify);
  return () => { window.removeEventListener("popstate", notify); window.removeEventListener(CHANGED, notify); };
}

/**
 * State kept in the URL query. Unlike `useSearchParams` (and nuqs, which uses it), this does
 * not opt the component out of pre-rendering: cached pages hold the full default content for
 * visitors and search engines, and the query is applied straight after hydration.
 * Render <UrlParamSync /> once alongside it so in-app links to the same page also apply.
 */
export function useUrlParam(key: string, { defaultValue = "", history = "replace" }: { defaultValue?: string; history?: "push" | "replace" } = {}) {
  const value = useSyncExternalStore(subscribe, () => new URLSearchParams(window.location.search).get(key) ?? defaultValue, () => defaultValue);
  const setValue = useCallback((next: string | null) => {
    const url = new URL(window.location.href);
    if (!next || next === defaultValue) url.searchParams.delete(key); else url.searchParams.set(key, next);
    if (url.href !== window.location.href) window.history[history === "push" ? "pushState" : "replaceState"](null, "", url);
    window.dispatchEvent(new Event(CHANGED));
  }, [key, defaultValue, history]);
  return [value, setValue] as const;
}

function Sync() {
  const params = useSearchParams();
  useEffect(() => { window.dispatchEvent(new Event(CHANGED)); }, [params]);
  return null;
}

export function UrlParamSync() {
  return <Suspense fallback={null}><Sync /></Suspense>;
}
