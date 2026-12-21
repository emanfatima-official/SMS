"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Wallet, Lock, Check, X } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";
import { OWNERS, ownerOfCampus } from "@/components/owners";

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));

const card = "rounded-xl bg-white p-4 shadow-sm";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none";
const label = "mb-1 block text-xs font-medium text-navy";

interface Row {
  id: string;
  withdraw_date: string;
  campus: string;
  amount: number;
  note: string | null;
  requested_by: string | null;
  status: "Pending" | "Approved" | "Rejected";
  decided_at: string | null;
  created_at: string;
}

const pill: Record<string, string> = {
  Pending: "bg-amber-100 text-amber-700",
  Approved: "bg-emerald-100 text-emerald-700",
  Rejected: "bg-red-100 text-red-600",
};

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDate(s: string) {
  const d = new Date(String(s).slice(0, 10) + "T12:00:00");
  return isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export default function OwnerWithdrawals() {
  const { profile, isAdmin, campus: myCampus } = useProfile();

  const seeAll = isAdmin || !myCampus;
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // null = nothing picked yet: the admin starts on All Campuses, a campus user on their own campus
  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? (seeAll ? "" : myCampus);

  const [form, setForm] = useState({ date: toISO(new Date()), campus: "", amount: "", note: "" });

  async function load() {
    const { data, error } = await supabase
      .from("owner_withdrawals")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) console.log(error);
    else setRows(((data || []) as any[]).map((r) => ({ ...r, amount: Number(r.amount) })) as Row[]);
    setLoading(false);
  }

  useEffect(() => {
    if (!profile) return;
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, isAdmin, myCampus]);

  const visible = rows.filter((r) => !campus || sameText(r.campus, campus));
  const monthKey = toISO(new Date()).slice(0, 7);
  const approved = visible.filter((r) => r.status === "Approved");
  const approvedMonth = approved.filter((r) => String(r.withdraw_date).slice(0, 7) === monthKey).reduce((s, r) => s + r.amount, 0);
  const approvedAll = approved.reduce((s, r) => s + r.amount, 0);
  const pendingCount = visible.filter((r) => r.status === "Pending").length;

  async function submit() {
    // a campus user can only write entries for their own campus
    const saveCampus = seeAll ? form.campus : myCampus;
    const amount = Number(form.amount);
    if (!saveCampus) return alert("Please select a campus.");
    if (!form.date) return alert("Please choose a date.");
    if (!amount || amount <= 0) return alert("Please enter an amount greater than 0.");
    if (!form.note.trim()) return alert("Please write a note (for example: taken by the owner for ...).");
    setBusy(true);
    const { error } = await supabase.from("owner_withdrawals").insert({
      withdraw_date: form.date,
      campus: saveCampus,
      amount,
      note: form.note.trim(),
      requested_by: profile?.fullName || "",
      status: "Pending",
    });
    setBusy(false);
    if (error) return alert("Could not save: " + error.message);
    setForm({ date: toISO(new Date()), campus: "", amount: "", note: "" });
    alert("Sent to the owner for approval.");
    load();
  }

  async function decide(r: Row, approve: boolean) {
    if (!isAdmin) return;
    const text = approve ? "Approve" : "Reject";
    if (!confirm(`${text} ${money(r.amount)} for ${r.campus}? This cannot be changed later.`)) return;
    const { data, error } = await supabase.rpc("decide_owner_withdrawal", { p_id: r.id, p_approve: approve });
    if (error) return alert("Could not save the decision: " + error.message);
    if (data !== true) alert("This entry was already decided.");
    load();
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      <Link href="/ledger" className="flex w-fit items-center gap-1 text-xs text-slate-700 hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Ledger
      </Link>

      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700">
            <Wallet className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-navy">Owner Withdrawals</h1>
            <p className="text-xs text-slate-700">Money taken by the owner from the school. Every entry needs the owner&apos;s approval.</p>
          </div>
        </div>
        <select className={field + " w-52"} value={campus} onChange={(e) => setCampusSel(e.target.value)}>
          <option value="">All Campuses</option>
          {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
      </section>

      <section className="grid grid-cols-2 gap-3">
        {OWNERS.map((o) => {
          const mine = approved.filter((r) => ownerOfCampus(r.campus)?.key === o.key);
          return (
            <div key={o.key} className={card}>
              <div className="text-xs text-slate-700">{o.name} ({o.campuses.join(" + ")}) - taken in total (approved)</div>
              <div className="text-xl font-bold text-navy">{loading ? "-" : money(mine.reduce((s, r) => s + r.amount, 0))}</div>
              <div className="text-[0.65rem] text-slate-700">This month: {loading ? "-" : money(mine.filter((r) => String(r.withdraw_date).slice(0, 7) === monthKey).reduce((s, r) => s + r.amount, 0))}</div>
            </div>
          );
        })}
      </section>

      <section className="grid grid-cols-3 gap-3">
        <div className={card}>
          <div className="text-xs text-slate-700">Taken this month (approved)</div>
          <div className="text-xl font-bold text-navy">{loading ? "-" : money(approvedMonth)}</div>
        </div>
        <div className={card}>
          <div className="text-xs text-slate-700">Taken in total (approved)</div>
          <div className="text-xl font-bold text-navy">{loading ? "-" : money(approvedAll)}</div>
        </div>
        <div className={card}>
          <div className="text-xs text-slate-700">Waiting for the owner</div>
          <div className="text-xl font-bold text-amber-600">{loading ? "-" : pendingCount}</div>
        </div>
      </section>

      <section className={card}>
        <h3 className="mb-3 text-sm font-semibold text-navy">New Entry</h3>
        <div className="grid grid-cols-4 gap-3">
          <div>
            <label className={label}>Date *</label>
            <input type="date" className={field} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </div>
          <div>
            <label className={label}>Campus *</label>
            <select className={field} value={seeAll ? form.campus : myCampus} disabled={!seeAll} onChange={(e) => setForm({ ...form, campus: e.target.value })}>
              {seeAll && <option value="">Select campus</option>}
              {(seeAll ? campusList : campusList.filter((c) => sameText(c.name, myCampus))).map((c) => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Amount (Rs) *</label>
            <input type="number" min="0" className={field} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </div>
          <div>
            <label className={label}>Note *</label>
            <input className={field} placeholder="Why / how much was taken" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <p className="text-[0.7rem] text-slate-700">The entry stays Pending until the owner approves it. It cannot be edited or deleted after that.</p>
          <button type="button" onClick={submit} disabled={busy} className="rounded-lg bg-brand px-5 py-2 text-xs font-medium text-white disabled:opacity-60">
            {busy ? "Saving..." : "Send for Owner Approval"}
          </button>
        </div>
      </section>

      <section className={card}>
        <h3 className="mb-2 text-sm font-semibold text-navy">All Entries ({visible.length})</h3>
        <table className="w-full text-left text-xs">
          <thead className="bg-blue-50">
            <tr>
              {["Date", "Campus", "Owner", "Amount", "Note", "Written by", "Status", "Action"].map((h) => (
                <th key={h} className="p-2 font-semibold text-navy">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} className="p-4 text-center text-slate-700">Loading...</td></tr>}
            {!loading && visible.length === 0 && <tr><td colSpan={8} className="p-4 text-center text-slate-700">No entries yet.</td></tr>}
            {visible.map((r) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="p-2">{fmtDate(r.withdraw_date)}</td>
                <td className="p-2">{r.campus}</td>
                <td className="p-2">{ownerOfCampus(r.campus)?.name || "-"}</td>
                <td className="p-2 font-medium text-navy">{money(r.amount)}</td>
                <td className="p-2">{r.note || "-"}</td>
                <td className="p-2">{r.requested_by || "-"}</td>
                <td className="p-2"><span className={"rounded-full px-2.5 py-0.5 " + (pill[r.status] || "")}>{r.status}</span></td>
                <td className="p-2">
                  {r.status === "Pending" && isAdmin ? (
                    <span className="flex gap-2">
                      <button type="button" onClick={() => decide(r, true)} className="flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-white">
                        <Check className="size-3.5" /> Approve
                      </button>
                      <button type="button" onClick={() => decide(r, false)} className="flex items-center gap-1 rounded-md border border-red-300 bg-white px-2 py-1 text-red-600">
                        <X className="size-3.5" /> Reject
                      </button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[0.65rem] text-slate-700">
                      <Lock className="size-3" /> {r.status === "Pending" ? "Waiting for owner" : "Locked"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}