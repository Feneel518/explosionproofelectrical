import type { GetQuotationByIdData } from "@/lib/types/QuotationTypes";
import { formatFinancialDocumentNumber } from "@/lib/helpers/globalHelpers/financialYear";
import SendQuotationEmailDialog from "./SendQuotationEmailDialog";

/** Offers sending wherever a finalized quotation is shown. Requires GmailNotificationsProvider. */
export default function SendQuotationButton({ quotation }: { quotation: GetQuotationByIdData }) {
  if (quotation.deletedAt || quotation.status === "DRAFT" || quotation.status === "CANCELLED") return null;

  return (
    <SendQuotationEmailDialog
      quotationId={quotation.id}
      quotationNumber={formatFinancialDocumentNumber(quotation.quoteFy, quotation.quoteNo)}
      updatedAt={new Date(quotation.updatedAt).toISOString()}
      defaultEmail={quotation.receivedFromEmail || quotation.customer?.companyEmail || ""}
      customerName={quotation.receivedFromName || quotation.clientName || quotation.customer?.companyName || "Unnamed Client"}
      canScheduleFollowup={["READY", "SENT", "FOLLOWUP"].includes(quotation.status)}
    />
  );
}
