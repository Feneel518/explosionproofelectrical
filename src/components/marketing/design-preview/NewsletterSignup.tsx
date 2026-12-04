"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { submitNewsletterLeadAction } from "@/lib/actions/frontend/contactActions";
import styles from "./chrome.module.css";

export function NewsletterSignup() {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email") ?? "");
    startTransition(async () => {
      try { setResult(await submitNewsletterLeadAction({ email })); }
      catch { setResult({ ok: false, message: "Could not save your subscription. Try again shortly." }); }
    });
  }

  return <section id="newsletter" aria-labelledby={`${id}-title`} className={styles.newsletter}>
    <div>
      <h2 id={`${id}-title`}>Product updates by email</h2>
      <p>Subscribe to ExEC product news and announcements. You can unsubscribe at any time.</p>
    </div>
    {result?.ok ? <p role="status">{result.message}</p> : <form onSubmit={subscribe}>
      <label className="sr-only" htmlFor={`${id}-email`}>Email address</label>
      <input id={`${id}-email`} name="email" type="email" autoComplete="email" maxLength={254} placeholder="Email address" required />
      <button type="submit" disabled={pending}>{pending ? "Subscribing…" : "Subscribe"}</button>
      {result && <p role="alert">{result.message}</p>}
    </form>}
  </section>;
}
