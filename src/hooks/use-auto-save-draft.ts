import { saveQuotationDraftSnapshotAction } from "@/lib/actions/dashboard/sales/quotation/saveQuotationDraftSnapshotAction";
import { QuotationDraftData } from "@/lib/types/QuotationType";
import { oneAtATime } from "@/lib/sales/oneAtATime";
import React from "react";
import { UseFormReturn } from "react-hook-form";

export function useQuotationDraftAutosave({
  getDraft,
  initialVersion,
  quotationId,
  debounceMs = 1200,
  enabled = true,
}: {
  quotationId: string;
  initialVersion: number;
  getDraft: () => QuotationDraftData; // return latest form snapshot
  enabled?: boolean;
  debounceMs?: number;
}) {
  const [version, setVersionState] = React.useState(initialVersion);
  // A save can start before React has rendered the version the last one returned.
  const versionRef = React.useRef(initialVersion);
  const setVersion = React.useCallback((next: number) => {
    versionRef.current = next;
    setVersionState(next);
  }, []);
  const [status, setStatus] = React.useState<
    "idle" | "saving" | "saved" | "error" | "conflict"
  >("idle");

  const [savedAt, setSavedAt] = React.useState<string | null>(null);

  const timerRef = React.useRef<number | null>(null);

  const saveNow = React.useCallback(async () => {
    if (!enabled) return { ok: false as const, skipped: true as const };

    setStatus("saving");

    try {
      const draft = getDraft();
      const res = await saveQuotationDraftSnapshotAction({
        quotationId,
        draft,
        clientVersion: versionRef.current,
      });

      if (!res.ok) {
        if ((res as any).code === "VERSION_CONFLICT") {
          setStatus("conflict");
        } else {
          setStatus("error");
        }
        return res;
      }

      setVersion(res.serverVersion);
      setSavedAt(res.savedAt);
      setStatus("saved");
      return res;
    } catch (error) {
      setStatus("error");
      throw error;
    }
  }, [enabled, getDraft, quotationId, setVersion]);

  const saveNowRef = React.useRef(saveNow);
  React.useEffect(() => {
    saveNowRef.current = saveNow;
  }, [saveNow]);
  const [queue] = React.useState(oneAtATime);
  const runSave = React.useCallback(() => queue(() => saveNowRef.current()), [queue]);

  const triggerSave = React.useCallback(() => {
    if (!enabled) return;

    if (timerRef.current) window.clearTimeout(timerRef.current);

    timerRef.current = window.setTimeout(() => {
      runSave().catch(() => undefined);
    }, debounceMs);
  }, [enabled, debounceMs, runSave]);

  const flushSave = React.useCallback(async () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    return await runSave();
  }, [runSave]);

  // optional cleanup
  React.useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  return {
    triggerSave,
    flushSave,
    status,
    savedAt,
    version,
    setVersion,
    setStatus,
  };
}
