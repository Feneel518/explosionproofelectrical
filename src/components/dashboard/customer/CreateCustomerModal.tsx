"use client";

import type { ComponentProps } from "react";
import { ResponsiveModal } from "@/components/dashboard/global/ResponsiveModal";
import CustomerForm from "./CustomerForm";

type Props = Pick<ComponentProps<typeof CustomerForm>, "initial" | "createAction"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: NonNullable<ComponentProps<typeof CustomerForm>["onCreated"]>;
};

export function CreateCustomerModal({ open, onOpenChange, onCreated, ...props }: Props) {
  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      trigger={null}
      title={<span className="sr-only">New customer</span>}
      description={<span className="sr-only">Enter the customer’s billing and contact details.</span>}
      dialogClassName="sm:max-w-3xl">
      <CustomerForm
        {...props}
        mode="create"
        onCancel={() => onOpenChange(false)}
        onCreated={(customer) => {
          onCreated(customer);
          onOpenChange(false);
        }}
      />
    </ResponsiveModal>
  );
}
