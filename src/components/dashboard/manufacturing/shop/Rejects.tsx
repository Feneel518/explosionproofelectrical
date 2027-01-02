"use client";

import Link from "next/link";
import { ArrowRight, ThumbsDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { decideRejectAction, undoEntryAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { BadFields, useBad, type BadCasting, type Shared } from "./SectionBoard";
import { ActionDialog, SaveButton, useShopAction } from "./ui";

/** Shown only while the office has something to decide. */
export function RejectNotice({ count }: { count: number }) {
  if (!count) return null;
  return (
    <Link href="/dashboard/manufacturing/rejects" className="flex min-h-14 items-center gap-3 rounded-xl border border-[#ffa6ad]/40 bg-[#ffa6ad]/10 px-5 py-3 font-medium hover:bg-[#ffa6ad]/15 focus-visible:outline-2 focus-visible:outline-ring">
      <ThumbsDown className="size-5 shrink-0 text-[#ffa6ad]" aria-hidden="true" /><span className="flex-1">{count === 1 ? "1 report of bad pieces is" : `${count} reports of bad pieces are`} waiting for you</span><ArrowRight className="size-5 shrink-0" aria-hidden="true" />
    </Link>
  );
}

export type WaitingReject = { entryId: string; name: string; qty: number; reason: string | null; casting: BadCasting | null };

export function RejectActions({ row, makers, metals }: { row: WaitingReject } & Pick<Shared, "makers" | "metals">) {
  const { pending, run } = useShopAction();
  const { casting } = row, title = `${row.qty} bad ${row.name}`;
  return (
    <>
      {casting ? (
        <ActionDialog trigger={<Button className="h-11 flex-1 sm:flex-none">Foundry or scrap</Button>} title={title} description="Say where they go. This changes the foundry's bill or your scrap metal.">{(close) => <DecideForm row={{ ...row, casting }} makers={makers} metals={metals} close={close} />}</ActionDialog>
      ) : <Button className="h-11 flex-1 sm:flex-none" disabled={pending} onClick={() => run(() => decideRejectAction({ entryId: row.entryId, to: "SCRAP", rawMaterialId: null, weightKg: 0, reason: row.reason }))}>Write off</Button>}
      <ActionDialog trigger={<Button variant="outline" className="h-11">They are good</Button>} title={`${title}: good after all?`} description="They go back to where they were before the worker reported them.">
        {(close) => <Button className="h-11" disabled={pending} onClick={() => run(() => undoEntryAction(row.entryId), close)}>{pending ? "Saving…" : "Put them back"}</Button>}
      </ActionDialog>
    </>
  );
}

function DecideForm({ row, makers, metals, close }: { row: WaitingReject & { casting: BadCasting }; close: () => void } & Pick<Shared, "makers" | "metals">) {
  const { pending, run } = useShopAction();
  const state = useBad(row.casting, makers, metals, row);
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); const { value } = state; if (value) run(() => decideRejectAction({ ...value, entryId: row.entryId }), close); }}>
      <BadFields state={state} />
      <SaveButton pending={pending} disabled={!state.value}>Save</SaveButton>
    </form>
  );
}
