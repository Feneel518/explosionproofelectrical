"use client";

import { useState, type ComponentProps, type ComponentType } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RequestQuoteModal } from "./RequestQuoteModal";
import styles from "./quote-dialog.module.css";

type Props = ComponentProps<typeof RequestQuoteModal>;
const load = () => import("./RequestQuoteModal").then((module) => module.RequestQuoteModal);

/** The quote button on its own; the dialog and form are downloaded when someone goes to use it. */
export function LazyQuoteModal(props: Props) {
  const [Modal, setModal] = useState<ComponentType<Props> | null>(null);
  const [failed, setFailed] = useState(false);
  if (Modal) return <Modal {...props} defaultOpen />;
  if (failed) return <a href="/contact" className={cn(styles.trigger, props.triggerClassName)}>{props.triggerLabel ?? "Request a quote"} <ArrowUpRight size={17} aria-hidden="true" /></a>;
  const warm = () => { load().catch(() => undefined); };
  return <button type="button" aria-haspopup="dialog" className={cn(styles.trigger, props.triggerClassName)} onPointerEnter={warm} onFocus={warm} onClick={() => { load().then((component) => setModal(() => component), () => setFailed(true)); }}>
    {props.triggerLabel ?? "Request a quote"} <ArrowUpRight size={17} aria-hidden="true" />
  </button>;
}
