"use client";

import * as React from "react";
import { Hash, Link2, Pencil, X } from "lucide-react";

import { FileUpload } from "@/components/dashboard/global/FileUpload";
import { ProductVariantCombobox } from "@/components/dashboard/global/ProductVariantCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addPartToProductsAction, saveCastingSetupAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import type { CastingInfo } from "@/lib/shopfloor/queries";
import { COUNT_PLACES, PLACE_LABEL, type Place } from "@/lib/shopfloor/rules";
import { SHOP_PHOTO } from "@/lib/uploadthing/shrinkImage";
import { CountPieces } from "./SectionBoard";
import { ActionDialog, BigNumber, Choice, MoreMenu, SaveButton, useShopAction, type Opener } from "./ui";

export function CastingSetupDialog({ casting, ...opener }: { casting: CastingInfo } & Opener) {
  return <ActionDialog {...opener} title={casting.name}>{(close) => <CastingSetupForm casting={casting} close={close} />}</ActionDialog>;
}
function CastingSetupForm({ casting, close }: { casting: CastingInfo; close: () => void }) {
  const { pending, run } = useShopAction();
  const [needs, setNeeds] = React.useState({ needsMachining: casting.needsMachining, needsDrilling: casting.needsDrilling, needsPainting: casting.needsPainting });
  const [machiningLast, setMachiningLast] = React.useState(casting.machiningLast);
  const [weight, setWeight] = React.useState(casting.standardWeightKg ? String(casting.standardWeightKg) : "");
  const [hindi, setHindi] = React.useState(casting.hindi);
  const [photoUrl, setPhotoUrl] = React.useState(casting.photoUrl);
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => saveCastingSetupAction({ castingMasterId: casting.id, ...needs, machiningLast, standardWeightKg: weight ? Number(weight) : null, photoUrl, hindi }), close); }}>
      <FileUpload endpoint="productImage" kind="IMAGE" imageLimit={SHOP_PHOTO} label="Photo" hint="Made small by itself before it is saved. Workers see it large on their phones." value={photoUrl ? [{ kind: "IMAGE", url: photoUrl, title: casting.name }] : []} onChange={(files) => setPhotoUrl(files.at(-1)?.url ?? null)} />
      <label className="block space-y-2">
        <span className="text-sm font-medium">Hindi name</span>
        <Input lang="hi" value={hindi} maxLength={120} onChange={(event) => setHindi(event.target.value)} className="h-12 text-base" />
        <span className="block text-sm text-muted-foreground">Shown on the workers&apos; phones. It is filled in by itself; change it if your people say it differently, or clear it to go back.</span>
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Work it needs</legend>
        {([["needsMachining", "Machining"], ["needsDrilling", "Drilling"], ["needsPainting", "Painting"]] as const).map(([key, label]) => (
          <label key={key} className="flex min-h-12 items-center gap-3 rounded-lg border px-3"><input type="checkbox" className="size-5" checked={needs[key]} onChange={(event) => setNeeds((now) => ({ ...now, [key]: event.target.checked }))} />{label}</label>
        ))}
      </fieldset>
      {needs.needsMachining && (needs.needsDrilling || needs.needsPainting) && (
        <div className="space-y-2">
          <Choice label="When is it machined?" value={machiningLast ? "last" : "first"} onChange={(value) => setMachiningLast(value === "last")} options={[{ value: "first", label: "First", sub: "The usual order" }, { value: "last", label: "Last", sub: "After its other work is done" }]} />
          <p className="text-sm text-muted-foreground">Workers see what comes next. Work can still be entered in any order.</p>
        </div>
      )}
      <BigNumber label="Usual weight of one piece" decimals unit="kg" value={weight} onChange={setWeight} hint="Leave empty to compare with the last lot." />
      <SaveButton pending={pending}>Save</SaveButton>
    </form>
  );
}

/** Pieces already on the floor when the book starts, or a count correction. */
export function OpeningPiecesDialog({ casting, today, ...opener }: { casting: CastingInfo; today: string } & Opener) {
  return <ActionDialog {...opener} title={`Count ${casting.name}`} description="Choose what is done on the pieces lying in stock, then enter how many you counted. Pieces in a section are counted from their card on the Board.">{(close) => <OpeningPieces casting={casting} today={today} close={close} />}</ActionDialog>;
}
const PLACE_HINT: Partial<Record<Place, string>> = {
  NEW: "Not machined or drilled yet", PAINT: "Machining and drilling both done", STOCK: "All work done. This is the On Hand figure in Inventory",
};
function OpeningPieces({ casting, today, close }: { casting: CastingInfo; today: string; close: () => void }) {
  const [place, setPlace] = React.useState<Place | null>(null);
  return (
    <div className="space-y-5">
      <Choice label="Where?" value={place} onChange={setPlace} options={COUNT_PLACES.map((value) => ({ value, label: PLACE_LABEL[value], sub: PLACE_HINT[value] }))} />
      {place && <CountPieces key={place} castingId={casting.id} place={place} today={today} close={close} />}
    </div>
  );
}

/** One part, many products: a control body used in DOL, RPM meter and others. */
export function UseInProductsDialog({ part, ...opener }: { part: { castingMasterId?: string; rawMaterialId?: string; name: string } } & Opener) {
  return <ActionDialog {...opener} title={`Use ${part.name} in products`} description="Add this part to the parts lists of every product that uses it.">{(close) => <UseInProducts part={part} close={close} />}</ActionDialog>;
}
function UseInProducts({ part, close }: { part: { castingMasterId?: string; rawMaterialId?: string }; close: () => void }) {
  const { pending, run } = useShopAction();
  const [products, setProducts] = React.useState<{ id: string; title: string }[]>([]);
  const [qty, setQty] = React.useState("1");
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => addPartToProductsAction({ castingMasterId: part.castingMasterId, rawMaterialId: part.rawMaterialId, qtyPerUnit: Number(qty), variantIds: products.map((row) => row.id) }), close); }}>
      <ProductVariantCombobox value={null} placeholder="Search and add a product" onChange={(item) => { if (item) setProducts((rows) => rows.some((row) => row.id === item.id) ? rows : [...rows, { id: item.id, title: item.title }]); }} />
      {products.length > 0 && <ul className="space-y-2">{products.map((row) => <li key={row.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm"><span className="min-w-0 break-words">{row.title}</span><Button type="button" size="icon" variant="ghost" aria-label={`Remove ${row.title}`} onClick={() => setProducts((rows) => rows.filter((item) => item.id !== row.id))}><X /></Button></li>)}</ul>}
      <BigNumber label="Pieces in one product" value={qty} onChange={setQty} />
      <p className="text-sm text-[#ffd09b]">Once a product has a parts list, it can be invoiced only when its parts, or finished pieces, are in stock.</p>
      <SaveButton pending={pending} disabled={!products.length || Number(qty || 0) < 1}>Add to {products.length || ""} {products.length === 1 ? "product" : "products"}</SaveButton>
    </form>
  );
}

export function CastingMenu({ casting, today }: { casting: CastingInfo; today: string }) {
  return <MoreMenu label={casting.name} items={[
    { label: "Hindi name, photo, work order and weight", icon: Pencil, dialog: (opener) => <CastingSetupDialog casting={casting} {...opener} /> },
    { label: "Use in products", icon: Link2, dialog: (opener) => <UseInProductsDialog part={{ castingMasterId: casting.id, name: casting.name }} {...opener} /> },
    { label: "Count pieces", icon: Hash, dialog: (opener) => <OpeningPiecesDialog casting={casting} today={today} {...opener} /> },
  ]} />;
}
