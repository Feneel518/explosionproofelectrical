"use client";

import { useState } from "react";

/** Downloads the current catalog, reporting progress as text. */
export function useCatalogPdfDownload() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const download = async () => {
    if (busy) return;
    setBusy(true);
    setStatus("Preparing the complete product catalog...");
    try {
      const response = await fetch("/api/catalog/pdf");
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) throw new Error("Download failed");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "ExEC-Product-Catalog.pdf";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatus("Your PDF is ready. Check your downloads.");
    } catch {
      setStatus("The PDF could not be downloaded. Please try again.");
    } finally { setBusy(false); }
  };
  return { busy, status, download };
}
