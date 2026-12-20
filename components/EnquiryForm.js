"use client";

import { useState } from "react";
import { send, useAction } from "@/components/console/api";
import { CONSENT } from "@/modules/platform/leadRules";

const Tick = () => (
  <svg aria-hidden viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

// Live demo & sales enquiry form. It brings its own styling so it sits equally well on the
// cream landing page and inside dark bands.
export default function EnquiryForm() {
  const [form, setForm] = useState({ name: "", email: "", phone: "", cafe: "", message: "", website: "" });
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  const set = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const submit = (e) => { e.preventDefault(); run(async () => { await send("/api/enquiry", { body: form }); setDone(true); }); };

  return (
    <div className="eq">
      {done ? (
        <div className="eq-done" tabIndex={-1} ref={(box) => box?.focus()}>
          <span className="eq-tick"><Tick /></span>
          <h3>Thank you, {form.name.trim().split(/\s+/)[0]}.</h3>
          <p>Your enquiry is with us. We&apos;ll get back to you within 24 hours to set up your demo.</p>
        </div>
      ) : (
        <form onSubmit={submit}>
          <div className="eq-head">
            <h3>Get a live demo</h3>
            <p>Tell us about your café. We&apos;ll set up a preview in your colours and walk you through it in 20 minutes.</p>
          </div>
          <div className="eq-grid">
            <label>Your name *<input required {...set("name")} maxLength={80} autoComplete="name" placeholder="Priya Nair" /></label>
            <label>Email *<input required type="email" {...set("email")} maxLength={190} autoComplete="email" placeholder="priya@brewandbloom.in" /></label>
            <label>Phone<input type="tel" {...set("phone")} maxLength={24} autoComplete="tel" placeholder="+91" /></label>
            <label>Café<input {...set("cafe")} maxLength={120} autoComplete="organization" placeholder="Brew & Bloom, Bengaluru" /></label>
          </div>
          <label className="eq-full">Anything we should know?
            <textarea rows={3} {...set("message")} maxLength={1000} placeholder="We have two outlets and want guests to order at the table." />
          </label>
          {/* Nobody sees this field. Programs that fill in every form do, and that gives them away. */}
          <div className="eq-trap" aria-hidden="true">
            <label>Leave this empty<input {...set("website")} name="website" tabIndex={-1} autoComplete="off" /></label>
          </div>
          {error && <div className="eq-err" role="alert">{error}</div>}
          <button type="submit" disabled={busy}>{busy ? "Sending…" : "Request a live demo"}</button>
          <div className="eq-note">{CONSENT}</div>
        </form>
      )}

      <style jsx>{`
        .eq{ position:relative; background:#fefdf9; border:1px solid #e9e0d5; border-radius:26px; padding:34px 32px; text-align:left; color:#4a0e1f;
          box-shadow:0 30px 70px rgba(51,9,21,.22); }
        .eq-head h3, .eq-done h3{ font-family:var(--font-serif,Georgia,serif); font-size:26px; font-weight:500; letter-spacing:-.01em; margin:0 0 6px; }
        .eq-head p{ font-size:14px; color:#81575f; margin:0 0 22px; max-width:52ch; }
        .eq-grid{ display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        label{ display:flex; flex-direction:column; gap:6px; font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:#81575f; }
        .eq-full{ margin-top:14px; }
        .eq-trap{ position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
        input, textarea{ font:inherit; font-size:14.5px; font-weight:400; letter-spacing:0; text-transform:none; color:#4a0e1f;
          background:#fff; border:1px solid #e9e0d5; border-radius:13px; padding:12px 14px; outline:none; transition:border-color .2s, box-shadow .2s; }
        input:focus, textarea:focus{ border-color:#761631; box-shadow:0 0 0 3px rgba(118,22,49,.12); }
        textarea{ resize:vertical; }
        button{ margin-top:18px; width:100%; border:0; cursor:pointer; background:#761631; color:#fff; font-weight:700; font-size:15px;
          padding:15px 24px; border-radius:999px; transition:background .2s, transform .15s; box-shadow:0 12px 28px rgba(74,14,31,.28); }
        button:hover{ background:#4a0e1f; transform:translateY(-1px); }
        button:disabled{ opacity:.6; cursor:default; transform:none; }
        .eq-err{ margin-top:14px; background:#f6e7d9; color:#b42318; border-radius:12px; padding:10px 14px; font-size:13.5px; }
        .eq-note{ margin-top:12px; text-align:center; font-size:12px; color:#81575f; }
        .eq-done{ text-align:center; padding:26px 10px; outline:none; }
        .eq-tick{ display:grid; place-items:center; width:58px; height:58px; margin:0 auto 16px; border-radius:50%; background:#fbf5d8; color:#4a0e1f; }
        .eq-done p{ font-size:14.5px; color:#81575f; max-width:46ch; margin:0 auto; }
        @media(max-width:640px){ .eq{ padding:26px 20px; } .eq-grid{ grid-template-columns:1fr; } }
      `}</style>
    </div>
  );
}
