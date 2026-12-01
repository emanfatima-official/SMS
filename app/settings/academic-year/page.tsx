"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Calendar, Lock, Plus, Trash2, CheckCircle2 } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full bg-transparent text-xs outline-none placeholder:text-slate-400";
const card = "rounded-xl bg-white p-4 shadow-sm";

interface Year {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
}

function fmt(d: string | null) {
  if (!d) return "-";
  const dt = new Date(d + "T12:00:00");
  return isNaN(dt.getTime()) ? "-" : dt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export default function AcademicYear() {
  const { isAdmin } = useProfile();

  const [years, setYears] = useState<Year[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", start_date: "", end_date: "" });
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("academic_years")
      .select("id,name,start_date,end_date,is_current")
      .order("name", { ascending: false });
    if (error) setError("Could not load the academic years: " + error.message);
    else setYears((data || []) as Year[]);
    setLoading(false);
  }

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  // only the owner can open this page
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can open Academic Year.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  async function addYear() {
    setError("");
    const name = form.name.trim();
    if (!name) return setError("Please write the session, for example 2026-2027.");
    if (form.start_date && form.end_date && form.end_date <= form.start_date) return setError("The end date must be after the start date.");

    setBusy(true);
    const { error } = await supabase.from("academic_years").insert({
      name,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      // the very first year becomes the current one automatically
      is_current: years.length === 0,
    });
    setBusy(false);
    if (error) {
      return setError(error.code === "23505" ? `The session ${name} already exists.` : "Could not add the year: " + error.message);
    }
    setForm({ name: "", start_date: "", end_date: "" });
    load();
  }

  async function makeCurrent(y: Year) {
    setError("");
    if (!confirm(`Make ${y.name} the current academic year?`)) return;
    // first remove the old current year, then set the new one
    const off = await supabase.from("academic_years").update({ is_current: false }).eq("is_current", true);
    if (off.error) return setError("Could not change the current year: " + off.error.message);
    const on = await supabase.from("academic_years").update({ is_current: true }).eq("id", y.id).select("id");
    if (on.error || !on.data || on.data.length === 0) return setError("Could not change the current year: " + (on.error?.message || "nothing was saved"));
    load();
  }

  async function remove(y: Year) {
    setError("");
    if (y.is_current) return;
    if (!confirm(`Delete ${y.name}? This cannot be undone.`)) return;
    const { data, error } = await supabase.from("academic_years").delete().eq("id", y.id).select("id");
    if (error) return setError("Could not delete: " + error.message);
    if (!data || data.length === 0) return setError("Nothing was deleted. Please check the access rules in Supabase.");
    load();
  }

  const current = years.find((y) => y.is_current);

  return (
    <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Settings
      </Link>

      <section className="flex items-center gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy text-white"><Calendar className="size-6" /></div>
        <div>
          <h1 className="text-2xl font-bold text-navy">Academic Year</h1>
          <p className="text-xs text-slate-700">Add the school sessions and choose the current one. Only the owner can change them.</p>
        </div>
      </section>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      <section className="grid grid-cols-[1fr_1.4fr] gap-3">
        <div className={card}>
          <h3 className="mb-3 text-base font-semibold text-navy">Add Academic Year</h3>
          <div className="flex flex-col gap-3">
            <div>
              <label className={label}>Session *</label>
              <div className={field}><input className={input} placeholder="e.g. 2026-2027" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            </div>
            <div>
              <label className={label}>Start Date</label>
              <div className={field}><input className={input} type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
            </div>
            <div>
              <label className={label}>End Date</label>
              <div className={field}><input className={input} type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></div>
            </div>
            <button type="button" onClick={addYear} disabled={busy} className="flex items-center justify-center gap-2 rounded-lg bg-brand py-2 text-xs text-white disabled:opacity-60">
              <Plus className="size-4" /> {busy ? "Adding..." : "Add Year"}
            </button>
          </div>
        </div>

        <div className={card}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold text-navy">All Academic Years</h3>
            {current && <span className="rounded-full bg-emerald-100 px-3 py-1 text-[0.7rem] font-semibold text-emerald-700">Current: {current.name}</span>}
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-blue-50">
              <tr>{["Session", "Start", "End", "Status", "Actions"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}</tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="p-4 text-center text-slate-700">Loading...</td></tr>}
              {!loading && years.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-slate-700">No academic year added yet.</td></tr>}
              {years.map((y) => (
                <tr key={y.id} className="border-b border-slate-100">
                  <td className="p-2 font-semibold text-navy">{y.name}</td>
                  <td className="p-2 text-slate-700">{fmt(y.start_date)}</td>
                  <td className="p-2 text-slate-700">{fmt(y.end_date)}</td>
                  <td className="p-2">
                    {y.is_current ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-700"><CheckCircle2 className="size-3" /> Current</span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">Past / Upcoming</span>
                    )}
                  </td>
                  <td className="p-2">
                    <div className="flex items-center gap-2">
                      {!y.is_current && (
                        <button type="button" onClick={() => makeCurrent(y)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[0.7rem] text-brand">
                          Set as Current
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={y.is_current}
                        onClick={() => remove(y)}
                        className="flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[0.7rem] text-red-600 disabled:opacity-40"
                      >
                        <Trash2 className="size-3" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
