import assert from "node:assert/strict";
import { test } from "node:test";
import { buildComposeMime, composeBodies, composeSchema, headerAddresses, replyDefaults, type ThreadHeaders } from "../src/lib/gmail/compose";

const mailbox = "sales@example.com";
const original: ThreadHeaders = {
  threadId: "t1", messageId: "<abc@mail.example.com>", references: ["<root@mail.example.com>", "<abc@mail.example.com>"],
  subject: "RFQ for junction boxes", from: '"Rahul Mehta" <Rahul@Buyer.in>', replyTo: "",
  to: "Sales <sales@example.com>, store@buyer.in", cc: "accounts@buyer.in, Sales@Example.com",
};

test("reply goes to the sender with a Re: subject", () => {
  assert.deepEqual(replyDefaults(original, "REPLY", mailbox), { to: ["rahul@buyer.in"], cc: [], subject: "Re: RFQ for junction boxes" });
});

test("reply all keeps other recipients and drops the mailbox", () => {
  assert.deepEqual(replyDefaults(original, "REPLY_ALL", mailbox), { to: ["rahul@buyer.in", "store@buyer.in"], cc: ["accounts@buyer.in"], subject: "Re: RFQ for junction boxes" });
});

test("Reply-To wins, existing prefixes are not repeated and forwards start empty", () => {
  const headers = { ...original, replyTo: "purchase@buyer.in", subject: "RE: Offer" };
  assert.deepEqual(replyDefaults(headers, "REPLY", mailbox).to, ["purchase@buyer.in"]);
  assert.equal(replyDefaults(headers, "REPLY", mailbox).subject, "RE: Offer");
  assert.deepEqual(replyDefaults({ ...original, subject: "Fwd: Drawing" }, "FORWARD", mailbox), { to: [], cc: [], subject: "Fwd: Drawing" });
});

test("replying to your own message goes to its original recipients", () => {
  const own = { ...original, from: "Sales <sales@example.com>", to: "rahul@buyer.in" };
  assert.deepEqual(replyDefaults(own, "REPLY", mailbox).to, ["rahul@buyer.in"]);
});

test("header addresses are normalised and de-duplicated", () => {
  assert.deepEqual(headerAddresses('"A, B" <A@x.com>, a@x.com, c@y.co.in'), ["a@x.com", "c@y.co.in"]);
});

test("reply bodies quote the original in text and escaped HTML", () => {
  const { text, html } = composeBodies({ mode: "REPLY", body: "Offer attached.", quote: { attribution: "On Monday, Rahul <r@b.in> wrote:", text: "Need 120 <JB>\nThanks" } });
  assert.match(text, /^Offer attached\.\n\nOn Monday, Rahul <r@b\.in> wrote:\n> Need 120 <JB>\n> Thanks$/);
  assert.match(html, /blockquote class="gmail_quote"/);
  assert.ok(html.includes("Need 120 &lt;JB&gt;<br>Thanks"));
  assert.ok(!html.includes("<JB>"));
});

test("schema requires recipients and the original message for replies", () => {
  const base = { mode: "NEW", to: ["a@b.com"], subject: "Hi", body: "x" };
  assert.ok(composeSchema.safeParse(base).success);
  assert.ok(!composeSchema.safeParse({ ...base, to: [] }).success);
  assert.ok(!composeSchema.safeParse({ ...base, mode: "REPLY" }).success);
  assert.ok(!composeSchema.safeParse({ ...base, subject: "a\r\nBcc: x@y.com" }).success);
  assert.ok(!composeSchema.safeParse({ ...base, to: ["not-an-email"] }).success);
});

test("MIME keeps threading headers, Bcc and attachments", async () => {
  const raw = await buildComposeMime({ sender: mailbox, to: ["rahul@buyer.in"], cc: ["store@buyer.in"], bcc: ["boss@example.com"], subject: "Re: RFQ for junction boxes",
    text: "Offer", html: "<p>Offer</p>", reply: original, files: [{ filename: "offer.txt", content: Buffer.from("hello"), contentType: "text/plain" }] });
  const message = Buffer.from(raw, "base64url").toString("utf8");
  assert.match(message, /^In-Reply-To: <abc@mail\.example\.com>/m);
  assert.match(message, /^References: <root@mail\.example\.com> <abc@mail\.example\.com>/m);
  assert.match(message, /^Bcc: boss@example\.com/m);
  assert.match(message, /filename=offer\.txt/);
});
