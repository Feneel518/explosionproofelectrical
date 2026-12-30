"use client";

import { Check } from "lucide-react";
import Image from "next/image";
import { cn } from "@/lib/utils";

type Props = {
  images: { id: string; url: string; title?: string | null }[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
};

/** Click a photo to show it to the customer; click more to show several, click again to remove one. */
export function ItemImagePicker({ images, selectedIds, onChange }: Props) {
  if (!images.length) return null;
  const count = images.filter((image) => selectedIds.includes(image.id)).length;

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-medium">Photo for this customer</legend>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {images.length === 1
          ? "This product has one photo. Add more to the product to choose between them."
          : count > 0
            ? `${count} of ${images.length} photos will be shown.`
            : "No photo is chosen."}
      </p>
      <div className="flex max-h-96 flex-wrap gap-3 overflow-y-auto p-1">
        {images.map((image, index) => {
          const selected = selectedIds.includes(image.id);
          const label = image.title || `Photo ${index + 1}`;
          return (
            <button
              key={image.id}
              type="button"
              aria-pressed={selected}
              title={label}
              onClick={() => onChange(selected
                ? selectedIds.filter((id) => id !== image.id)
                : images.filter((item) => item.id === image.id || selectedIds.includes(item.id)).map((item) => item.id))}
              className={cn(
                "relative flex w-32 cursor-pointer flex-col rounded-md border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected ? "border-primary ring-1 ring-primary" : "hover:border-foreground/40",
              )}>
              <span className="relative block aspect-square w-full overflow-hidden rounded-sm bg-muted">
                <Image src={image.url} alt="" fill sizes="128px" className={cn("object-contain p-1", !selected && "opacity-70")} />
              </span>
              {selected && (
                <span className="absolute right-1 top-1 rounded-full bg-primary p-1 text-primary-foreground">
                  <Check className="size-3" aria-hidden />
                </span>
              )}
              <span className="mt-2 line-clamp-2 block text-xs">{label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
