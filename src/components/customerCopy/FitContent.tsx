"use client";

import { FC, startTransition, useLayoutEffect, useRef, useState } from "react";

interface FitContentProps {
  children: React.ReactNode;
  /**
   * Called when the page overflows its A4 height with how many item rows fit
   * on it; the parent moves the rest to the next page. Calling it twice with
   * the same number must be harmless, so it carries a count, not a delta.
   */
  onResize: (fitCount: number) => void;
}

/**
 * Paginates an item table inside an `A4Page`.
 *
 * It measures the page once per render and asks the parent to move every
 * overflowing row in a single step. The old version moved one row per render
 * from a ref callback, which chained one synchronous update per item and
 * crashed long documents with React error #185 ("Maximum update depth
 * exceeded"). It also looped forever when a single row was taller than a page.
 */
const FitContent: FC<FitContentProps> = ({ children, onResize }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const onResizeRef = useRef(onResize);
  // Bumped when the content changes size after mount (web fonts, images).
  const [layoutVersion, setLayoutVersion] = useState(0);

  useLayoutEffect(() => {
    onResizeRef.current = onResize;
  });

  useLayoutEffect(() => {
    const element = containerRef.current;
    const page = element?.closest<HTMLElement>("[data-a4-page]");
    if (!element || !page) return;

    const minPageHeight = parseFloat(getComputedStyle(page).minHeight);
    if (!Number.isFinite(minPageHeight) || minPageHeight <= 0) return;

    const overflow = page.getBoundingClientRect().height - minPageHeight;
    if (overflow <= 1) return;

    const rows = Array.from(
      element.querySelectorAll<HTMLElement>("tbody > tr"),
    );
    // A single row taller than a page can't be split; leave it where it is.
    if (rows.length <= 1) return;

    let freed = 0;
    let fitCount = rows.length;
    while (fitCount > 1 && freed < overflow) {
      fitCount--;
      freed += rows[fitCount].getBoundingClientRect().height;
    }

    if (fitCount < rows.length) {
      // A transition keeps a long cascade of pages from counting as nested
      // synchronous updates.
      startTransition(() => onResizeRef.current(fitCount));
    }
  });

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;

    let lastHeight = element.getBoundingClientRect().height;
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.contentRect.height;
      if (Math.abs(height - lastHeight) > 1) {
        lastHeight = height;
        setLayoutVersion((version) => version + 1);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} data-fit-content-version={layoutVersion}>
      {children}
    </div>
  );
};

export default FitContent;
