"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import { BellRing, Check, X } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

const rs = (n: unknown) => "Rs " + Math.round(Number(n) || 0).toLocaleString("en-US");
const LINES: [string, string][] = [
  ["registration_fee", "Registration Fee"],
  ["monthly_fee", "Monthly Fee"],
  ["annual_charges", "Annual Charges"],
];
const sumOf = (f: any) => LINES.reduce((s, [k]) => s + (Number(f?.[k]) || 0), 0);

export default function FeeRequestsPanel() {
  const { isAdmin } = useProfile();
  const [rows, setRows] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    const { data, error } = await supabase
      .from("fee_change_requests")
      .select("*")
      .eq("status", "Pending")
      .order("created_at", { ascending: false });
    if (error) console.log(error);
    else setRows(data || []);
  }

  useEffect(() => {
    if (!isAdmin) return;
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [isAdmin]);

  async function decide(id: string, status: "Approved" | "Rejected") {
    setBusyId(id);
    const { error } = await supabase
      .from("fee_change_requests")
      .update({ status, decided_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "Pending");
    setBusyId(null);
    if (error) return alert("Could not save the decision: " + error.message);
    load();
  }

  if (!isAdmin || rows.length === 0) return null;

  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 shadow-sm">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-800">
        <BellRing className="size-4" /> Fee Change Requests ({rows.length})
      </h3>
      <div className="flex flex-col gap-3">
        {rows.map((r) => {
          // the remarks the campus user wrote while editing the fees
          const remarks = String(r.payload?.form?.remarks ?? "").trim();
          return (
            <div key={r.id} className="rounded-lg border border-amber-200 bg-white p-3">
              <p className="text-xs text-navy">
                <b>{r.requested_by || "A campus user"}</b> changed the fees of <b>{r.student_name}</b> ({r.grade}, {r.campus}).
                The fee was <b>{rs(sumOf(r.original_fees))}</b> and is now <b>{rs(sumOf(r.new_fees))}</b>.
              </p>
              <table className="mt-2 w-full text-left text-xs">
                <thead className="bg-blue-50">
                  <tr>
                    <th className="p-1.5 font-semibold text-navy">Fee</th>
                    <th className="p-1.5 font-semibold text-navy">Original</th>
                    <th className="p-1.5 font-semibold text-navy">Requested</th>
                  </tr>
                </thead>
                <tbody>
                  {LINES.map(([k, l]) => {
                    const a = Number(r.original_fees?.[k]) || 0;
                    const b = Number(r.new_fees?.[k]) || 0;
                    return (
                      <tr key={k} className="border-b border-slate-100">
                        <td className="p-1.5 text-navy">{l}</td>
                        <td className="p-1.5 text-muted">{rs(a)}</td>
                        <td className={"p-1.5 font-medium " + (a !== b ? "text-amber-600" : "text-navy")}>{rs(b)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {remarks && (
                <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <b className="block text-navy">Remarks</b>
                  <span className="whitespace-pre-line text-slate-700">{remarks}</span>
                </div>
              )}

              <div className="mt-3 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => decide(r.id, "Rejected")}
                  className="flex items-center gap-1 rounded-lg border border-red-300 bg-white px-4 py-1.5 text-xs font-medium text-red-600 disabled:opacity-60"
                >
                  <X className="size-4" /> Disapprove
                </button>
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => decide(r.id, "Approved")}
                  className="flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                >
                  <Check className="size-4" /> Approve
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}