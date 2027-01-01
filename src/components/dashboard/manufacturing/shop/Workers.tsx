"use client";

import * as React from "react";
import { Copy, Link2, MessageCircle, Pencil } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SECTION_WORDS, SECTIONS } from "@/components/work/words";
import { newWorkerLinkAction, saveWorkerAction } from "@/lib/actions/dashboard/manufacturing/shop/workerActions";
import type { Section } from "@/lib/shopfloor/rules";
import type { WorkerRow } from "@/lib/shopfloor/workerAccess";
import { ActionDialog, Choice, MoreMenu, SaveButton, useShopAction, type Opener } from "./ui";

export function WorkerDialog({ worker, ...opener }: { worker?: WorkerRow } & Opener) {
  return <ActionDialog {...opener} title={worker ? `Edit ${worker.name}` : "Add worker"}>{(close) => <WorkerForm worker={worker} close={close} />}</ActionDialog>;
}
function WorkerForm({ worker, close }: { worker?: WorkerRow; close: () => void }) {
  const id = React.useId();
  const { pending, run } = useShopAction();
  const [name, setName] = React.useState(worker?.name ?? "");
  const [section, setSection] = React.useState<Section | null>(worker?.section ?? null);
  const [active, setActive] = React.useState(worker?.active ?? true);
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); if (section) run(() => saveWorkerAction({ id: worker?.id, name, section, active }), close); }}>
      <div className="space-y-2"><Label htmlFor={id}>Name</Label><Input id={id} required maxLength={60} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} /></div>
      <Choice label="What work do they do?" value={section} onChange={setSection} options={SECTIONS.map((value) => ({ value, label: SECTION_WORDS[value][1], sub: SECTION_WORDS[value][0] }))} />
      {worker && <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-5" checked={active} onChange={(event) => setActive(event.target.checked)} />Working with us. Untick to stop the link.</label>}
      <SaveButton pending={pending} disabled={!name.trim() || !section}>Save</SaveButton>
    </form>
  );
}

export function WorkerLink({ worker }: { worker: WorkerRow }) {
  const address = () => window.location.origin + worker.link;
  const send = () => window.open(`https://wa.me/?text=${encodeURIComponent(`${worker.name}, यह आपका काम का लिंक है। इसे दबाओ। किसी और को मत दो।\nThis is your work link. Tap it. Do not share it.\n${address()}`)}`, "_blank", "noopener,noreferrer");
  const copy = async () => {
    try { await navigator.clipboard.writeText(address()); toast.success(`Link for ${worker.name} copied.`); } catch { toast.error("Could not copy. Use WhatsApp instead."); }
  };
  return (
    <>
      <Button className="h-11 flex-1 sm:flex-none" aria-label={`Send the link to ${worker.name} on WhatsApp`} onClick={send}><MessageCircle /><span><span className="hidden sm:inline">Send on </span>WhatsApp</span></Button>
      <Button variant="outline" className="h-11" onClick={copy}><Copy />Copy link</Button>
    </>
  );
}

export function WorkerMenu({ worker }: { worker: WorkerRow }) {
  return <MoreMenu label={worker.name} items={[
    { label: "Edit or stop", icon: Pencil, dialog: (opener) => <WorkerDialog worker={worker} {...opener} /> },
    { label: "New link (phone lost)", icon: Link2, dialog: (opener) => <NewLinkDialog worker={worker} {...opener} /> },
  ]} />;
}
function NewLinkDialog({ worker, ...opener }: { worker: WorkerRow } & Opener) {
  const { pending, run } = useShopAction();
  return (
    <ActionDialog {...opener} title={`New link for ${worker.name}?`} description="The old link stops, and every phone using it is signed out. Then send the new link.">
      {(close) => <Button className="h-11" disabled={pending} onClick={() => run(() => newWorkerLinkAction(worker.id), close)}>{pending ? "Making…" : "Make a new link"}</Button>}
    </ActionDialog>
  );
}
