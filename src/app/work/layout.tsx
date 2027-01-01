import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "काम · Work", description: "Shop floor work", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

/** Outside the dashboard on purpose: workers see nothing else. */
export default function WorkLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-[#f3f4f6] text-[#111827]">{children}</div>;
}
