/** What an email is about. Decided from its own words on our server; nothing is sent anywhere. */
export const mailCategories = ["ENQUIRY", "PURCHASE_ORDER", "QUOTATION_REPLY", "ORDER_UPDATE", "SUPPLIER", "OTHER"] as const;
export type MailCategory = (typeof mailCategories)[number];

export const mailCategoryLabels: Record<MailCategory, string> = {
  ENQUIRY: "Enquiry", PURCHASE_ORDER: "Purchase order", QUOTATION_REPLY: "Quotation reply", ORDER_UPDATE: "Order update", SUPPLIER: "Supplier", OTHER: "Other",
};
/** The sales record an email usually leads to. */
export const draftKindFor = (category: string | null) => category === "ENQUIRY" ? "QUOTATION" as const : category === "PURCHASE_ORDER" ? "ORDER" as const : null;

const quoteStart = /^\s*(?:On .{1,300} wrote:|[- ]*Original Message[- ]*|[- ]*Forwarded message[- ]*|From:\s+[^\n]+\n\s*(?:Sent|Date):|>)/im;
/** The new words of a reply, without the history below it. */
export const newestText = (body: string) => body.split(quoteStart, 1)[0].trim();

const isReply = (subject: string) => /^\s*(?:re|aw)\s*:/i.test(subject);
const bareSubject = (subject: string) => subject.replace(/^(?:\s*(?:re|fwd?|fw|aw|recall)\s*:)+/i, "").trim();

const orderUpdate = /\b(?:penalty|delivery delay|delayed delivery|(?:pending|overdue|open)\s+(?:order|po|material|delivery)|remind(?:er|ing)?\b.{0,30}\border|status of (?:the |our |your )?(?:order|po|material)|(?:order|dispatch|delivery|material) status|expedite|dispatch (?:details|schedule|date)|delivery (?:schedule|date|status)|when (?:will|can) .{0,40}(?:dispatch|deliver)|lr copy|tracking (?:no|number|details))/i;
const purchaseOrder = /\b(?:purchase\s*(?:order|doc(?:ument)?)|work order|p\.?\s?o\.?\s*(?:copy|no\b|number|#|:|-|f?\d)|vpo\b|order confirm\w*|letter of intent|loi\b|sales order)|^order\s*[:#]/i;
const enquiry = /\b(?:rfq|rfp|enquir\w*|inquir\w*|quotation|quote|techno-?commercial|(?:best|your|need|unit) (?:price|rate|offer)|price list|requirements?|required|req\b|estimate|tender|budgetary)/i;
const placesOrder = /\b(?:(?:attached|herewith|find|enclosed|sending|share[ds]?|released?|issued?).{0,60}(?:purchase order|\bpo\b|p\.o\.)|(?:pleased|glad|like) to (?:place|confirm).{0,30}order|(?:please|kindly) (?:process|acknowledge|accept|execute) (?:the |our |this )?(?:attached )?(?:order|po\b|purchase order)|order confirmed|we (?:are placing|place|confirm) (?:the |an |our )?order)/i;
// "Give a discount so we can release the PO" is still about the quotation.
const orderLater = /\b(?:so (?:that )?(?:we|i) (?:can|may|could)|to enable us to|enabling us to|in order to|(?:we|i) (?:will|shall|may|can|would)|before (?:we )?|once .{0,40}?we )\s*(?:then )?(?:be able to )?(?:releas|issu|plac|shar|send|confirm|proceed)\w*[^.\n]{0,60}/gi;
const asksPrice = /\b(?:(?:please|kindly|pls|request(?:ed)?|need|require|send|share|provide|submit|give|arrange)[^]{0,80}(?:quot(?:e|ation)|best (?:price|rate|offer)|price|rates?\b|offer)|(?:quote|rate) for|looking for|interested in|we (?:need|require)|our (?:requirement|enquiry|inquiry))/i;
const product = /\b(?:flp|flame\s?proof|explosion[- ]proof|ex[- ]?(?:d|e|proof)\b|weather\s?proof|atex|junction box|gland|light(?:s|ing| fitting| fixture)?|switch|isolator|push button|enclosure|panel|plug|socket|hooter|fan|blower|lamp)\b/i;
const supplierSubject = /^(?:quotation|quote|offer|price list|proforma(?: invoice)?|invoice|tax invoice)\s+(?:from|by|-\s*[a-z ]+-\s*\d)|\border\b.{0,40}\bhas been (?:dispatched|shipped|delivered|placed)|\bour (?:quotation|price list|catalogu?e|products)\b/i;
const supplierBody = /\b(?:our (?:best )?(?:quotation|offer|price list|catalogu?e|company profile) (?:is |as |for your )?(?:attached|enclosed|reference|below)|please find (?:attached |enclosed |herewith )*(?:our |the )(?:quotation|offer|price list|proforma|invoice)|we (?:are|r) (?:a |one of the )?(?:leading |well[- ]known )?(?:manufacturer|supplier|exporter|trader|stockist)s?)/i;
const asksPayment = /\b(?:release|clear|outstanding|overdue|pending)\b.{0,60}\bpayments?\b.{0,60}\bour (?:invoices?|bills?)\b/i;
const bulkMail = /\bunsubscribe\b|view (?:this email )?in (?:your )?browser|manage (?:your )?preferences|no longer wish to receive/i;
const automatic = /^\s*(?:automatic reply|auto[- ]?reply|out of office|recall:|undeliverable|delivery status notification)/i;
const ourQuotation = /quotation\s+(?:fy)?\s*(?:20)?\d{2}\s*-\s*\d{2}\s*[-/]\s*\d+/i;
const asksInvoice = /\b(?:send|share|provide|need)\b.{0,40}\binvoice\b/i;
const paidOrDispatch = /\bpayment\b.{0,60}\b(?:released|done|made|transferred|paid|credited)\b|\barrange (?:to |the |for )?dispatch\b/i;
const discussesQuote = /\bno regret\b|\bconsider less\b|\b(?:revise|reduce|negotiate|discount|final|best and final)\b.{0,60}\b(?:price|rate|offer|quot(?:e|ation))\b|\b(?:thank you|thanks|appreciate|refer|received|reviewed|reviewing).{0,60}\b(?:your|the) (?:\w+ ){0,2}(?:quotation|quote|offer)\b/i;
const quoteFollowUp = /\bfollow(?:ing)?[- ]?up\b.{0,60}\bquotation (?:shared|sent|submitted)\b|^quotation submitted\b/i;
const tenderClosed = /\bno longer accepting responses\b/i;

export type MailText = { subject: string; sender: string; body: string; mailbox?: string; quoted?: boolean };

export function classifyMail({ subject, sender, body, mailbox, quoted }: MailText): MailCategory {
  const address = (sender.match(/<([^>]+)>/)?.[1] || sender).trim().toLowerCase();
  if (mailbox && address === mailbox.trim().toLowerCase()) return "OTHER";
  const title = bareSubject(subject);
  const reply = isReply(subject);
  const text = newestText(body).slice(0, 4000);
  const orderPlaced = placesOrder.test(text.replace(orderLater, " "));
  if (automatic.test(subject) || tenderClosed.test(subject)) return "OTHER";
  // Our own quotation subjects carry the quotation number, so a reply to one is recognised exactly.
  if (ourQuotation.test(title)) return orderPlaced ? "PURCHASE_ORDER" : "QUOTATION_REPLY";
  if (orderUpdate.test(title)) return "ORDER_UPDATE";
  if (supplierSubject.test(title)) return "SUPPLIER";
  if (purchaseOrder.test(title)) {
    if (asksInvoice.test(text)) return "ORDER_UPDATE";
    if (!reply) return "PURCHASE_ORDER";
    // Replies on an order thread are about the order; only a newly sent order asks for a new record.
    return orderPlaced ? "PURCHASE_ORDER" : "ORDER_UPDATE";
  }
  if (bulkMail.test(body) && !(enquiry.test(title) && product.test(`${title}\n${text}`))) return "OTHER";
  if (asksPayment.test(text) || (supplierBody.test(text) && !asksPrice.test(text))) return "SUPPLIER";
  if (quoteFollowUp.test(title) || quoteFollowUp.test(text)) return "SUPPLIER";
  if (orderPlaced) return "PURCHASE_ORDER";
  if (paidOrDispatch.test(text)) return "ORDER_UPDATE";
  // An answer to a price we already gave is a conversation about that quotation, not a new enquiry.
  if ((reply || /^\s*fwd?\s*:/i.test(subject)) && (quoted || discussesQuote.test(text))) return "QUOTATION_REPLY";
  if (enquiry.test(title) || product.test(title)) return "ENQUIRY";
  if (orderUpdate.test(text)) return "ORDER_UPDATE";
  if (asksPrice.test(text) && product.test(text)) return "ENQUIRY";
  return "OTHER";
}
