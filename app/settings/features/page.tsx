"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, ToggleLeft, Lock, Save, Percent } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { SPECIAL_CATEGORIES } from "@/components/feeRules";
import { useProfile } from "@/components/profileContext";
import { DEFAULT_FEATURES, Features } from "@/components/useFeatures";

const card = "rounded-xl bg-white p-4 shadow-sm";
const select = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none";

export default function FeatureSettings() {
  const { isAdmin } = useProfile();

  const [form, setForm] = useState<Features>(DEFAULT_FEATURES);
  // the discount percent of every special category, as text so the box can be typed in
  const [percents, setPercents] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    async function load() {
      const [f, d] = await Promise.all([
        supabase
          .from("feature_settings")
          .select("fee_change_approval,special_discount,challan_copies,staff_view_other_campuses")
          .eq("id", 1)
          .maybeSingle(),
        supabase.from("special_category_discounts").select("category,percent"),
      ]);
      if (f.error) setError("Could not load the settings: " + f.error.message);
      else if (f.data) {
        setForm({
          fee_change_approval: f.data.fee_change_approval !== false,
          special_discount: f.data.special_discount !== false,
          challan_copies: [1, 2, 3].includes(Number(f.data.challan_copies)) ? Number(f.data.challan_copies) : 3,
          staff_view_other_campuses: f.data.staff_view_other_campuses !== false,
        });
      }
      if (d.error) setError("Could not load the discount percents: " + d.error.message);
      const m: Record<string, string> = {};
      SPECIAL_CATEGORIES.forEach((c) => (m[c] = "0"));
      (d.data || []).forEach((r: any) => (m[r.category] = String(r.percent)));
      setPercents(m);
      setLoading(false);
    }
    load();
  }, [isAdmin]);

  // only the owner can open this page
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can open Feature Settings.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  function change<K extends keyof Features>(key: K, value: Features[K]) {
    setSaved(false);
    setForm({ ...form, [key]: value });
  }

  async function save() {
    setError("");
    setSaved(false);
    for (const c of SPECIAL_CATEGORIES) {
      const n = Number(percents[c]);
      if (isNaN(n) || n < 0 || n > 100) return setError(`${c}: the percent must be between 0 and 100.`);
    }

    setBusy(true);
    const f = await supabase
      .from("feature_settings")
      .update({ ...form, updated_at: new Date().toISOString() })
      .eq("id", 1)
      .select("id");
    if (f.error) {
      setBusy(false);
      return setError("Could not save: " + f.error.message);
    }
    if (!f.data || f.data.length === 0) {
      setBusy(false);
      return setError("Nothing was saved. Please check the access rules in Supabase.");
    }

    const d = await supabase.from("special_category_discounts").upsert(
      SPECIAL_CATEGORIES.map((c) => ({ category: c, percent: Number(percents[c]) || 0, updated_at: new Date().toISOString() })),
      { onConflict: "category" }
    );
    setBusy(false);
    if (d.error) return setError("The switches were saved, but the discount percents were not: " + d.error.message);
    setSaved(true);
  }

  // one switch with its explanation
  const toggleRow = (key: "fee_change_approval" | "special_discount" | "staff_view_other_campuses", title: string, on: string, off: string) => {
    const value = form[key];
    return (
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-3">
        <div>
          <b className="block text-sm text-navy">{title}</b>
          <small className="block text-[0.7rem] text-slate-700">{value ? on : off}</small>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={"text-xs font-medium " + (value ? "text-emerald-700" : "text-slate-700")}>{value ? "On" : "Off"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={value}
            aria-label={title}
            onClick={() => change(key, !value)}
            className={"relative h-6 w-11 rounded-full transition " + (value ? "bg-emerald-500" : "bg-slate-300")}
          >
            <span className={"absolute top-0.5 size-5 rounded-full bg-white shadow transition-all " + (value ? "left-[1.375rem]" : "left-0.5")} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Settings
      </Link>

      <section className="flex items-center gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy text-white"><ToggleLeft className="size-6" /></div>
        <div>
          <h1 className="text-2xl font-bold text-navy">Feature Settings</h1>
          <p className="text-xs text-slate-700">Small switches that change how the system behaves. Only the owner can change them.</p>
        </div>
      </section>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      <section className={card + " w-full max-w-2xl"}>
        {loading ? (
          <p className="py-6 text-center text-xs text-slate-700">Loading...</p>
        ) : (
          <>
            {toggleRow(
              "fee_change_approval",
              "Owner approval when staff change a fee",
              "When a Campus Staff member changes the fees of a new admission, the owner must approve it first.",
              "A Campus Staff member's changed fees are saved directly, without asking the owner."
            )}
            {toggleRow(
              "special_discount",
              "Special category discount",
              "The discount of a special category is taken off the fee. Set the percent of each category below.",
              "No discount is given, even if a special category is chosen."
            )}

            {form.special_discount && (
              <div className="mb-1 rounded-lg bg-slate-50 p-3">
                <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold text-navy"><Percent className="size-3.5" /> Discount of every special category</h4>
                <div className="flex flex-col gap-2">
                  {SPECIAL_CATEGORIES.map((c) => (
                    <div key={c} className="flex items-center gap-3">
                      <span className="flex-1 text-xs text-navy">{c}</span>
                      <div className="flex w-28 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs">
                        <input
                          className="w-full bg-transparent outline-none"
                          inputMode="decimal"
                          value={percents[c] ?? ""}
                          onChange={(e) => {
                            setSaved(false);
                            setPercents({ ...percents, [c]: e.target.value.replace(/[^\d.]/g, "") });
                          }}
                        />
                        <span className="text-slate-700">%</span>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[0.65rem] text-slate-700">The percent is taken off the total fee of the new admission. A change affects only new applications.</p>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-3">
              <div>
                <b className="block text-sm text-navy">Challan copies</b>
                <small className="block text-[0.7rem] text-slate-700">How many copies a challan starts with. It can still be changed before printing.</small>
              </div>
              <select className={select} value={form.challan_copies} onChange={(e) => change("challan_copies", Number(e.target.value))}>
                <option value={1}>1 Copy</option>
                <option value={2}>2 Copies</option>
                <option value={3}>3 Copies</option>
              </select>
            </div>

            {toggleRow(
              "staff_view_other_campuses",
              "Staff can look at other campuses on the Dashboard",
              "A Campus Staff member can choose another campus on the Dashboard and look at its figures (view only).",
              "A Campus Staff member sees only their own campus on the Dashboard."
            )}

            {saved && <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">Feature settings saved.</p>}

            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-[0.65rem] text-slate-700">A change reaches a person the next time they open or refresh the page.</p>
              <button type="button" onClick={save} disabled={busy} className="flex shrink-0 items-center gap-2 rounded-lg bg-brand px-5 py-2 text-xs text-white disabled:opacity-60">
                <Save className="size-4" /> {busy ? "Saving..." : "Save"}
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
