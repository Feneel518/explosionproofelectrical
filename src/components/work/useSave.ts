"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import type { ShopResult } from "@/lib/shopfloor/ledger";

const NO_LINE = "इंटरनेट नहीं है। फिर से दबाओ। / No internet. Press again.";

export function useSave() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [problem, setProblem] = React.useState<string | null>(null);
  /** The line broke, so it may or may not have been saved. */
  const [unsure, setUnsure] = React.useState(false);
  const send = (work: () => Promise<ShopResult>, done: (result: ShopResult & { ok: true }) => void) => start(async () => {
    setProblem(null);
    try {
      const result = await work();
      setUnsure(false);
      if (result.ok) done(result); else setProblem(result.message);
      router.refresh();
    } catch { setProblem(NO_LINE); setUnsure(true); }
  });
  return { pending, problem, unsure, send };
}
