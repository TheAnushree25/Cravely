"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { send } from "@/components/console/api";
import { Field, Input, Problem } from "@/components/console/kit";
import { primary } from "@/components/diner/table/TableFrame";

export default function ShareForm({ orderId }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(""); setSaid("");
    try {
      const post = await send("/api/social-posts", { body: { url, orderId } });
      setSaid(post.repeat ? "You have already sent this one. It is in the list below." : "Sent. The café looks at it and then gives you the points.");
      setUrl("");
      router.refresh();
    } catch (problem) { setError(problem.message); }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="table-flow mt-7 space-y-4">
      <Field label="Link to your post" hint="Open the post, choose Copy link and paste it here.">
        <Input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} required maxLength={500} placeholder="https://" autoComplete="off" />
      </Field>
      <Problem error={error} />
      {said && <p role="status" className="text-[15px] font-semibold">{said}</p>}
      <button className={primary} disabled={busy || !url.trim()}>{busy ? "Sending…" : "Send the link"}</button>
    </form>
  );
}
