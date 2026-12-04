import "server-only";

import { GST, PackingCharges, PaymentTerms, TransportationPayment, type Prisma } from "@prisma/client";
import type { CustomerSchemaRequest } from "@/lib/validators/dashboard/customers/CustomerValidator";

export function insertCustomer(db: Pick<Prisma.TransactionClient, "customer">, data: CustomerSchemaRequest, userId: string) {
  return db.customer.create({
    data: {
      companyName: data.companyName,
      companyEmail: data.companyEmail || null,
      companyPhone: data.companyPhone || null,
      addressLine1: data.addressLine1,
      addressLine2: data.addressLine2 || null,
      city: data.city,
      state: data.state,
      country: data.country,
      pincode: data.pincode,
      gstin: data.gstin || null,
      defaultQuotationGst: Object.values(GST).find(value => value === data.defaultQuotationGst) ?? "CGST_SGST_18",
      defaultQuotationPackingCharges: Object.values(PackingCharges).find(value => value === data.defaultQuotationPackingCharges) ?? "INCLUDED",
      defaultQuotationTransportationPayment: Object.values(TransportationPayment).find(value => value === data.defaultQuotationTransportationPayment) ?? "TO_PAY",
      defaultQuotationPaymentTerms: Object.values(PaymentTerms).find(value => value === data.defaultQuotationPaymentTerms) ?? "ADVANCE",
      defaultQuotationDeliveryDate: data.defaultQuotationDeliveryDate || null,
      status: data.status,
      createdById: userId,
      updatedById: userId,
    },
    select: {
      id: true,
      companyName: true,
      companyEmail: true,
      companyPhone: true,
      city: true,
      state: true,
      gstin: true,
      defaultQuotationGst: true,
      defaultQuotationPackingCharges: true,
      defaultQuotationTransportationPayment: true,
      defaultQuotationPaymentTerms: true,
      defaultQuotationDeliveryDate: true,
    },
  });
}
