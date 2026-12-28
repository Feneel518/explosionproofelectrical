// Kept free of server imports: the composer uses this in the browser to open instantly.
export type ReplyHeaders = { subject: string; from: string; replyTo: string; to: string; cc: string };

const emailPattern = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Addresses from a To/Cc/From header, lower-cased and de-duplicated in order. */
export function headerAddresses(value: string) {
  return [...new Set((value.match(emailPattern) || []).map(address => address.toLowerCase()))];
}

const prefixed = (subject: string, prefix: "Re" | "Fwd") => {
  const pattern = prefix === "Re" ? /^re:/i : /^(fwd?|fw):/i;
  const clean = subject.trim() || "(No subject)";
  return pattern.test(clean) ? clean : `${prefix}: ${clean}`;
};

/** Recipients and subject Gmail would prefill for a reply, reply-all or forward. */
export function replyDefaults(headers: ReplyHeaders, mode: "REPLY" | "REPLY_ALL" | "FORWARD", mailbox: string) {
  const self = mailbox.toLowerCase();
  if (mode === "FORWARD") return { to: [] as string[], cc: [] as string[], subject: prefixed(headers.subject, "Fwd") };
  const sender = headerAddresses(headers.replyTo || headers.from);
  const fromSelf = headerAddresses(headers.from).includes(self);
  // Replying to your own message goes back to its original recipients, as Gmail does.
  const primary = fromSelf ? headerAddresses(headers.to) : sender;
  const to = mode === "REPLY_ALL" ? [...new Set([...primary, ...headerAddresses(headers.to)])] : primary;
  const cc = mode === "REPLY_ALL" ? headerAddresses(headers.cc) : [];
  const toList = to.filter(address => address !== self);
  return {
    to: toList.length ? toList : primary.slice(0, 1),
    cc: cc.filter(address => address !== self && !toList.includes(address)),
    subject: prefixed(headers.subject, "Re"),
  };
}
