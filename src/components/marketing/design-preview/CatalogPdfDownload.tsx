"use client";

import { Download, LoaderCircle } from "lucide-react";
import styles from "./catalog.module.css";
import { useCatalogPdfDownload } from "./useCatalogPdfDownload";

export function CatalogPdfDownload() {
  const { busy, status, download } = useCatalogPdfDownload();
  return <div className={styles.shareBlock}>
    <div className={styles.shareActions}><button type="button" onClick={download} disabled={busy} aria-busy={busy}>
      {busy ? <LoaderCircle size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
      {busy ? "Preparing PDF..." : "Download full catalog PDF"}
    </button></div>
    <span className={styles.shareStatus} role="status">{status}</span>
  </div>;
}
