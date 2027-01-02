"use client";

import * as React from "react";
import Image from "next/image";

const RESIZED = /^https:\/\/([\w-]+\.ufs\.sh|utfs\.io)\//;

/** A casting's or product's photo, sent at about the size it is shown. Shows the stored file if it cannot be resized. */
export function ItemImage({ src, width, alt = "", className }: { src: string; width: number; alt?: string; className?: string }) {
  const [failed, setFailed] = React.useState<string | null>(null);
  if (RESIZED.test(src) && failed !== src) return <Image src={src} alt={alt} width={width} height={width} className={className} onError={() => setFailed(src)} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" className={className} />;
}
