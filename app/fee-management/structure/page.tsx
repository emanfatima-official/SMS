"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Save, Lock } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { GRADES } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";

const card = "rounded-xl bg-white p-4 shadow-sm";
const input = "w-32 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-500";

type Row = { monthly_fee: string; registration_fee: string; annual_charges: string };
const empty = (): Row => ({ monthly_fee: "", registration_fee: "", annual_charges: "" });

export default function FeeStructure() {
  // the fee structure is the same for every campus, so only the owner (admin) can change it
  const { isAdmin } = useProfile();

  const [rows, setRows] = useState<Record<string, Row>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    supabase.from("fee_structure").select("*").then(({ data, error }) => {
      if (error) setMsg("Could not load:  " + error.message);
      const m: Record<string, Row> = {};
      GRADES.forEach((g) => (m[g] = empty()));
      (data || []).forEach((r: any) => {
        m[r.grade] = {
          monthly_fee: r.monthly_fee ? String(r.monthly_fee) : "",
          registration_fee: r.registration_fee ? String(r.registration_fee) : "",
          annual_charges: r.annual_charges ? String(r.annual_charges) : "",
        };
      });
      setRows(m);
      setLoading(false);
    });
  }, []);

  function set(g: string, k: keyof Row, v: string) {
    if (!isAdmin) return;
    setRows((p) => ({ ...p, [g]: { ...p[g], [k]: v } }));
    setMsg("");
  }

  async function save() {
    if (!isAdmin) return setMsg("Only the owner can change the fee structure.");
    setSaving(true);
    const payload = GRADES.map((g) => ({
      grade: g,
      monthly_fee: Number(rows[g]?.monthly_fee) || 0,
      registration_fee: Number(rows[g]?.registration_fee) || 0,
      annual_charges: Number(rows[g]?.annual_charges) || 0,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase.from("fee_structure").upsert(payload, { onConflict: "grade" });
    setSaving(false);
    setMsg(error ? "Could not save:  " + error.message : "Fee structure saved successfully.");
  }

  return (
    <main className="flex flex-col gap-3 p-5">
      <section className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy">Fee Structure</h1>
          <p className="text-sm text-brand">
            {isAdmin
              ? "Enter the fee for each class here. Fees for new students are generated automatically from this."
              : "The fee of each class. Fees for new students are generated automatically from this."}
          </p>
        </div>
        <Link href="/fee-management" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy shadow-sm">
          <ArrowLeft className="size-4 text-brand" /> Back to Fee Management
        </Link>
      </section>

      {!isAdmin && (
        <section className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <Lock className="size-4 shrink-0" />
          <span>The fee structure is the same for all campuses. You can view it, but only the owner can change it.</span>
        </section>
      )}

      <div className={card}>
        <table className="w-full text-left text-xs">
          <thead className="bg-blue-50">
            <tr>
              {["Class", "Monthly Fee (Rs.)", "Registration Fee (Rs.)", "Annual Charges (Rs.)"].map((h) => (
                <th key={h} className="p-2 font-semibold text-navy">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={4} className="p-4 text-center text-slate-700">Loading...</td></tr>}
            {!loading &&
              GRADES.map((g) => (
                <tr key={g} className="border-b border-slate-100">
                  <td className="p-2 font-medium text-navy">{g}</td>
                  {(["monthly_fee", "registration_fee", "annual_charges"] as (keyof Row)[]).map((k) => (
                    <td key={k} className="p-2">
                      <input
                        type="number"
                        min="0"
                        className={input}
                        placeholder="0"
                        value={rows[g]?.[k] ?? ""}
                        disabled={!isAdmin}
                        onChange={(e) => set(g, k, e.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>

        <p className="mt-3 text-xs ">
          Registration Fee and Annual Charges are generated once per session (April to March). Monthly Fee is generated every month. If a field is left empty or set to 0, that fee will not be generated for the class.
        </p>

        <div className="mt-3 flex items-center gap-3">
          {isAdmin && (
            <button type="button" onClick={save} disabled={saving || loading} className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-xs font-medium text-white disabled:opacity-60">
              <Save className="size-4" /> {saving ? "Saving..." : "Save Fee Structure"}
            </button>
          )}
          {msg && <span className="text-xs text-navy">{msg}</span>}
        </div>
      </div>
    </main>
  );
}