"use server";

import { z } from "zod";
import { requireAuth } from "@/lib/check/requireAuth";
import { prisma } from "@/lib/prisma/db";
import type { GmailAttachmentRequest } from "@/lib/gmail/attachments";
import { readGmailOrderPdf } from "@/lib/gmail/pdfImport";
import { reviewedOrderPdfSchema, type ReviewedOrderPdf } from "@/lib/gmail/orderPdfSchema";
import { applyGmailPdfOrderDraft } from "@/lib/gmail/orderPdfDraft";

export async function extractGmailOrderPdfAction(request: GmailAttachmentRequest) {
  const { user } = await requireAuth();
  return readGmailOrderPdf(user.id, request);
}

export async function fillOrderFromGmailPdfAction(importId: string, input: ReviewedOrderPdf) {
  const { user } = await requireAuth();
  const id = z.string().uuid().parse(importId);
  const review = reviewedOrderPdfSchema.safeParse(input);
  if (!review.success) return { ok: false as const, error: "Check the selected rows, whole quantities, unit prices, PO date and INR currency, then confirm your review." };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const order = await prisma.$transaction(tx => applyGmailPdfOrderDraft(tx, user.id, id, review.data), { timeout: 20_000 });
      return { ok: true as const, ...order };
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2002" && attempt < 2) continue;
      return { ok: false as const, error: "The order draft could not be filled. Reload the inbox and try again; existing order items have been preserved." };
    }
  }
  return { ok: false as const, error: "The order draft could not be filled. Please try again." };
}
