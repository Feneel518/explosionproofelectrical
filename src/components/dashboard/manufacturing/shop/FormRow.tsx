import * as React from "react";
import { Label } from "@/components/ui/label";

export function FormRow({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = React.useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children(id)}</div>;
}
