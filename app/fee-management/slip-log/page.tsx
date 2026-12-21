"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { campuses } from "@/components/campusData";
import { useProfile } from "@/components/profileContext";
import { tokenTimeText } from "@/components/slipToken";

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const input = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const ck = (c: unknown) => String(c ?? "").replace(/bader/gi, "Badar").replace(/\s*campus\s*$/i, "").trim().toLowerCase();
const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const money = (n: number) => "Rs. " + Math.round(n).toLocaleString("en-US");

// The record of every fee slip: the token number of the day (1, 2, 3 ...), the time, the student and the amount.
export default function SlipLog() {
  const { profile, isAdmin, campus: myCampus } = useProfile();
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));
  const [date, setDate] = useState(toISO(new Date()));
  const [campus, setCampus] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile) return;
    async function load() {
      setLoading(true);
      setError("");
      const { data, error: e } = await supabase.from("fee_slip_log").select("*").eq("slip_date", date).order("token_no");
      if (e) setError("Could not read the slip log: " + e.message + " (has the slip_token.sql been run in Supabase?)");
      setRows(data || []);
      setLoading(false);
    }
    load();
  }, [date, profile]);

  const wanted = seeAll ? campus : myCampus;
  const list = rows.filter((r) => !wanted || ck(r.campus) === ck(wanted)).sort((a, b) => (ck(a.campus) < ck(b.campus) ? -1 : ck(a.campus) > ck(b.campus) ? 1 : a.token_no - b.token_no));
  const total = list.reduce((t, r) => t + Number(r.amount || 0), 0);
  const lastNo = list.reduce((m, r) => Math.max(m, Number(r.token_no) || 0), 0);

  return (
    <main className="flex flex-col gap-3 p-4">
      <style>{`@media print { .no-print { display: none !important; } @page { size: A4 portrait; margin: 10mm; } }`}</style>
      <section className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy">Fee Slip Log</h1>
          <p className="text-sm text-brand">Every fee slip with its token number and time. The token number starts again from 1 every day.</p>
        </div>
        <div className="no-print flex items-center gap-2">
          <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy hover:bg-blue-50">
            <Printer className="size-4 text-brand" /> Print
          </button>
          <Link href="/fee-management/collect" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy hover:bg-blue-50">
            <ArrowLeft className="size-4 text-brand" /> Back to Collect Fee
          </Link>
        </div>
      </section>

      <section className="no-print flex flex-wrap items-center gap-2 rounded-xl bg-white p-3 shadow-sm">
        <label className="text-xs font-medium text-navy">Date</label>
        <input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
        {seeAll && (
          <select className={input} value={campus} onChange={(e) => setCampus(e.target.value)}>
            <option value="">All Campuses</option>
            {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        )}
        <span className="ml-auto text-xs text-slate-700">
          {list.length} slips | Last token: <b>{lastNo || "-"}</b> | Total: <b>{money(total)}</b>
        </span>
      </section>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      <section className="rounded-xl bg-white p-4 shadow-sm">
        <h3 className="mb-2 text-sm font-semibold text-navy">
          Slips of {date} - {wanted || "All Campuses"}
        </h3>
        <table className="w-full text-left text-xs">
          <thead className="bg-blue-50">
            <tr>{["Token No", "Time", "Campus", "Student", "Challan No", "Amount"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={6} className="p-3 text-center text-slate-700">Loading...</td></tr>}
            {!loading && list.length === 0 && <tr><td colSpan={6} className="p-3 text-center text-slate-700">No slips on this date.</td></tr>}
            {list.map((r) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="p-2 font-bold text-navy">{r.token_no}</td>
                <td className="p-2">{tokenTimeText(r.issued_at)}</td>
                <td className="p-2">{r.campus}</td>
                <td className="p-2">{r.student_name || "-"}</td>
                <td className="p-2">{r.challan_no || "-"}</td>
                <td className="p-2">{money(Number(r.amount || 0))}</td>
              </tr>
            ))}
            {list.length > 0 && (
              <tr className="bg-slate-100 font-semibold text-navy">
                <td className="p-2" colSpan={5}>Total ({list.length} slips)</td>
                <td className="p-2">{money(total)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}