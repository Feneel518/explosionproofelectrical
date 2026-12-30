"use server";

import { fail } from "@/lib/helpers/actionHelpers/ActionResult";
import { prisma } from "@/lib/prisma/db";
import {
  APPROVAL_SETTINGS_ID,
  applyVariantUpdate,
  productCreateData,
  productUpdateData,
  saveProductMedia,
  variantCreateData,
} from "@/lib/products/approval";
import { requireProductOwner } from "@/lib/check/requireProductOwner";
import { ProductSchema } from "@/lib/validators/dashboard/products/ProductValidator";
import { ProductVariantSchema } from "@/lib/validators/dashboard/products/ProductVariantValidator";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const settingsSchema = z.object({
  sendEmailNotifications: z.boolean(),
});
const ProductUpdateSchema = ProductSchema.safeExtend({ id: z.uuid() });
const VariantUpdateSchema = ProductVariantSchema.extend({ id: z.uuid() });

export async function updateProductApprovalSettingsAction(values: {
  sendEmailNotifications: boolean;
}) {
  await requireProductOwner();
  const parsed = settingsSchema.safeParse(values);
  if (!parsed.success) return fail("Invalid approval settings.");

  await prisma.productApprovalSettings.upsert({
    where: { id: APPROVAL_SETTINGS_ID },
    update: {
      ...parsed.data,
      requireProductApproval: true,
      requireVariantApproval: true,
    },
    create: {
      id: APPROVAL_SETTINGS_ID,
      ...parsed.data,
      requireProductApproval: true,
      requireVariantApproval: true,
    },
  });
  revalidatePath("/superadmin");
  return { ok: true as const, message: "Approval settings saved." };
}

export async function reviewProductApprovalAction(
  requestId: string,
  decision: "APPROVE" | "REJECT",
  note?: string,
) {
  const session = await requireProductOwner();
  const review = z.object({
    requestId: z.uuid(),
    decision: z.enum(["APPROVE", "REJECT"]),
    note: z.string().trim().max(2000).optional(),
  }).safeParse({ requestId, decision, note });
  if (!review.success) return fail("Invalid review decision or note (maximum 2,000 characters).");
  const request = await prisma.productApprovalRequest.findUnique({
    where: { id: requestId },
  });

  if (!request) return fail("Approval request not found.");
  if (request.status !== "PENDING") return fail("This request was already reviewed.");

  if (decision === "REJECT") {
    const changed = await prisma.productApprovalRequest.updateMany({
      where: { id: requestId, status: "PENDING" },
      data: {
        status: "REJECTED",
        reviewedById: session.user.id,
        reviewedAt: new Date(),
        reviewNote: note?.trim() || null,
      },
    });
    if (changed.count !== 1) return fail("This request was already reviewed.");
    revalidatePath("/superadmin");
    return { ok: true as const, message: "Request rejected. Nothing was changed." };
  }

  const parsed = (() => {
    switch (request.type) {
      case "PRODUCT_CREATE": return ProductSchema.safeParse(request.payload);
      case "PRODUCT_UPDATE": return ProductUpdateSchema.safeParse(request.payload);
      case "VARIANT_CREATE": return ProductVariantSchema.safeParse(request.payload);
      case "VARIANT_UPDATE": return VariantUpdateSchema.safeParse(request.payload);
    }
  })();
  if (!parsed.success) return fail("The stored request is invalid and cannot be approved.");

  try {
    const createdId = await prisma.$transaction(async (tx) => {
      const claimed = await tx.productApprovalRequest.updateMany({
        where: { id: requestId, status: "PENDING" },
        data: {
          status: "APPROVED",
          reviewedById: session.user.id,
          reviewedAt: new Date(),
          reviewNote: note?.trim() || null,
        },
      });
      if (claimed.count !== 1) throw new Error("ALREADY_REVIEWED");

      let created: { id: string };
      if (request.type === "PRODUCT_CREATE") {
        const data = ProductSchema.parse(request.payload);
        created = await tx.product.create({
          data: productCreateData(data),
          select: { id: true },
        });
        await saveProductMedia(tx, created.id, data);
      } else if (request.type === "PRODUCT_UPDATE") {
        const data = ProductUpdateSchema.parse(request.payload);
        const target = await tx.product.findFirst({
          where: { id: data.id, deletedAt: null },
          select: { id: true },
        });
        if (!target) throw new Error("TARGET_UNAVAILABLE");
        created = await tx.product.update({
          where: { id: data.id },
          data: productUpdateData(data),
          select: { id: true },
        });
        await saveProductMedia(tx, data.id, data);
      } else if (request.type === "VARIANT_CREATE") {
        const data = ProductVariantSchema.parse(request.payload);
        const parent = await tx.product.findFirst({
          where: { id: data.productId, deletedAt: null },
          select: { id: true },
        });
        if (!parent) throw new Error("PARENT_UNAVAILABLE");
        created = await tx.productVariant.create({
          data: variantCreateData(data),
          select: { id: true },
        });
      } else {
        const data = VariantUpdateSchema.parse(request.payload);
        const target = await tx.productVariant.findUnique({
          where: { id: data.id },
          select: { productId: true },
        });
        if (!target || target.productId !== data.productId) {
          throw new Error("TARGET_UNAVAILABLE");
        }
        const parent = await tx.product.findFirst({
          where: { id: data.productId, deletedAt: null },
          select: { id: true },
        });
        if (!parent) throw new Error("PARENT_UNAVAILABLE");
        created = await applyVariantUpdate(tx, data);
      }

      await tx.productApprovalRequest.update({
        where: { id: requestId },
        data: { createdRecordId: created.id },
      });
      return created.id;
    });

    revalidatePath("/superadmin");
    revalidatePath("/dashboard/products");
    revalidatePath("/catalog", "layout");
    revalidatePath("/");
    if (request.type === "VARIANT_CREATE" || request.type === "VARIANT_UPDATE") {
      const payload = ProductVariantSchema.parse(request.payload);
      revalidatePath(`/dashboard/products/${payload.productId}`);
    }
    const changed = request.type.endsWith("_UPDATE");
    return {
      ok: true as const,
      message: changed
        ? `Approved and applied (${createdId.slice(0, 8)}).`
        : `Approved and added to the catalogue (${createdId.slice(0, 8)}).`,
    };
  } catch (error) {
    if (error instanceof Error && error.message === "TARGET_UNAVAILABLE") {
      return fail("The product or variant no longer exists, so this edit cannot be applied.");
    }
    if (error instanceof Error && error.message === "PARENT_UNAVAILABLE") {
      return fail("The parent product was removed. Restore it before approving this variant.");
    }
    if (error instanceof Error && error.message === "ALREADY_REVIEWED") {
      return fail("This request was already reviewed.");
    }
    return fail("Could not approve this request. Check for a duplicate slug, SKU, or variant name.");
  }
}
