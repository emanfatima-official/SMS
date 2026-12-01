"use client";

import { useState, useEffect } from "react";
import { useSchool } from "@/components/schoolContext";
import Link from "next/link";
import { ArrowLeft, School, Lock, Save } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full bg-transparent text-xs outline-none placeholder:text-slate-400";
const card = "rounded-xl bg-white p-4 shadow-sm";

const empty = { school_name: "", tagline: "", address: "", phone: "", email: "" };

export default function SchoolInformation() {
  const { isAdmin } = useProfile();
  const { setSchool } = useSchool(); // save ke baad sab jagah naam badalne ke liye

  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from("school_settings")
      .select("school_name,tagline,address,phone,email")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setError("Could not load the school information: " + error.message);
        else if (data) {
          setForm({
            school_name: data.school_name || "",
            tagline: data.tagline || "",
            address: data.address || "",
            phone: data.phone || "",
            email: data.email || "",
          });
        }
        setLoading(false);
      });
  }, [isAdmin]);

  // only the owner can open this page
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can open School Information.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  function set(key: keyof typeof empty, value: string) {
    setSaved(false);
    setForm({ ...form, [key]: value });
  }

  async function save() {
    setError("");
    setSaved(false);
    if (!form.school_name.trim()) return setError("School name is required.");
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError("Please enter a valid email.");

    setBusy(true);
    const { data, error } = await supabase
      .from("school_settings")
      .update({
        school_name: form.school_name.trim(),
        tagline: form.tagline.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("id");
    setBusy(false);
    if (error) return setError("Could not save: " + error.message);
    if (!data || data.length === 0) return setError("Nothing was saved. Please check the access rules in Supabase.");
    setSaved(true);
    // naya naam foran sidebar aur baqi pages mein
    setSchool({
      school_name: form.school_name.trim(),
      tagline: form.tagline.trim(),
      address: form.address.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
    });
  }

  return (
    <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Settings
      </Link>

      <section className="flex items-center gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy text-white"><School className="size-6" /></div>
        <div>
          <h1 className="text-2xl font-bold text-navy">School Information</h1>
          <p className="text-xs text-slate-700">The name and contact details of the school. Only the owner can change them.</p>
        </div>
      </section>

      <section className={card + " w-full max-w-xl"}>
        {loading ? (
          <p className="py-6 text-center text-xs text-slate-700">Loading...</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className={label}>School Name *</label>
              <div className={field}><input className={input} value={form.school_name} onChange={(e) => set("school_name", e.target.value)} /></div>
            </div>
            <div className="col-span-2">
              <label className={label}>Tagline</label>
              <div className={field}><input className={input} placeholder="e.g. Knowledge | Discipline | Success" value={form.tagline} onChange={(e) => set("tagline", e.target.value)} /></div>
            </div>
            <div className="col-span-2">
              <label className={label}>Address</label>
              <div className={field}><input className={input} placeholder="School address" value={form.address} onChange={(e) => set("address", e.target.value)} /></div>
            </div>
            <div>
              <label className={label}>Phone</label>
              <div className={field}><input className={input} placeholder="e.g. 0300 1234567" value={form.phone} onChange={(e) => set("phone", e.target.value)} /></div>
            </div>
            <div>
              <label className={label}>Email</label>
              <div className={field}><input className={input} type="email" placeholder="school@example.com" value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
            </div>
          </div>
        )}

        {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        {saved && <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">School information saved.</p>}

        <div className="mt-4 flex justify-end">
          <button type="button" onClick={save} disabled={busy || loading} className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-xs text-white disabled:opacity-60">
            <Save className="size-4" /> {busy ? "Saving..." : "Save"}
          </button>
        </div>
      </section>
    </main>
  );
}