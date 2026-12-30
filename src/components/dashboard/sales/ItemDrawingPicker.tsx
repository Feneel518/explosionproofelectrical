"use client";

import { ExternalLink } from "lucide-react";
import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

type Props = {
  drawings: { id: string; url: string; title?: string | null }[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
};

/** Tick the drawings the customer should receive. Each one can be opened to check it first. */
export function ItemDrawingPicker({ drawings, selectedIds, onChange }: Props) {
  const baseId = useId();
  if (!drawings.length) return null;
  const count = drawings.filter((drawing) => selectedIds.includes(drawing.id)).length;

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-medium">Drawing for this customer</legend>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {count > 0 ? `${count} of ${drawings.length} drawings will be shown.` : "No drawing is chosen."}
      </p>
      <ul className="max-h-80 space-y-2 overflow-y-auto">
        {drawings.map((drawing, index) => {
          const selected = selectedIds.includes(drawing.id);
          const label = drawing.title || `Drawing ${index + 1}`;
          const id = `${baseId}-${drawing.id}`;
          return (
            <li key={drawing.id} className={cn("flex items-center gap-3 rounded-md border p-3", selected && "border-primary")}>
              <Checkbox
                id={id}
                checked={selected}
                onCheckedChange={(value) => onChange(drawings
                  .filter((item) => item.id === drawing.id ? value === true : selectedIds.includes(item.id))
                  .map((item) => item.id))}
              />
              <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer break-words text-sm">{label}</label>
              <a
                href={drawing.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${label}`}
                className="inline-flex shrink-0 items-center gap-1 text-xs underline">
                Open <ExternalLink className="size-3" aria-hidden />
              </a>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
