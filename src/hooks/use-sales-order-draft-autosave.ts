import { SalesOrderDraftData } from "@/lib/types/SalesOrderTypes";
import { saveSalesOrderDraftSnapshotAction } from "@/lib/actions/dashboard/sales/order/saveSalesOrderDraftSnapshotAction";
import { oneAtATime } from "@/lib/sales/oneAtATime";
import React from "react";

export function useSalesOrderDraftAutosave({
  getDraft,
  initialVersion,
  salesOrderId,
  debounceMs = 1200,
  enabled = true,
}: {
  salesOrderId: string;
  initialVersion: number;
  getDraft: () => SalesOrderDraftData;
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

      const res = await saveSalesOrderDraftSnapshotAction({
        salesOrderId,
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
  }, [enabled, getDraft, salesOrderId, setVersion]);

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
