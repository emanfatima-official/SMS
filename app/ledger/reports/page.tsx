"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, FileText, Wallet, CalendarDays, Layers, Search, Download, Pencil, Trash2, Calendar, Building2, BarChart3, Printer, X } from "lucide-react";
import { campuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

interface Entry {
  id: string;
  entry_date: string;
  campus: string | null;
  description: string;
  type: "Income" | "Expense";
  category: string | null;
  amount: number;
  created_by: string | null;
  created_at: string;
  source_ref?: string | null;
}
interface Category {
  id: string;
  name: string;
  type: "Income" | "Expense";
}

const campusList = campuses.filter((c) => !/^\s*all\b/i.test(c.name));
const card = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm";
const filterBox = "flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-navy";
const field = "w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const PAGE_SIZE = 10;
const EDIT_WINDOW_MS = 60 * 60 * 1000; // an entry can be changed only for 1 hour after it was added

function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parse(s: string) {
  return new Date(s + "T12:00:00");
}
function addDays(s: string, n: number) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function daysBetween(a: string, b: string) {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}
function fmtDate(s: string) {
  return parse(s).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
function money(n: number) {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}
function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
function change(cur: number, prev: number): number | null {
  return prev ? ((cur - prev) / Math.abs(prev)) * 100 : null;
}
// the database saves the time in UTC; a time without a zone gets a "Z" so it is not read as local time
function addedAt(v: unknown): number {
  const s = String(v ?? "").trim();
  if (!s) return NaN;
  const iso = s.replace(" ", "T");
  const hasZone = /T.*(Z|[+-]\d{2}(:?\d{2})?)$/.test(iso);
  return new Date(hasZone ? iso : iso + "Z").getTime();
}
function pageList(total: number, current: number): (number | string)[] {
  const set = new Set<number>([1, total, current - 1, current, current + 1]);
  const nums = Array.from(set).filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: (number | string)[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push("...");
    out.push(n);
  });
  return out;
}

export default function ExpenseReport() {
  const { profile, isAdmin, campus: myCampus } = useProfile();
  // the administrator, and any user whose campus is "All Campuses", is not tied to one campus
  const seeAll = isAdmin || !myCampus;

  const [entries, setEntries] = useState<Entry[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const today = toISO(new Date());
  const [from, setFrom] = useState(toISO(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [to, setTo] = useState(today);
  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? (seeAll ? "" : myCampus);
  // which report is shown: "expense" = all expenses, "bycat" = category-wise summary, "cat:<name>" = one category
  const [report, setReport] = useState("expense");
  const fCategory = report.startsWith("cat:") ? report.slice(4) : "";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // the time of the database server, so a wrong clock on a PC cannot lock or unlock entries
  const [clockOffset, setClockOffset] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    supabase.rpc("server_now").then(({ data, error }) => {
      if (!alive || error || !data) return;
      const t = new Date(String(data)).getTime();
      if (!isNaN(t)) setClockOffset(t - Date.now());
    });
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  async function loadData() {
    if (!profile) return;
    setLoading(true);
    // the server sends at most 1000 rows at a time, so the entries are read page by page
    const all: any[] = [];
    for (let start = 0; start < 100000; start += 1000) {
      const { data, error } = await supabase
        .from("ledger_entries")
        .select("*")
        .order("entry_date", { ascending: true })
        .order("id", { ascending: true })
        .range(start, start + 999);
      if (error) {
        console.log(error);
        break;
      }
      all.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    setEntries(all.map((r) => ({ ...r, amount: Number(r.amount) })) as Entry[]);
    const c = await supabase.from("ledger_categories").select("*").order("name", { ascending: true });
    if (!c.error) setCategories((c.data || []) as Category[]);
    setLoading(false);
  }
  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, myCampus]);
  useEffect(() => {
    setPage(1);
  }, [from, to, campus, report, search]);

  // ---------- who can change an entry (same rules as the Ledger page) ----------
  const ownsEntry = (e: Entry) => seeAll || sameText(e.campus, myCampus);
  const minutesLeft = (e: Entry) => {
    const t = addedAt(e.created_at);
    if (isNaN(t)) return 0;
    return Math.min(60, Math.max(0, Math.ceil((t + EDIT_WINDOW_MS - (nowMs + clockOffset)) / 60000)));
  };
  const canEdit = (e: Entry) => ownsEntry(e) && !e.source_ref && minutesLeft(e) > 0;
  const lockMessage = (e: Entry, verb: "edit" | "delete") =>
    e.source_ref
      ? "This entry was created automatically from a paid salary. To change it, mark the salary as Pending on the Teacher Salary page."
      : !ownsEntry(e)
      ? `You can only ${verb} entries of your own campus.`
      : `This entry can no longer be ${verb === "edit" ? "edited" : "deleted"}. It can be changed only within 1 hour of being added.`;

  // ---------- data ----------
  const matches = (e: Entry, f: string, t: string) =>
    e.entry_date >= f &&
    e.entry_date <= t &&
    (!campus || sameText(e.campus, campus)) &&
    (!fCategory || sameText(e.category, fCategory)) &&
    e.type === "Expense";

  const list = entries.filter((e) => matches(e, from, to));
  const expenses = list.filter((e) => e.type === "Expense");
  const totalExpense = expenses.reduce((s, e) => s + e.amount, 0);

  // the period before this one, of the same length
  const len = Math.max(1, daysBetween(from, to) + 1);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(len - 1));
  const prevExpense = entries.filter((e) => e.type === "Expense" && matches(e, prevFrom, prevTo)).reduce((s, e) => s + e.amount, 0);

  const months = Math.max(1, len / 30.4375);
  const avgMonthly = totalExpense / months;
  const prevAvg = prevExpense / months;

  const byCategory = new Map<string, number>();
  expenses.forEach((e) => {
    const k = e.category || "Uncategorized";
    byCategory.set(k, (byCategory.get(k) || 0) + e.amount);
  });
  const top = Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1])[0];
  // category-wise summary (every expense category of the chosen dates and campus)
  const catCount = new Map<string, number>();
  expenses.forEach((e) => {
    const k = e.category || "Uncategorized";
    catCount.set(k, (catCount.get(k) || 0) + 1);
  });
  const catRows = Array.from(byCategory.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount, count: catCount.get(name) || 0, percent: totalExpense ? (amount / totalExpense) * 100 : 0 }));
  // the categories offered in the Report dropdown (the saved expense categories + any used in the entries)
  const catOptions = Array.from(
    new Set([
      ...categories.filter((c) => c.type === "Expense").map((c) => c.name),
      ...entries.filter((e) => e.type === "Expense" && e.category).map((e) => String(e.category)),
    ])
  ).sort((a, b) => a.localeCompare(b));
  const reportTitle = report === "bycat" ? "Category-wise Expense Report" : report.startsWith("cat:") ? "Expense Report - " + report.slice(4) : "Expense Report - All Expenses";

  const records = list
    .filter((e) => {
      const q = search.trim().toLowerCase();
      return !q || [e.description, e.category, e.campus].some((v) => String(v ?? "").toLowerCase().includes(q));
    })
    .slice()
    .reverse();
  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const show = (t: string) => (loading ? "-" : t);

  function Change({ cur, prev }: { cur: number; prev: number }) {
    const v = change(cur, prev);
    if (loading || v === null) return <span className="text-[0.7rem] text-slate-700">No previous period data</span>;
    // for expenses, going down is the good direction
    const good = v <= 0;
    return (
      <span className="text-[0.7rem]">
        <span className={"font-semibold " + (good ? "text-emerald-600" : "text-red-500")}>
          {v >= 0 ? "↑" : "↓"} {Math.abs(v).toFixed(0)}%
        </span>{" "}
        <span className="text-slate-700">vs. last period</span>
      </span>
    );
  }

  // ---------- export ----------
  function exportCSV() {
    if ((report === "bycat" ? catRows.length : records.length) === 0) return alert("There are no records to export.");
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const bycat = report === "bycat";
    const header = bycat ? ["Category", "Entries", "Amount", "Percent"] : ["Date", "Category", "Description", "Payment Type", "Amount", "Campus"];
    const lines = bycat
      ? catRows.map((c) => [c.name, c.count, c.amount, c.percent.toFixed(1) + "%"].map(q).join(","))
      : records.map((e) => [e.entry_date, e.category, e.description, e.type, e.amount, e.campus].map(q).join(","));
    const blob = new Blob(["\uFEFF" + [header.map(q).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expense_report_${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------- print ----------
  function printReport() {
    const bycat = report === "bycat";
    if ((bycat ? catRows.length : records.length) === 0) return alert("There are no records to print.");
    const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const total = bycat ? totalExpense : records.reduce((s, e) => s + e.amount, 0);
    const head = bycat ? ["Category", "Entries", "Amount", "%"] : ["#", "Date", "Category", "Description", "Campus", "Amount"];
    const body = bycat
      ? catRows.map((c) => `<tr><td>${esc(c.name)}</td><td class="r">${c.count}</td><td class="r">${money(c.amount)}</td><td class="r">${c.percent.toFixed(1)}%</td></tr>`).join("") +
        `<tr class="t"><td>Total</td><td class="r">${expenses.length}</td><td class="r">${money(totalExpense)}</td><td class="r">100%</td></tr>`
      : records.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(fmtDate(e.entry_date))}</td><td>${esc(e.category || "-")}</td><td>${esc(e.description)}</td><td>${esc(e.campus || "-")}</td><td class="r">${money(e.amount)}</td></tr>`).join("") +
        `<tr class="t"><td colspan="5">Total (${records.length} entries)</td><td class="r">${money(total)}</td></tr>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(reportTitle)}</title><style>
      body{font-family:Arial,sans-serif;margin:18px;color:#111}
      h1{font-size:18px;margin:0 0 2px;text-align:center}h2{font-size:14px;margin:0 0 4px;text-align:center}
      p{font-size:11px;margin:2px 0;text-align:center}
      table{width:100%;border-collapse:collapse;margin-top:10px;font-size:11px}
      th,td{border:1px solid #475569;padding:4px 6px;text-align:left}th{background:#e2e8f0}
      .r{text-align:right}.t td{font-weight:bold;background:#f1f5f9}
      @media print{@page{size:A4;margin:10mm}}
    </style></head><body>
      <h1>Muslim Model High School Pattoki</h1>
      <h2>${esc(reportTitle)}</h2>
      <p>${esc(fmtDate(from))} to ${esc(fmtDate(to))} &nbsp;|&nbsp; ${esc(campus || "All Campuses")}${search.trim() ? " &nbsp;|&nbsp; Search: " + esc(search.trim()) : ""}</p>
      <p>Printed: ${esc(new Date().toLocaleString("en-GB"))}</p>
      <table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>
    </body></html>`;
    const w = window.open("", "_blank");
    if (!w) return alert("Please allow pop-ups to print the report.");
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
  }

  // ---------- edit / delete ----------
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ id: "", entry_date: today, campus: "", description: "", type: "Expense" as "Income" | "Expense", category: "", amount: "" });

  function openEdit(e: Entry) {
    if (!canEdit(e)) return alert(lockMessage(e, "edit"));
    setForm({ id: e.id, entry_date: e.entry_date, campus: e.campus || "", description: e.description, type: e.type, category: e.category || "", amount: String(e.amount) });
    setEditOpen(true);
  }
  async function saveEntry() {
    const original = entries.find((x) => x.id === form.id);
    if (original && !canEdit(original)) return alert(lockMessage(original, "edit"));
    if (!form.description.trim()) return alert("Description is required.");
    if (!form.entry_date) return alert("Please choose a date.");
    if (!form.campus) return alert("Please select a campus.");
    const amount = Number(form.amount);
    if (!amount || amount <= 0) return alert("Please enter an amount greater than 0.");
    setBusy(true);
    const { error } = await supabase
      .from("ledger_entries")
      .update({
        entry_date: form.entry_date,
        campus: seeAll ? form.campus : myCampus,
        description: form.description.trim(),
        type: form.type,
        category: form.category || null,
        amount,
      })
      .eq("id", form.id);
    setBusy(false);
    if (error) return alert("Could not save: " + error.message);
    setEditOpen(false);
    loadData();
  }
  async function deleteEntry(e: Entry) {
    if (!canEdit(e)) return alert(lockMessage(e, "delete"));
    if (!confirm(`Delete "${e.description}" (${money(e.amount)})? This cannot be undone.`)) return;
    const { error } = await supabase.from("ledger_entries").delete().eq("id", e.id);
    if (error) return alert("Could not delete: " + error.message);
    loadData();
  }
  const formCategories = categories.filter((c) => c.type === form.type);
  if (form.category && !formCategories.some((c) => c.name === form.category)) formCategories.push({ id: "current", name: form.category, type: form.type });

  const stats = [
    {
      title: "Total Expenses",
      value: money(totalExpense),
      icon: Wallet,
      bg: "bg-emerald-100",
      color: "text-emerald-600",
      sub: <Change cur={totalExpense} prev={prevExpense} />,
    },
    {
      title: "Average Monthly Expense",
      value: money(avgMonthly),
      icon: CalendarDays,
      bg: "bg-blue-100",
      color: "text-brand",
      sub: <Change cur={avgMonthly} prev={prevAvg} />,
    },
    {
      title: "Total Categories",
      value: String(byCategory.size),
      icon: Layers,
      bg: "bg-violet-100",
      color: "text-violet-600",
      sub: <span className="text-[0.7rem] text-slate-700">{campus ? "in " + campus : "across all campuses"}</span>,
    },
    {
      title: "Highest Expense Category",
      value: top ? top[0] : "-",
      icon: FileText,
      bg: "bg-cyan-100",
      color: "text-cyan-600",
      sub: top ? (
        <span className="text-xs font-semibold text-brand">
          {money(top[1])} ({totalExpense ? Math.round((top[1] / totalExpense) * 100) : 0}%)
        </span>
      ) : (
        <span className="text-[0.7rem] text-slate-700">No expenses in this period</span>
      ),
    },
  ];

  return (
    <main className="flex flex-col gap-4 p-5">
      {/* Header + filters */}
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-brand text-white">
            <FileText className="size-7" />
          </div>
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-navy">
              <Link href="/ledger" aria-label="Back to Ledger" className="text-brand hover:opacity-80">
                <ArrowLeft className="size-5" />
              </Link>
              Expense Report
            </h1>
            <p className="max-w-xs text-xs text-slate-700">View and analyze your school&apos;s expense data with detailed reports and summaries.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[0.7rem] font-medium text-navy">Date Range</label>
            <div className={filterBox}>
              <Calendar className="size-4 text-brand" />
              <input type="date" className="bg-transparent outline-none" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
              <span>-</span>
              <input type="date" className="bg-transparent outline-none" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[0.7rem] font-medium text-navy">Campus</label>
            <div className={filterBox}>
              <Building2 className="size-4 text-brand" />
              <select className="bg-transparent outline-none" value={campus} onChange={(e) => setCampusSel(e.target.value)}>
                <option value="">All Campuses</option>
                {campusList.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[0.7rem] font-medium text-navy">Report</label>
            <div className={filterBox}>
              <BarChart3 className="size-4 text-brand" />
              <select className="bg-transparent outline-none" value={report} onChange={(e) => setReport(e.target.value)}>
                <option value="expense">Expense Report (All Expenses)</option>
                <option value="bycat">Category-wise Expense Report</option>
                {catOptions.length > 0 && (
                  <optgroup label="Single Category">
                    {catOptions.map((n) => <option key={n} value={"cat:" + n}>{n}</option>)}
                  </optgroup>
                )}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Summary cards */}
      <section className="grid grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.title} className={card + " flex items-center gap-3"}>
            <div className={"grid size-12 shrink-0 place-items-center rounded-xl " + s.bg}>
              <s.icon className={"size-6 " + s.color} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-navy">{s.title}</div>
              <div className="truncate text-xl font-bold text-navy">{show(s.value)}</div>
              {s.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Expense records */}
      <section className={card}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h3 className="mr-auto text-lg font-semibold text-navy">{report === "bycat" ? "Category-wise Expenses" : report.startsWith("cat:") ? "Expense Records - " + report.slice(4) : "Expense Records"}</h3>
          <div className={filterBox + " w-64"}>
            <Search className="size-4 text-slate-700" />
            <input className="w-full bg-transparent outline-none" placeholder="Search description..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button type="button" onClick={exportCSV} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-navy hover:bg-blue-50">
            <Download className="size-4" /> Export
          </button>
          <button type="button" onClick={printReport} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-medium text-white hover:opacity-90">
            <Printer className="size-4" /> Print
          </button>
        </div>

        {report === "bycat" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-50">
                <tr>{["Category", "Entries", "Amount", "% of Total", ""].map((h) => <th key={h} className="px-3 py-2.5 font-semibold text-navy">{h}</th>)}</tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={5} className="p-5 text-center text-slate-700">Loading...</td></tr>}
                {!loading && catRows.length === 0 && <tr><td colSpan={5} className="p-5 text-center text-slate-700">No expenses found for these options.</td></tr>}
                {catRows.map((c) => (
                  <tr key={c.name} className="border-b border-slate-100">
                    <td className="px-3 py-3 text-navy">{c.name}</td>
                    <td className="px-3 py-3 text-navy">{c.count}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-navy">{money(c.amount)}</td>
                    <td className="px-3 py-3 text-navy">{c.percent.toFixed(1)}%</td>
                    <td className="px-3 py-3">
                      {c.name !== "Uncategorized" && <button type="button" onClick={() => setReport("cat:" + c.name)} className="text-brand hover:underline">View entries</button>}
                    </td>
                  </tr>
                ))}
                {!loading && catRows.length > 0 && (
                  <tr className="bg-slate-50 font-bold text-navy">
                    <td className="px-3 py-3">Total</td>
                    <td className="px-3 py-3">{expenses.length}</td>
                    <td className="whitespace-nowrap px-3 py-3">{money(totalExpense)}</td>
                    <td className="px-3 py-3">100%</td>
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
        <>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-blue-50">
              <tr>
                {["Date", "Category", "Description", "Payment Type", "Amount", "Campus", "Status", "Action"].map((h) => (
                  <th key={h} className="px-3 py-2.5 font-semibold text-navy">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={8} className="p-5 text-center text-slate-700">Loading...</td></tr>}
              {!loading && pageRows.length === 0 && <tr><td colSpan={8} className="p-5 text-center text-slate-700">No records found for these options.</td></tr>}
              {pageRows.map((e) => (
                <tr key={e.id} className="border-b border-slate-100">
                  <td className="whitespace-nowrap px-3 py-3 text-navy">{fmtDate(e.entry_date)}</td>
                  <td className="px-3 py-3 text-navy">{e.category || "-"}</td>
                  <td className="px-3 py-3 text-navy">{e.description}</td>
                  <td className="px-3 py-3">
                    <span className={"rounded-lg px-3 py-1 font-medium " + (e.type === "Income" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600")}>{e.type}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-navy">{money(e.amount)}</td>
                  <td className="px-3 py-3 text-navy">{e.campus || "-"}</td>
                  <td className="px-3 py-3"><span className="rounded-lg bg-emerald-100 px-3 py-1 font-medium text-emerald-700">Active</span></td>
                  <td className="px-3 py-3">
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        title={canEdit(e) ? "Edit" : lockMessage(e, "edit")}
                        onClick={() => openEdit(e)}
                        className={"grid size-8 place-items-center rounded-lg bg-blue-100 text-brand " + (canEdit(e) ? "hover:bg-blue-200" : "opacity-40")}
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        title={canEdit(e) ? "Delete" : lockMessage(e, "delete")}
                        onClick={() => deleteEntry(e)}
                        className={"grid size-8 place-items-center rounded-lg bg-red-100 text-red-600 " + (canEdit(e) ? "hover:bg-red-200" : "opacity-40")}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-slate-700">
          <span>
            Showing {records.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1} to {Math.min(currentPage * PAGE_SIZE, records.length)} of {records.length} entries
          </span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-40">‹</button>
            {pageList(totalPages, currentPage).map((p, i) =>
              p === "..." ? (
                <span key={"d" + i} className="px-1">...</span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p as number)}
                  className={"rounded-lg border px-2.5 py-1 " + (p === currentPage ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-navy")}
                >
                  {p}
                </button>
              )
            )}
            <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-40">›</button>
          </div>
        </div>
        </>
        )}
      </section>

      {/* Edit entry */}
      {editOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center">
              <h3 className="mr-auto text-sm font-semibold text-navy">Edit Entry</h3>
              <button type="button" onClick={() => setEditOpen(false)} aria-label="Close"><X className="size-5 text-slate-700" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-navy">Date *</label>
                <input type="date" className={field} value={form.entry_date} onChange={(e) => setForm({ ...form, entry_date: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block font-medium text-navy">Campus *</label>
                <select className={field} value={seeAll ? form.campus : myCampus} onChange={(e) => setForm({ ...form, campus: e.target.value })} disabled={!seeAll}>
                  {seeAll && <option value="">Select campus</option>}
                  {(seeAll ? campusList : campusList.filter((c) => sameText(c.name, myCampus))).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-navy">Description *</label>
                <input className={field} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block font-medium text-navy">Type *</label>
                <select className={field} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as "Income" | "Expense", category: "" })}>
                  <option value="Income">Income</option>
                  <option value="Expense">Expense</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-navy">Category</label>
                <select className={field} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  <option value="">No category</option>
                  {formCategories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-navy">Amount (Rs) *</label>
                <input type="number" min="0" className={field} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setEditOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
              <button type="button" onClick={saveEntry} disabled={busy} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">{busy ? "Saving..." : "Save Changes"}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}