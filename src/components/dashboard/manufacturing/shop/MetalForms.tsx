"use client";

import * as React from "react";
import { Hash, Pencil, Scale, Undo } from "lucide-react";

import { FormRow } from "./FormRow";
import { RawMaterialCombobox } from "@/components/dashboard/global/RawMaterialCombobox";
import { Input } from "@/components/ui/input";
import { countAction, giveMetalAction, returnMetalAction, saveMakerAction, saveMetalAction, setMakerBalanceAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { fmtKg } from "@/lib/shopfloor/format";
import type { Metal } from "@/lib/shopfloor/queries";
import { afterJalan, DEFAULT_BILL_TOLERANCE, DEFAULT_JALAN, kg, MAKER_LABEL, type MakerKind, type RateBasis } from "@/lib/shopfloor/rules";
import { ActionDialog, BigNumber, Choice, emptyExtra, MoreDetails, MoreMenu, SaveButton, useShopAction, type Opener } from "./ui";

export type MakerOption = { id: string; name: string; kind: MakerKind; balanceKg: number };

/** Give metal to a maker, or take unused metal back. */
export function MetalMoveDialog({ mode, metals, makers, makerId, metalId, today, ...opener }: { mode: "give" | "return"; metals: Metal[]; makers: MakerOption[]; makerId?: string; metalId?: string; today: string } & Opener) {
  const give = mode === "give";
  return (
    <ActionDialog {...opener} title={give ? "Give metal" : "Take metal back"} description={give ? "Weigh it, then save. Jalan is worked out for you." : "Unused metal coming back to the godown."}>
      {(close) => <MetalMoveForm {...{ give, metals, makers, makerId, metalId, today, close }} />}
    </ActionDialog>
  );
}
function MetalMoveForm({ give, metals, makers, makerId, metalId, today, close }: { give: boolean; metals: Metal[]; makers: MakerOption[]; makerId?: string; metalId?: string; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const [who, setWho] = React.useState<string | null>(makerId ?? (makers.length === 1 ? makers[0].id : null));
  const [what, setWhat] = React.useState<string | null>(metalId ?? (metals.length === 1 ? metals[0].id : null));
  const [weight, setWeight] = React.useState("");
  const [extra, setExtra] = React.useState(() => emptyExtra(today));
  const metal = metals.find((row) => row.id === what);
  const maker = makers.find((row) => row.id === who);
  const given = Number(weight || 0);
  const { burnt, usable } = afterJalan(given, metal?.jalanPercent ?? 0);
  const tooMuch = give && metal != null && given > metal.inStock;
  if (!metals.length) return <p>First add your ingot and scrap on the Metal godown page.</p>;
  if (!makers.length) return <p>First add a foundry man or die holder on the Foundry page.</p>;
  return (
    <form className="space-y-5" onSubmit={(event) => {
      event.preventDefault();
      if (!who || !what) return;
      run(() => (give ? giveMetalAction : returnMetalAction)({ ...extra, makerId: who, rawMaterialId: what, weightKg: given }), close);
    }}>
      {!makerId && <Choice label={give ? "Who is taking it?" : "Who is returning it?"} value={who} onChange={setWho} options={makers.map((row) => ({ value: row.id, label: row.name, sub: `${MAKER_LABEL[row.kind]} · has ${fmtKg(row.balanceKg)}` }))} />}
      <Choice label="Which metal?" value={what} onChange={setWhat} options={metals.map((row) => ({ value: row.id, label: row.name, sub: `${fmtKg(row.inStock)} in godown` }))} />
      <BigNumber label="Weight" decimals unit="kg" value={weight} onChange={setWeight} />
      {tooMuch && <p role="alert" className="text-sm text-[#ffa6ad]">Only {fmtKg(metal.inStock)} in the godown.</p>}
      {metal && given > 0 && !tooMuch && (
        <div className="space-y-2 rounded-lg bg-muted p-4">
          <div className="flex h-2 overflow-hidden rounded-full" aria-hidden="true"><span className="bg-white/70" style={{ flexGrow: usable }} /><span className="bg-primary" style={{ flexGrow: burnt }} /></div>
          <p className="text-sm">{fmtKg(burnt)} jalan ({metal.jalanPercent}%). {give ? <>He must give <strong>{fmtKg(usable)}</strong> of castings.</> : <>His balance goes down by <strong>{fmtKg(usable)}</strong>.</>}</p>
          {maker && <p className="text-sm text-muted-foreground">Balance with {maker.name}: {fmtKg(maker.balanceKg)} → {fmtKg(kg(maker.balanceKg + (give ? usable : -usable)))}</p>}
        </div>
      )}
      <MoreDetails value={extra} onChange={setExtra} today={today} billNo />
      <SaveButton pending={pending} disabled={!who || !what || given <= 0 || tooMuch}>{give ? "Give metal" : "Take back"}</SaveButton>
    </form>
  );
}

export function CountMetalDialog({ metal, today, ...opener }: { metal: Metal; today: string } & Opener) {
  return <ActionDialog {...opener} title={`Count ${metal.name}`} description={`The book says ${fmtKg(metal.inStock)}. Enter what you weighed.`}>{(close) => <CountForm metal={metal} today={today} close={close} />}</ActionDialog>;
}
function CountForm({ metal, today, close }: { metal: Metal; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const [counted, setCounted] = React.useState("");
  const [extra, setExtra] = React.useState(() => emptyExtra(today));
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => countAction({ ...extra, rawMaterialId: metal.id, place: "STOCK", counted: Number(counted) }), close); }}>
      <BigNumber label="Actual weight in godown" decimals unit="kg" value={counted} onChange={setCounted} />
      <MoreDetails value={extra} onChange={setExtra} today={today} />
      <SaveButton pending={pending} disabled={counted === ""}>Save count</SaveButton>
    </form>
  );
}

export function MetalSetupDialog({ metal, ...opener }: { metal?: Metal } & Opener) {
  return <ActionDialog {...opener} title={metal ? metal.name : "Add a metal"} description="Ingot, scrap or any metal the foundry melts. It must be a raw material counted in kg.">{(close) => <MetalSetupForm metal={metal} close={close} />}</ActionDialog>;
}
function MetalSetupForm({ metal, close }: { metal?: Metal; close: () => void }) {
  const { pending, run } = useShopAction();
  const [id, setId] = React.useState<string | null>(metal?.id ?? null);
  const [jalan, setJalan] = React.useState(String(metal?.jalanPercent ?? DEFAULT_JALAN.ingot));
  const [tolerance, setTolerance] = React.useState(String(metal?.tolerancePercent ?? DEFAULT_BILL_TOLERANCE));
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); if (id) run(() => saveMetalAction({ rawMaterialId: id, jalanPercent: Number(jalan || 0), tolerancePercent: Number(tolerance || 0) }), close); }}>
      {!metal && <RawMaterialCombobox value={id} placeholder="Choose from raw materials" onChange={(item) => { setId(item?.id ?? null); if (item) setJalan(String(/scrap/i.test(item.companyItemName) ? DEFAULT_JALAN.scrap : DEFAULT_JALAN.ingot)); }} />}
      <BigNumber label="Jalan (burns while melting)" decimals unit="%" value={jalan} onChange={setJalan} hint="Usually 3% for ingot and 5% for scrap." />
      <BigNumber label="Bill weight difference allowed" decimals unit="%" value={tolerance} onChange={setTolerance} hint="Goods receipt asks for a reason above this." />
      <SaveButton pending={pending} disabled={!id}>Save</SaveButton>
    </form>
  );
}

export function SetBalanceDialog({ maker, today, ...opener }: { maker: MakerOption; today: string } & Opener) {
  return <ActionDialog {...opener} title={`Set balance for ${maker.name}`} description={`The book says he has ${fmtKg(maker.balanceKg)}. Use this for the opening balance, or after you both agree a new figure.`}>{(close) => <SetBalanceForm maker={maker} today={today} close={close} />}</ActionDialog>;
}
function SetBalanceForm({ maker, today, close }: { maker: MakerOption; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const [balance, setBalance] = React.useState("");
  const [side, setSide] = React.useState<"his" | "ours">("his");
  const [notes, setNotes] = React.useState("");
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => setMakerBalanceAction({ date: today, makerId: maker.id, balanceKg: Number(balance) * (side === "his" ? 1 : -1), notes }), close); }}>
      <BigNumber label="Agreed balance" decimals unit="kg" value={balance} onChange={setBalance} />
      <Choice label="Whose side?" value={side} onChange={setSide} options={[{ value: "his", label: "He is holding our metal" }, { value: "ours", label: "We owe him metal" }]} />
      <FormRow label="Reason">{(id) => <Input id={id} required maxLength={500} value={notes} placeholder="Opening balance" onChange={(event) => setNotes(event.target.value)} />}</FormRow>
      <SaveButton pending={pending} disabled={balance === "" || !notes.trim()}>Save balance</SaveButton>
    </form>
  );
}

export type MakerSetup = { id: string; name: string; kind: MakerKind; phone: string | null; rateBasis: RateBasis; defaultRate: number; isActive: boolean };
export function MakerDialog({ maker, ...opener }: { maker?: MakerSetup } & Opener) {
  return <ActionDialog {...opener} title={maker ? `Edit ${maker.name}` : "Add who makes castings"}>{(close) => <MakerForm maker={maker} close={close} />}</ActionDialog>;
}
function MakerForm({ maker, close }: { maker?: MakerSetup; close: () => void }) {
  const { pending, run } = useShopAction();
  const [form, setForm] = React.useState({ name: maker?.name ?? "", phone: maker?.phone ?? "", kind: maker?.kind ?? ("FOUNDRY" as MakerKind), rateBasis: maker?.rateBasis ?? ("KG" as RateBasis), rate: maker ? String(maker.defaultRate) : "", isActive: maker?.isActive ?? true });
  const set = (patch: Partial<typeof form>) => setForm((now) => ({ ...now, ...patch }));
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => saveMakerAction({ id: maker?.id, name: form.name, phone: form.phone, kind: form.kind, rateBasis: form.rateBasis, defaultRate: Number(form.rate || 0), isActive: form.isActive }), close); }}>
      <Choice label="Who is this?" columns="grid-cols-1 sm:grid-cols-3" value={form.kind} onChange={(kind) => set({ kind, ...(maker ? {} : { rateBasis: kind === "VENDOR" ? "PIECE" : "KG" }) })} options={[
        { value: "FOUNDRY", label: "Foundry man", sub: "Casts our metal" }, { value: "DIE_HOLDER", label: "Die holder", sub: "Uses our die" }, { value: "VENDOR", label: "Outside vendor", sub: "His own metal" },
      ]} />
      <FormRow label="Name">{(id) => <Input id={id} required maxLength={120} value={form.name} onChange={(event) => set({ name: event.target.value })} />}</FormRow>
      <FormRow label="Phone (optional)">{(id) => <Input id={id} type="tel" maxLength={40} value={form.phone} onChange={(event) => set({ phone: event.target.value })} />}</FormRow>
      <Choice label="Paid by" value={form.rateBasis} onChange={(rateBasis) => set({ rateBasis })} options={[{ value: "KG", label: "Weight (per kg)" }, { value: "PIECE", label: "Piece" }]} />
      <BigNumber label={form.rateBasis === "KG" ? "Rate for 1 kg" : "Rate for 1 piece"} decimals unit="₹" value={form.rate} onChange={(rate) => set({ rate })} hint="You can change it for any casting when it arrives." />
      {maker && <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-5" checked={form.isActive} onChange={(event) => set({ isActive: event.target.checked })} />Still working with us</label>}
      <SaveButton pending={pending} disabled={!form.name.trim()}>Save</SaveButton>
    </form>
  );
}

export function MetalMenu({ metal, today }: { metal: Metal; today: string }) {
  return <MoreMenu label={metal.name} items={[
    { label: "Count", icon: Hash, dialog: (opener) => <CountMetalDialog metal={metal} today={today} {...opener} /> },
    { label: "Jalan and tolerance", icon: Pencil, dialog: (opener) => <MetalSetupDialog metal={metal} {...opener} /> },
  ]} />;
}

export function MakerMenu({ maker, metals, balanceKg, today }: { maker: MakerSetup; metals: Metal[]; balanceKg: number; today: string }) {
  const option = { id: maker.id, name: maker.name, kind: maker.kind, balanceKg };
  return <MoreMenu label={maker.name} items={[
    ...(maker.kind === "VENDOR" ? [] : [
      { label: "Metal came back", icon: Undo, dialog: (opener: Opener) => <MetalMoveDialog mode="return" metals={metals} makers={[option]} makerId={maker.id} today={today} {...opener} /> },
      { label: "Set balance", icon: Scale, dialog: (opener: Opener) => <SetBalanceDialog maker={option} today={today} {...opener} /> },
    ]),
    { label: "Edit details", icon: Pencil, dialog: (opener: Opener) => <MakerDialog maker={maker} {...opener} /> },
  ]} />;
}
