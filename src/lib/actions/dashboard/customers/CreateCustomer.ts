"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/check/permissions";
import { insertCustomer } from "@/lib/customers/insertCustomer";
import { prisma } from "@/lib/prisma/db";
import { CustomerSchema, type CustomerSchemaRequest } from "@/lib/validators/dashboard/customers/CustomerValidator";

export async function createCustomerAction(values: CustomerSchemaRequest) {
  const { user } = await requirePermission("master.write");
  const parsed = CustomerSchema.safeParse(values);
  if (!parsed.success) return { ok: false as const, message: "Check the customer details and try again." };

  try {
    const customer = await insertCustomer(prisma, parsed.data, user.id);
    revalidatePath("/dashboard/customers");
    return { ok: true as const, message: "Customer created successfully.", data: customer };
  } catch (error) {
    console.error("Customer creation failed", error instanceof Error ? error.name : "Unknown error");
    return { ok: false as const, message: "Could not create the customer. Try again." };
  }
}
