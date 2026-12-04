import { z } from "zod";
import { gstinRegex, phoneRegex, pincodeRegex } from "@/lib/helpers/regexHelpers/regexHelpers";
import type { CustomerSchemaRequest } from "@/lib/validators/dashboard/customers/CustomerValidator";
import { senderIdentity } from "./mime";

const emailSchema = z.email();
const single = (values: string[]) => {
  const unique = [...new Map(values.filter(Boolean).map(value => [value.toLowerCase(), value])).values()];
  return unique.length === 1 ? unique[0] : undefined;
};

export function gmailCustomerDetails(senderHeader: string, body: string) {
  const sender = senderIdentity(senderHeader);
  const senderEmail = emailSchema.safeParse(sender.email).data;
  const currentMessage = body.split(/^\s*(?:On .{1,300} wrote:|[- ]*Original Message[- ]*|[- ]*Forwarded message[- ]*|From:\s+[^\n]+\n(?:Sent|Date):)/im, 1)[0];
  const lines = currentMessage.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith(">"));
  const fieldValues = (label: string) => lines.flatMap(line => {
    const value = line.match(new RegExp(`^(?:${label})\\s*[:–-]\\s*(.+)$`, "i"))?.[1];
    return value ? [value.trim().slice(0, 200)] : [];
  });
  const field = (label: string) => single(fieldValues(label));

  const companySuffix = /\b(?:pvt\.?\s*ltd\.?|private limited|limited|ltd\.?|llp|inc\.?|corporation|industries|enterprises)\s*$/i;
  const signatureIndex = lines.findLastIndex(line => /^(?:thanks(?: and regards)?|regards|kind regards|best regards|sincerely)[,.!\s]*$/i.test(line));
  const companyName = field("(?:company|customer|client|buyer|organisation|organization)(?:\\s+name)?|legal name|firm") ??
    (signatureIndex >= 0 ? single(lines.slice(signatureIndex + 1).filter(line => line.length <= 160 && companySuffix.test(line))) : undefined);
  const companyEmail = single(fieldValues("(?:company |billing |contact )?e-?mail(?: address)?")
    .map(value => senderIdentity(value).email).filter(value => emailSchema.safeParse(value).success));
  const phone = single(fieldValues("(?:(?:company |contact )?(?:phone|ph\\.?|mob(?:ile)?\\.?|tel(?:ephone)?\\.?|cell)|contact|m)(?:\\s+(?:no\\.?|number))?")
    .map(value => value.match(/^\+?[\d(][\d() .-]{5,25}\d/)?.[0].replaceAll(".", " ") ?? "")
    .filter(value => phoneRegex.test(value)));
  const gstin = single(fieldValues("GSTIN|GST(?:\\s*(?:no\\.?|number))?|tax registration number")
    .map(value => value.toUpperCase().match(/^\w{15}\b/)?.[0] ?? "").filter(value => gstinRegex.test(value)));

  const addressLabel = /^(?:(?:billing|registered|company)\s+)?address(?:\s+line\s*1)?\s*[:–-]\s*(.*)$/i;
  const addresses = lines.flatMap((line, index) => {
    const match = line.match(addressLabel);
    if (!match) return [];
    const following = lines.slice(index + 1, index + 5);
    const end = following.findIndex(next => /(?:\b[1-9]\d{5}\b(?:\s*,?\s*India)?|\bIndia)\s*$/i.test(next));
    const continuation = end >= 0 ? following.slice(0, end + 1) : [];
    const hasAddressBlock = !/\b(?:[1-9]\d{5}|India)\s*$/i.test(match[1]) && continuation.every(next => !/^[\p{L} .]+:/u.test(next));
    return [[match[1], ...(hasAddressBlock ? continuation : [])].filter(Boolean).join(", ").slice(0, 200)];
  });
  const address = single(addresses);
  const addressParts = address?.split(",").map(part => part.trim()).filter(Boolean) ?? [];
  const endsInIndia = /^India$/i.test(addressParts.at(-1) ?? "");
  if (endsInIndia) addressParts.pop();
  const lastPart = addressParts.at(-1) ?? "";
  const trailingPin = lastPart.match(/(?:^|[ -])([1-9]\d{5})$/);
  if (trailingPin) {
    const remainder = lastPart.slice(0, trailingPin.index).trim().replace(/-$/, "").trim();
    addressParts.pop();
    if (remainder) addressParts.push(remainder);
  }
  const hasLocality = (trailingPin || endsInIndia) && addressParts.length >= 3;
  const state = field("state|province|region") ?? (hasLocality ? addressParts.at(-1) : undefined);
  const city = field("city|town") ?? (hasLocality ? addressParts.at(-2) : undefined);
  const explicitPin = field("pin(?:\\s*code)?|post(?:al)?\\s*code|zip(?:\\s*code)?");
  const pincode = explicitPin && pincodeRegex.test(explicitPin) ? explicitPin : trailingPin?.[1];

  const details: Partial<CustomerSchemaRequest> = {
    companyName: (companyName ?? (sender.name !== sender.email ? sender.name : "")).slice(0, 200),
    companyEmail: companyEmail ?? senderEmail,
    companyPhone: phone,
    gstin,
    addressLine1: hasLocality ? addressParts.slice(0, -2).join(", ") : address,
    addressLine2: field("(?:address )?line\\s*2"),
    city: city?.slice(0, 80),
    state: state?.slice(0, 80),
    country: field("country")?.slice(0, 80) ?? (endsInIndia || gstin || phone?.startsWith("+91") ? "India" : undefined),
    pincode,
  };
  return { details, senderEmail, companyName };
}
