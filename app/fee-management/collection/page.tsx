"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Search, Building2, Calendar, Lock, Printer } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { ADMIN_COLLECTED_AT, CollectionFilter, CollectionRow, filterCollections, totalAmount } from "@/components/feeCollection";

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const card = "rounded-xl bg-white p-4 shadow-sm";
const box = "flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy";
const input = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const COLS = "id,receipt_no,student_name,grade,student_campus,collected_campus,collected_by_name,fee_heads,amount,method,transaction_id,paid_date,created_at";
const STEP = 100;
const emptyFilter: CollectionFilter = { search: "", studentCampus: "", collectedCampus: "", from: "", to: "" };

function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
function fmtDate(s: unknown) {
  const v = String(s ?? "").slice(0, 10);
  const d = new Date(v + "T12:00:00");
  return !v || isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

// the columns of the table (Collected At, Method and Transaction ID are not shown here)
const HEADERS = ["Date", "Receipt No.", "Student", "Student's Campus", "Collected By", "Fee", "Amount"];

export default function FeeCollections() {
  const [rows, setRows] = useState<CollectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [f, setF] = useState<CollectionFilter>(emptyFilter);
  const [limit, setLimit] = useState(STEP);

  // the database returns at most 1000 rows per request, so read in pages
  useEffect(() => {
    async function load() {
      const all: CollectionRow[] = [];
      for (let p = 0; p < 50; p++) {
        const { data, error } = await supabase
          .from("fee_collections")
          .select(COLS)
          .order("created_at", { ascending: false })
          .range(p * 1000, p * 1000 + 999);
        if (error) {
          setLoadErr(error.message);
          break;
        }
        all.push(...((data || []) as CollectionRow[]));
        if (!data || data.length < 1000) break;
      }
      setRows(all);
      setLoading(false);
    }
    load();
  }, []);

  const filtered = filterCollections(rows, f);
  const visible = filtered.slice(0, limit);

  // print the whole filtered list (all rows, not only the ones shown on screen)
  function printList() {
    if (filtered.length === 0) return alert("There is nothing to print.");
    const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const sub = [
      f.studentCampus ? "Student's campus: " + f.studentCampus : "",
      f.collectedCampus ? "Collected at: " + f.collectedCampus : "",
      f.from ? "From " + f.from : "",
      f.to ? "To " + f.to : "",
      f.search ? "Search: " + f.search : "",
    ].filter(Boolean).join(" | ") || "All records";
    const body = filtered
      .map(
        (r) =>
          `<tr><td>${esc(fmtDate(r.paid_date))}</td><td>${esc(r.receipt_no || "-")}</td><td>${esc(r.student_name || "-")} ${esc(r.grade || "")}</td><td>${esc(r.student_campus || "-")}</td><td>${esc(r.collected_by_name || "-")}${r.collected_campus ? " (" + esc(r.collected_campus) + ")" : ""}</td><td>${esc(r.fee_heads || "-")}</td><td style="text-align:right">${esc(money(Number(r.amount) || 0))}</td></tr>`
      )
      .join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Fee Collections</title>
<style>body{font-family:Arial,sans-serif;font-size:11px;margin:18px;color:#111}h1{font-size:16px;margin:0 0 2px}p{margin:0 0 8px;color:#444}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#e8f0fe}tr{page-break-inside:avoid}thead{display:table-header-group}</style></head>
<body><h1>Fee Collections</h1><p>${esc(sub)}</p>
<table><thead><tr>${HEADERS.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>
<p style="margin-top:8px"><b>Receipts: ${filtered.length} | Total collected: ${esc(money(totalAmount(filtered)))}</b></p>
<script>window.onload=function(){window.print();}</script></body></html>`;
    const w = window.open("", "_blank");
    if (!w) return alert("Please allow pop-ups to print.");
    w.document.write(html);
    w.document.close();
  }

  return (
    <main className="flex flex-col gap-3 p-5">
      <section className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy">Fee Collections</h1>
          <p className="text-sm text-brand">Who collected each fee, and at which campus. All campuses can see this list.</p>
        </div>
        <Link href="/fee-management" className={box + " shadow-sm hover:bg-blue-50"}>
          <ArrowLeft className="size-4 text-brand" /> Back to Fee Management
        </Link>
      </section>

      <section className="grid grid-cols-3 gap-3">
        <div className={card}>
          <small className="text-xs text-muted">Receipts</small>
          <b className="block text-2xl text-navy">{filtered.length}</b>
        </div>
        <div className={card}>
          <small className="text-xs text-muted">Total collected</small>
          <b className="block text-2xl text-emerald-600">{money(totalAmount(filtered))}</b>
        </div>
        <div className={card + " flex items-center gap-2 text-xs text-muted"}>
          <Lock className="size-4 shrink-0 text-brand" /> Read-only. Records cannot be edited or deleted here.
        </div>
      </section>

      <section className={card + " flex flex-wrap items-center gap-2"}>
        <div className={box + " min-w-64 flex-1"}>
          <Search className="size-4 text-brand" />
          <input
            className="w-full bg-transparent text-xs outline-none"
            placeholder="Search by receipt no, student or staff name..."
            value={f.search}
            onChange={(e) => setF({ ...f, search: e.target.value })}
          />
        </div>
        <label className="flex items-center gap-1 text-xs text-muted">
          <Building2 className="size-4 text-brand" /> Student&apos;s campus
          <select className={input} value={f.studentCampus} onChange={(e) => setF({ ...f, studentCampus: e.target.value })}>
            <option value="">All</option>
            {campusList.map((c) => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs text-muted">
          <Building2 className="size-4 text-brand" /> Collected at
          <select className={input} value={f.collectedCampus} onChange={(e) => setF({ ...f, collectedCampus: e.target.value })}>
            <option value="">All</option>
            {campusList.map((c) => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
            <option value={ADMIN_COLLECTED_AT}>{ADMIN_COLLECTED_AT}</option>
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs text-muted">
          <Calendar className="size-4 text-brand" /> From
          <input type="date" className={input} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        </label>
        <label className="flex items-center gap-1 text-xs text-muted">
          To
          <input type="date" className={input} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        </label>
        <button type="button" className={input + " text-brand hover:bg-blue-50"} onClick={() => setF(emptyFilter)}>
          Clear
        </button>
        <button type="button" onClick={printList} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-medium text-white hover:opacity-90">
          <Printer className="size-4" /> Print
        </button>
      </section>

      <section className={card + " overflow-x-auto"}>
        {loadErr && <p className="mb-2 text-sm text-red-600">Could not load the list: {loadErr}</p>}
        <table className="w-full text-left text-xs">
          <thead className="bg-blue-50">
            <tr>
              {HEADERS.map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2 font-normal text-brand">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={HEADERS.length} className="p-5 text-center text-muted">Loading...</td></tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={HEADERS.length} className="p-5 text-center text-muted">
                  {rows.length === 0
                    ? "No fee collections recorded yet. Fees collected before this list was added are not shown."
                    : "No records match these filters."}
                </td>
              </tr>
            )}
            {visible.map((r) => {
              // the fee was collected at a campus other than the student's own campus
              const otherCampus =
                !!r.collected_campus && !!r.student_campus && r.collected_campus !== ADMIN_COLLECTED_AT && norm(r.collected_campus) !== norm(r.student_campus);
              return (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="whitespace-nowrap px-3 py-3 text-navy">{fmtDate(r.paid_date)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-brand">{r.receipt_no || "-"}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-navy">
                    {r.student_name || "-"}
                    <span className="block text-[0.65rem] text-muted">{r.grade || ""}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-brand">{r.student_campus || "-"}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-navy">
                    {r.collected_by_name || "-"}
                    {otherCampus && <span className="mt-0.5 block w-fit rounded-md bg-amber-100 px-1.5 py-0.5 text-[0.6rem] text-amber-700">Collected at {r.collected_campus}</span>}
                  </td>
                  <td className="px-3 py-3 text-brand">{r.fee_heads || "-"}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-medium text-navy">{money(Number(r.amount) || 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length > visible.length && (
          <div className="mt-3 text-center">
            <button type="button" className={input + " text-brand hover:bg-blue-50"} onClick={() => setLimit(limit + STEP)}>
              Show more ({filtered.length - visible.length} left)
            </button>
          </div>
        )}
      </section>
    </main>
  );
}