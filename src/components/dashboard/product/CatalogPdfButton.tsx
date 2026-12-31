"use client";

import { Button } from "@/components/ui/button";
import { useCatalogPdfDownload } from "@/components/marketing/design-preview/useCatalogPdfDownload";
import { Download, LoaderCircle } from "lucide-react";

export default function CatalogPdfButton() {
  const { busy, status, download } = useCatalogPdfDownload();
  return (
    <div className="flex flex-col gap-1 sm:items-end">
      <Button type="button" onClick={download} disabled={busy} aria-busy={busy}>
        {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
        {busy ? "Preparing PDF..." : "Download catalog PDF"}
      </Button>
      <span role="status" className="text-xs text-muted-foreground">{status}</span>
    </div>
  );
}
