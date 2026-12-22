"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Wallet,
  FileText,
  CreditCard,
  Calendar,
  Building2,
  Upload,
  User,
  RotateCcw,
  Save,
} from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { campuses } from "@/components/campusData";
import { useProfile } from "@/components/profileContext";

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full text-xs outline-none placeholder:text-slate-400 bg-transparent";
const card = "rounded-xl bg-white p-4 shadow-sm";

function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
function fmtDate(s: string) {
  return new Date(s + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

const emptyForm = () => ({
  category: "",
  amount: "",
  paid_to: "",
  payment_type: "",
  expense_date: toISO(new Date()),
  campus: "",
  description: "",
});

interface Entry {
  id: string;
  entry_date: string;
  campus: string | null;
  description: string;
  paid_to?: string | null;
  category: string | null;
  amount: number;
}

export default function AddExpense() {
  const router = useRouter();
  // who is logged in: the admin chooses a campus, a campus user is locked to their own campus
  const { profile, isAdmin, campus: myCampus } = useProfile();
  // a user of "All Campuses" (or the admin) works with every campus
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<{ id: string; name: string; status: string | null }[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);

  function update(key: keyof ReturnType<typeof emptyForm>, value: string) {
    setForm({ ...form, [key]: value });
  }

  useEffect(() => {
    // wait until we know who is logged in
    if (!profile) return;
    async function load() {
      let eq = supabase
        .from("ledger_entries")
        .select("*")
        .eq("type", "Expense")
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false });
      // a campus user only sees the expenses of their own campus
      if (!seeAll) eq = eq.ilike("campus", myCampus);
      const [c, e] = await Promise.all([
        supabase.from("ledger_categories").select("*").eq("type", "Expense").order("name", { ascending: true }),
        eq,
      ]);
      if (c.error) console.log(c.error);
      else setCategories((c.data || []) as any[]);
      if (e.error) console.log(e.error);
      else
        setEntries(
          ((e.data || []) as any[])
            .filter((r) => seeAll || String(r.campus ?? "").trim().toLowerCase() === myCampus.trim().toLowerCase())
            .map((r) => ({ ...r, amount: Number(r.amount) }))
        );
    }
    load();
  }, [profile?.id, seeAll, myCampus]);

  // ---------- Real numbers for the right side ----------
  const now = new Date();
  const thisMonth = toISO(now).slice(0, 7);
  const lastMonth = toISO(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
  const year = String(now.getFullYear());
  const sumOf = (prefix: string) => entries.filter((e) => e.entry_date.startsWith(prefix)).reduce((s, e) => s + e.amount, 0);

  const monthTotal = sumOf(thisMonth);
  const lastTotal = sumOf(lastMonth);
  const yearTotal = sumOf(year);
  const monthChange = lastTotal ? ((monthTotal - lastTotal) / lastTotal) * 100 : null;
  const averageMonthly = yearTotal / (now.getMonth() + 1);
  const recent = entries.slice(0, 5);
  const activeCategories = categories.filter((c) => c.status !== "Inactive");

  async function handleSave() {
    if (!form.category) return alert("Please select an Expense Category.");
    const amount = Number(form.amount);
    if (!amount || amount <= 0) return alert("Please enter an amount greater than 0.");
    if (!form.paid_to.trim()) return alert("Please write who the amount was paid to.");
    if (!form.payment_type) return alert("Please select a Payment Type.");
    if (!form.expense_date) return alert("Please select a Date.");
    const entryCampus = seeAll ? form.campus : myCampus;
    if (!entryCampus) return alert("Please select a Campus.");
    if (!form.description.trim()) return alert("Please write what the amount was paid for.");

    setSaving(true);
    const { error } = await supabase.from("ledger_entries").insert({
      entry_date: form.expense_date,
      campus: entryCampus,
      description: form.description.trim(),
      paid_to: form.paid_to.trim(),
      type: "Expense",
      category: form.category,
      amount,
      payment_type: form.payment_type,
      created_by: profile?.fullName || "Admin",
    });
    setSaving(false);
    if (error) {
      alert("Could not save: " + error.message);
      return;
    }
    router.push("/ledger");
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      {/* Title */}
      <section className="flex items-center gap-3">
        <Link href="/ledger" className="grid size-11 shrink-0 place-items-center rounded-xl bg-navy text-white">
          <ArrowLeft className="size-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-navy">Add Expense</h1>
          <p className="text-xs text-slate-700">Record a new expense entry for your school.</p>
        </div>
      </section>

      <section className="grid grid-cols-[1.6fr_1fr] gap-3">
        {/* Left column: form */}
        <div className={card}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Expense Category *</label>
              <div className={field}>
                <select className={input} value={form.category} onChange={(e) => update("category", e.target.value)}>
                  <option value="">Select category</option>
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Amount *</label>
              <div className={field}>
                <span className="text-slate-700">Rs.</span>
                <input type="number" min="0" className={input} placeholder="Enter amount" value={form.amount} onChange={(e) => update("amount", e.target.value)} />
              </div>
            </div>

            {/* to whom the amount was given */}
            <div className="col-span-2">
              <label className={label}>Paid To (who received the amount) *</label>
              <div className={field}>
                <User className="size-3.5 text-slate-700" />
                <input
                  type="text"
                  maxLength={120}
                  className={input}
                  placeholder="Name of the person or the shop / company"
                  value={form.paid_to}
                  onChange={(e) => update("paid_to", e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className={label}>Payment Type *</label>
              <div className={field}>
                <CreditCard className="size-3.5 text-slate-700" />
                <select className={input} value={form.payment_type} onChange={(e) => update("payment_type", e.target.value)}>
                  <option value="">Select payment type</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Card">Card</option>
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Date *</label>
              <div className={field}>
                <Calendar className="size-3.5 text-slate-700" />
                <input type="date" className={input} value={form.expense_date} onChange={(e) => update("expense_date", e.target.value)} />
              </div>
            </div>
            <div className="col-span-2">
              <label className={label}>Campus *</label>
              <div className={field + (seeAll ? "" : " bg-slate-50")}>
                <Building2 className="size-3.5 text-slate-700" />
                {seeAll ? (
                  <select className={input} value={form.campus} onChange={(e) => update("campus", e.target.value)}>
                    <option value="">Select campus</option>
                    {campuses.filter((c) => !/^\s*all\b/i.test(c.name)).map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                ) : (
                  <input className={input + " font-medium text-navy"} value={myCampus || "Loading..."} readOnly />
                )}
              </div>
            </div>

            {/* what the amount was paid for */}
            <div className="col-span-2">
              <label className={label}>Description (what was the amount paid for) *</label>
              <div className="relative">
                <textarea
                  className="h-24 w-full resize-none rounded-lg border border-slate-300 p-2 pr-12 text-xs outline-none"
                  placeholder="Write why the amount was given..."
                  maxLength={500}
                  value={form.description}
                  onChange={(e) => update("description", e.target.value)}
                />
                <span className="absolute bottom-2 right-2 text-[0.6rem] text-slate-700">{form.description.length}/500</span>
              </div>
            </div>
            <div>
              <label className={label}>Receipt / Attachment (Optional)</label>
              <div className="flex h-24 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-center">
                <Upload className="size-5 text-brand" />
                <span className="text-[0.65rem] text-brand">Click to upload <span className="text-slate-700">or drag and drop</span></span>
                <span className="text-[0.6rem] text-slate-700">PDF, JPG, PNG (Max 5MB)</span>
              </div>
            </div>
            <div>
              <label className={label}>Added By</label>
              <div className={field + " bg-slate-50"}>
                <User className="size-3.5 text-slate-700" />
                <span className="text-navy">{profile?.fullName || "Admin"}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setForm(emptyForm())} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              <RotateCcw className="size-4" /> Reset
            </button>
            <button type="button" onClick={handleSave} disabled={saving} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs text-white disabled:opacity-60">
              <Save className="size-4" /> {saving ? "Saving..." : "Save Expense"}
            </button>
          </div>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-3">
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <FileText className="size-4" /> Expense Summary
            </h3>
            <div className="flex items-center gap-3">
              <div className="grid size-14 shrink-0 place-items-center rounded-full bg-blue-100">
                <Wallet className="size-6 text-brand" />
              </div>
              <div>
                <span className="text-xs text-slate-700">Total Expenses (This Month)</span>
                <div className="text-xl font-bold text-navy">{money(monthTotal)}</div>
                {monthChange === null ? (
                  <span className="text-xs text-slate-700">No data for last month</span>
                ) : (
                  <span className={"text-xs font-semibold " + (monthChange <= 0 ? "text-emerald-500" : "text-pinky")}>
                    {monthChange >= 0 ? "↑" : "↓"} {Math.abs(monthChange).toFixed(0)}% <span className="font-normal text-slate-700">vs last month</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className={card}>
            <h3 className="mb-2 text-sm font-semibold text-navy">Quick Info</h3>
            <div className="flex flex-col text-xs">
              {[
                ["Total Expenses (This Year)", money(yearTotal)],
                ["Average Monthly Expense", money(averageMonthly)],
                ["Total Categories", String(categories.length)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-slate-100 py-2 last:border-0">
                  <span className="text-slate-700">{k}</span>
                  <b className="text-navy">{v}</b>
                </div>
              ))}
            </div>
          </div>

          <div className={card}>
            <div className="mb-2 flex items-center">
              <h3 className="mr-auto text-sm font-semibold text-navy">Recent Expenses</h3>
              <Link href="/ledger/reports" className="text-xs text-brand">View All →</Link>
            </div>
            <table className="w-full text-left text-[0.65rem]">
              <thead className="bg-blue-50">
                <tr>
                  {["Date", "Paid To", "Amount", "Campus"].map((h) => (
                    <th key={h} className="p-1.5 font-semibold text-navy">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recent.length === 0 && (
                  <tr><td colSpan={4} className="p-3 text-center text-slate-700">No expenses yet.</td></tr>
                )}
                {recent.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100">
                    <td className="p-1.5">{fmtDate(e.entry_date)}</td>
                    <td className="p-1.5">
                      {e.paid_to ? <b className="block text-navy">{e.paid_to}</b> : null}
                      <span className="text-slate-700">{e.description}</span>
                    </td>
                    <td className="p-1.5">{money(e.amount)}</td>
                    <td className="p-1.5">{e.campus || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
}