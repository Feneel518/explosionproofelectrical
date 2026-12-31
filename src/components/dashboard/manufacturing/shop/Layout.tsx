import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** Same heading, card and row as the other dashboard pages. */
export function PageHeader({ title, description, children }: { title: string; description: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1><p className="text-sm text-muted-foreground">{description}</p></div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-card", className)} aria-label={title}>
      {title && <div className="flex min-h-14 items-center justify-between gap-3 border-b px-5 py-3"><h2 className="font-semibold">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-5 py-12 text-center text-sm text-muted-foreground">{children}</div>;
}

/** One thing per line: picture, name, a figure, then its buttons. */
export function Row({ picture, title, note, figure, figureNote, actions, actionsClass, children, className }: { picture?: ReactNode; title: ReactNode; note?: ReactNode; figure?: ReactNode; figureNote?: ReactNode; actions?: ReactNode; actionsClass?: string; children?: ReactNode; className?: string }) {
  return (
    <li className={cn("px-5 py-4", className)}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-40 items-center gap-4">
          {picture}
          <div className="min-w-0"><p className="font-medium break-words">{title}</p>{note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}</div>
        </div>
        {figure != null && <div className="shrink-0 text-right sm:w-36"><p className="text-lg font-semibold tabular-nums">{figure}</p>{figureNote && <p className="text-xs text-muted-foreground">{figureNote}</p>}</div>}
        {actions && <div className={cn("flex w-full items-center gap-2 sm:w-auto sm:justify-end", actionsClass)}>{actions}</div>}
      </div>
      {children}
    </li>
  );
}
export function Rows({ children }: { children: ReactNode }) {
  return <ul className="divide-y">{children}</ul>;
}

/** The shop from left to right as one strip. */
export function FlowStrip({ steps }: { steps: { href: string; icon: LucideIcon; label: string; value: string; note: string }[] }) {
  return (
    <nav aria-label="Where the material is" className="overflow-hidden rounded-xl border bg-card">
      <ol className="grid grid-cols-2 md:grid-cols-4 2xl:grid-cols-7">
        {steps.map(({ href, icon: Icon, label, value, note }, index) => (
          <li key={label} className="-mr-px -mb-px border-r border-b">
            <Link href={href} className="block h-full p-5 hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
              <span className="flex items-center justify-between text-muted-foreground"><Icon className="size-5" aria-hidden="true" />{index < steps.length - 1 && <ArrowRight className="size-4 opacity-60" aria-hidden="true" />}</span>
              <span className="mt-4 block text-sm text-muted-foreground">{label}</span>
              <span className="mt-1 block text-2xl font-semibold tabular-nums">{value}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{note}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
