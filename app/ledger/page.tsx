"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, useRef, ReactNode } from "react";
import Link from "next/link";
import {
  Bell,
  Building2,
  Calendar,
  Wallet,
  Receipt,
  Scale,
  Plus,
  Tag,
  BarChart3,
  Zap,
  Search,
  Pencil,
  Trash2,
  X,
  Download,
  Upload,
} from "lucide-react";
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
}

interface Category {
  id: string;
  name: string;
  type: "Income" | "Expense";
}

const card = "rounded-xl bg-white p-3 shadow-sm";
const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const btn = "flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-brand hover:bg-blue-50";
const typePill: Record<string, string> = {
  Income: "bg-emerald-100 text-emerald-700",
  Expense: "bg-red-100 text-red-600",
};
const breakdownColors = ["#12c47a", "#1a8cff", "#f5a623", "#9b4dff", "#ec4899", "#64748b", "#14b8a6", "#ef4444"];
const PAGE_SIZE = 10;

const quick = [
  { name: "Add", note: "Record a new expense", icon: Plus, bg: "bg-brand", href: "/ledger/new" },
  { name: "Expense Categories", note: "Manage categories", icon: Tag, bg: "bg-pinky", href: "/ledger/categories" },
  { name: "Reports", note: "Expense reports", icon: BarChart3, bg: "bg-violet-600", href: "/ledger/reports" },
];

// ---------- helpers ----------
function toISO(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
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
function change(cur: number, prev: number): number | null {
  if (prev === 0) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}

// Reads a CSV text (handles quoted values that contain commas)
function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

// Accepts 2025-09-30 or 30-09-2025 / 30/09/2025 and returns 2025-09-30
function normDate(v: string): string {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center">
          <h3 className="mr-auto text-sm font-semibold text-navy">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="size-5 text-muted" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function Ledger() {
  const recordsRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [entries, setEntries] = useState<Entry[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const today = new Date();
    // who is logged in: the admin sees every campus, a campus user sees only their own campus
  const { profile, isAdmin, campus: myCampus } = useProfile();
  const [campusSel, setCampusSel] = useState("");
  const campus = isAdmin ? campusSel : myCampus;
  const setCampus = (v: string) => {
    if (isAdmin) setCampusSel(v);
  };
  const [from, setFrom] = useState(toISO(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(toISO(new Date(today.getFullYear(), today.getMonth() + 1, 0)));
  const [fCategory, setFCategory] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    id: "",
    entry_date: toISO(today),
    campus: "",
    description: "",
    type: "Income" as "Income" | "Expense",
    category: "",
    amount: "",
  });

    async function loadData() {
    // wait until we know who is logged in
    if (!isAdmin && !myCampus) return;
    setLoading(true);
    let eq = supabase.from("ledger_entries").select("*").order("entry_date", { ascending: true }).order("created_at", { ascending: true });
    // a campus user only receives the entries of their own campus
    if (!isAdmin) eq = eq.ilike("campus", myCampus);
    const [e, c] = await Promise.all([eq, supabase.from("ledger_categories").select("*").order("name", { ascending: true })]);
    if (e.error) console.log(e.error);
    else
      setEntries(
        ((e.data || []) as any[])
          .filter((r) => isAdmin || sameText(r.campus, myCampus))
          .map((r) => ({ ...r, amount: Number(r.amount) })) as Entry[]
      );
    if (c.error) console.log(c.error);
    else setCategories((c.data || []) as Category[]);
    setLoading(false);
  }

    useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, myCampus]);

  useEffect(() => {
    setPage(1);
  }, [campus, from, to, fCategory, search]);

  // ---------- Data for the selected campus ----------
  const campusEntries = entries.filter((e) => !campus || sameText(e.campus, campus));

  // Running balance (all time, oldest first) for the selected campus
  const balanceById = new Map<string, number>();
  {
    let bal = 0;
    for (const e of campusEntries) {
      bal += e.type === "Income" ? e.amount : -e.amount;
      balanceById.set(e.id, bal);
    }
  }

  const inRange = campusEntries.filter((e) => e.entry_date >= from && e.entry_date <= to);

  const sum = (list: Entry[], type: "Income" | "Expense") =>
    list.filter((e) => e.type === type).reduce((s, e) => s + e.amount, 0);

  const income = sum(inRange, "Income");
  const expense = sum(inRange, "Expense");
  const net = income - expense;

  // Previous period of the same length
  const len = Math.max(1, daysBetween(from, to) + 1);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(len - 1));
  const prevList = campusEntries.filter((e) => e.entry_date >= prevFrom && e.entry_date <= prevTo);
  const prevIncome = sum(prevList, "Income");
  const prevExpense = sum(prevList, "Expense");
  const prevNet = prevIncome - prevExpense;

  const show = (s: string) => (loading ? "-" : s);

  const stats = [
    { title: "Total Income", value: money(income), ch: change(income, prevIncome), goodWhenUp: true, icon: Wallet, bg: "bg-emerald-100", iconColor: "text-emerald-600" },
    { title: "Total Expenses", value: money(expense), ch: change(expense, prevExpense), goodWhenUp: false, icon: Receipt, bg: "bg-red-100", iconColor: "text-red-500" },
    { title: "Net Balance", value: money(net), ch: change(net, prevNet), goodWhenUp: true, icon: Scale, bg: "bg-blue-100", iconColor: "text-brand" },
  ];

  // ---------- Trend (cumulative income vs expense over the range) ----------
  const dayCount = Math.min(len, 92);
  const days: string[] = Array.from({ length: dayCount }, (_, i) => addDays(from, i));
  const incByDay = new Map<string, number>();
  const expByDay = new Map<string, number>();
  for (const e of inRange) {
    const m = e.type === "Income" ? incByDay : expByDay;
    m.set(e.entry_date, (m.get(e.entry_date) || 0) + e.amount);
  }
  let ci = 0;
  let ce = 0;
  const trend = days.map((d) => {
    ci += incByDay.get(d) || 0;
    ce += expByDay.get(d) || 0;
    return { day: d, income: ci, expense: ce };
  });
  const trendMax = Math.max(1, ...trend.map((t) => Math.max(t.income, t.expense)));
  const pt = (i: number, v: number) => `${trend.length > 1 ? (i / (trend.length - 1)) * 300 : 150},${120 - (v / trendMax) * 110}`;
  const trendLabels = trend.length <= 7
    ? trend
    : Array.from({ length: 7 }, (_, i) => trend[Math.round((i / 6) * (trend.length - 1))]);

  // ---------- Expense breakdown ----------
  const byCategory = new Map<string, number>();
  for (const e of inRange.filter((x) => x.type === "Expense")) {
    const k = e.category || "Uncategorized";
    byCategory.set(k, (byCategory.get(k) || 0) + e.amount);
  }
  const breakdown = Array.from(byCategory.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount], i) => ({
      name,
      amount,
      percent: expense ? (amount / expense) * 100 : 0,
      color: breakdownColors[i % breakdownColors.length],
    }));
  let acc = 0;
  const donutGradient = breakdown.length
    ? "conic-gradient(" +
      breakdown
        .map((b) => {
          const start = acc;
          acc += b.percent;
          return `${b.color} ${start}% ${acc}%`;
        })
        .join(", ") +
      ")"
    : "#e2e8f0";

  // ---------- Monthly overview (6 months ending at the "to" month) ----------
  const endD = parse(to);
  const monthly = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(endD.getFullYear(), endD.getMonth() - (5 - i), 1);
    const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    const list = campusEntries.filter((e) => e.entry_date.startsWith(key));
    return { name: d.toLocaleDateString("en-US", { month: "short" }), income: sum(list, "Income"), expense: sum(list, "Expense") };
  });
  const monthlyMax = Math.max(1, ...monthly.map((m) => Math.max(m.income, m.expense)));

  // ---------- Ledger records (newest first) ----------
  const records = inRange
    .filter((e) => {
      const q = search.trim().toLowerCase();
      return (
        (!fCategory || sameText(e.category, fCategory)) &&
        (!q || [e.description, e.category, e.campus, e.created_by].some((v) => String(v ?? "").toLowerCase().includes(q)))
      );
    })
    .slice()
    .reverse();

  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const recent = campusEntries.slice().reverse().slice(0, 5);

  // ---------- Actions ----------
  function openEdit(e: Entry) {
    setForm({
      id: e.id,
      entry_date: e.entry_date,
      campus: e.campus || "",
      description: e.description,
      type: e.type,
      category: e.category || "",
      amount: String(e.amount),
    });
    setEditOpen(true);
  }

  async function saveEntry() {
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
                campus: isAdmin ? form.campus : myCampus,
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
    if (!confirm(`Delete "${e.description}" (${money(e.amount)})? This cannot be undone.`)) return;
    const { error } = await supabase.from("ledger_entries").delete().eq("id", e.id);
    if (error) return alert("Could not delete: " + error.message);
    loadData();
  }

  function exportCSV(list: Entry[]) {
    if (list.length === 0) return alert("There are no records to export.");
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["Date", "Campus", "Description", "Type", "Category", "Amount", "Balance", "Added By"];
    const lines = list.map((e) =>
      [e.entry_date, e.campus, e.description, e.type, e.category, e.amount, balanceById.get(e.id) ?? "", e.created_by].map(esc).join(",")
    );
    const blob = new Blob(["\uFEFF" + [header.map(esc).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ledger_${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Bulk Upload adds ledger entries from a CSV file.
  // Header must contain: description, type, amount
  // Optional: date (or entry_date), campus, category
  async function handleBulkUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const table = parseCSV(text).filter((r) => r.some((c) => c.trim() !== ""));
    if (table.length < 2) {
      alert("The CSV file needs a header row and at least one data row.");
      return;
    }
    const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
    const idx = (...names: string[]) => {
      for (const n of names) {
        const i = header.indexOf(n);
        if (i >= 0) return i;
      }
      return -1;
    };
    const iDesc = idx("description");
    const iType = idx("type");
    const iAmount = idx("amount");
    const iDate = idx("date", "entry_date");
    const iCampus = idx("campus");
    const iCategory = idx("category");
    if (iDesc < 0 || iType < 0 || iAmount < 0) {
      alert("The header row must contain: description, type, amount (optional: date, campus, category).");
      return;
    }

    const todayISO = toISO(new Date());
    const out: Record<string, any>[] = [];
    const skipped: string[] = [];
    table.slice(1).forEach((cols, n) => {
      const get = (i: number) => (i >= 0 ? (cols[i] ?? "").trim() : "");
      const description = get(iDesc);
      const typeRaw = get(iType).toLowerCase();
      const type = typeRaw === "income" ? "Income" : typeRaw === "expense" ? "Expense" : "";
      const amount = Number(get(iAmount).replace(/,/g, ""));
      const entry_date = get(iDate) ? normDate(get(iDate)) : todayISO;
            const rowCampus = isAdmin ? get(iCampus) || campus : myCampus;
      if (!description) return skipped.push(`Row ${n + 2}: description is missing`);
      if (!type) return skipped.push(`Row ${n + 2}: type must be Income or Expense`);
      if (!amount || amount <= 0) return skipped.push(`Row ${n + 2}: amount must be greater than 0`);
      if (!entry_date) return skipped.push(`Row ${n + 2}: date is not valid`);
      if (!rowCampus) return skipped.push(`Row ${n + 2}: campus is missing (add a campus column or select a campus at the top)`);
      out.push({
        entry_date,
        campus: rowCampus,
        description,
        type,
        category: get(iCategory) || null,
        amount,
      });
    });

    if (out.length === 0) {
      alert("No valid rows found.\n" + skipped.slice(0, 8).join("\n"));
      return;
    }
    const { error } = await supabase.from("ledger_entries").insert(out);
    if (error) {
      alert("Upload failed: " + error.message);
      return;
    }
    alert(`${out.length} entr${out.length === 1 ? "y" : "ies"} uploaded.` + (skipped.length ? `\n${skipped.length} row(s) skipped:\n` + skipped.slice(0, 8).join("\n") : ""));
    loadData();
  }

  function viewAll() {
    setSearch("");
    setFCategory("");
    recordsRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  const formCategories = categories.filter((c) => c.type === form.type);
  if (form.category && !formCategories.some((c) => c.name === form.category)) {
    formCategories.push({ id: "current", name: form.category, type: form.type });
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleBulkUpload} />

      {/* Top bar */}
      <header className="flex h-12 items-center gap-4">
        <div className={field + " flex flex-1 items-center gap-2 py-3"}>
          <Search className="size-4 text-muted" />
          <input
            className="w-full bg-transparent outline-none"
            placeholder="Search description, category, campus..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Bell className="size-5 text-navy" />
        <div className="flex items-center gap-2">
                    <div className="grid size-10 place-items-center rounded-full bg-navy text-white">{(profile?.fullName || "A").trim()[0]?.toUpperCase()}</div>
          <div className="leading-tight">
            <b className="text-sm">{profile?.fullName || "Admin"}</b>
            <small className="block text-xs text-muted">{isAdmin ? "Administrator" : "Campus Staff"}</small>
          </div>
        </div>
      </header>

      {/* Title */}
      <section className="flex items-start justify-between gap-3">
        <h1 className="text-3xl font-bold text-navy">Ledger and Expenses</h1>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <div className={field + " flex items-center gap-1"}>
              <Calendar className="size-4" />
              <input type="date" className="bg-transparent outline-none" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
              <span>-</span>
              <input type="date" className="bg-transparent outline-none" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
            </div>
                        <label className="flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-white">
              <Building2 className="size-4" />
              {isAdmin ? (
                <select className="bg-transparent text-xs font-medium outline-none" value={campusSel} onChange={(e) => setCampusSel(e.target.value)}>
                  <option value="" className="text-black">All Campuses</option>
                  {campuses.map((c) => (
                    <option key={c.name} value={c.name} className="text-black">{c.name}</option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-medium">{myCampus}</span>
              )}
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" className={btn} onClick={() => fileRef.current?.click()}><Upload className="size-4" /> Bulk Upload</button>
            <button type="button" className={btn} onClick={() => exportCSV(records)}><Download className="size-4" /> Export</button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-[2fr_1fr] gap-3">
        {/* Left column */}
        <div className="flex flex-col gap-3">
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            {stats.map((s) => {
              const up = (s.ch ?? 0) >= 0;
              const good = s.goodWhenUp ? up : !up;
              return (
                <div key={s.title} className={card + " flex items-center gap-3"}>
                  <div className={"grid size-12 shrink-0 place-items-center rounded-full " + s.bg}>
                    <s.icon className={"size-5 " + s.iconColor} />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-navy">{s.title}</h4>
                    <div className="text-xl font-bold text-navy">{show(s.value)}</div>
                    <div className="text-[0.65rem]">
                      {s.ch === null || loading ? (
                        <span className="text-muted">No previous period data</span>
                      ) : (
                        <>
                          <span className={"font-semibold " + (good ? "text-emerald-500" : "text-pinky")}>
                            {up ? "↑" : "↓"} {Math.abs(s.ch).toFixed(0)}%
                          </span>{" "}
                          <span className="text-muted">vs previous period</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Trend + donut */}
          <div className="grid grid-cols-[1.6fr_1fr] gap-3">
            <div className={card}>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-navy">Income vs Expenses Trend</h3>
                <div className="flex gap-3 text-[0.65rem]">
                  <span className="flex items-center gap-1"><i className="inline-block size-2 rounded-full bg-emerald-500"></i>Income</span>
                  <span className="flex items-center gap-1"><i className="inline-block size-2 rounded-full bg-orange-400"></i>Expenses</span>
                </div>
              </div>
              {inRange.length === 0 ? (
                <div className="grid h-32 place-items-center text-xs text-muted">No entries in this period.</div>
              ) : (
                <svg viewBox="0 0 300 130" className="w-full">
                  <polyline fill="none" stroke="#12c47a" strokeWidth="2" points={trend.map((t, i) => pt(i, t.income)).join(" ")} />
                  <polyline fill="none" stroke="#f5a623" strokeWidth="2" points={trend.map((t, i) => pt(i, t.expense)).join(" ")} />
                </svg>
              )}
              <div className="flex justify-between text-[0.55rem] text-muted">
                {trendLabels.map((t) => (
                  <span key={t.day}>{parse(t.day).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</span>
                ))}
              </div>
            </div>

            <div className={card}>
              <h3 className="mb-2 text-sm font-semibold text-navy">Expense Breakdown</h3>
              <div className="flex flex-col items-center gap-2">
                <div className="grid size-24 place-items-center rounded-full" style={{ background: donutGradient }}>
                  <span className="grid size-16 place-content-center rounded-full bg-white text-center text-[0.5rem]">
                    Total Expenses
                    <b className="block text-xs">{Math.round(expense).toLocaleString("en-US")}</b>
                  </span>
                </div>
                <ul className="w-full space-y-1 text-[0.6rem]">
                  {breakdown.length === 0 && <li className="text-center text-muted">No expenses in this period.</li>}
                  {breakdown.map((e) => (
                    <li key={e.name} className="flex items-center gap-1.5">
                      <i className="inline-block size-2 rounded-full" style={{ background: e.color }}></i>
                      <span className="flex-1">{e.name}</span>
                      <b>{e.percent.toFixed(0)}%</b>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Ledger records */}
          <div className={card} ref={recordsRef}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h3 className="mr-auto text-sm font-semibold text-navy">Ledger Records ({records.length})</h3>
                            <select className={field} value={campus} onChange={(e) => setCampus(e.target.value)} disabled={!isAdmin}>
                <option value="">All Campuses</option>
                {campuses.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
              <select className={field} value={fCategory} onChange={(e) => setFCategory(e.target.value)}>
                <option value="">All Categories</option>
                {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
              <div className={field + " flex items-center gap-1"}>
                <Search className="size-3.5 text-muted" />
                <input className="w-28 text-xs outline-none" placeholder="Search description..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <button type="button" onClick={() => exportCSV(records)} className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-brand">
                <Download className="size-3.5" /> Export
              </button>
              <Link href="/ledger/new" className="flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs text-white">
                <Plus className="size-3.5" /> Add Entry
              </Link>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-blue-50">
                <tr>
                  {["Date", "Campus", "Description", "Type", "Category", "Amount", "Balance", "Action"].map((h) => (
                    <th key={h} className="p-2 font-semibold text-navy">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={8} className="p-4 text-center text-muted">Loading...</td></tr>}
                {!loading && pageRows.length === 0 && (
                  <tr><td colSpan={8} className="p-4 text-center text-muted">No entries found for this period.</td></tr>
                )}
                {pageRows.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100">
                    <td className="p-2">{fmtDate(e.entry_date)}</td>
                    <td className="p-2">{e.campus || "-"}</td>
                    <td className="p-2">{e.description}</td>
                    <td className="p-2"><span className={"rounded-full px-2.5 py-0.5 " + typePill[e.type]}>{e.type}</span></td>
                    <td className="p-2">{e.category || "-"}</td>
                    <td className="p-2">{money(e.amount)}</td>
                    <td className="p-2">{money(balanceById.get(e.id) ?? 0)}</td>
                    <td className="p-2">
                      <span className="flex items-center gap-2 text-muted">
                        <button type="button" onClick={() => openEdit(e)} aria-label="Edit entry"><Pencil className="size-4" /></button>
                        <button type="button" onClick={() => deleteEntry(e)} aria-label="Delete entry"><Trash2 className="size-4 text-red-500" /></button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-3 flex items-center justify-end gap-1 text-xs text-muted">
              <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-40">‹</button>
              {pageList(totalPages, currentPage).map((p, i) =>
                p === "..." ? (
                  <span key={"d" + i} className="px-1">...</span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p as number)}
                    className={"rounded-md border px-2.5 py-1 " + (p === currentPage ? "border-brand bg-brand text-white" : "border-slate-300 bg-white")}
                  >
                    {p}
                  </button>
                )
              )}
              <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-40">›</button>
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-3">
          <div className={card}>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy">
              <Zap className="size-4" /> Quick Actions
            </h3>
            <div className="flex flex-col gap-2">
              {quick.map((q) => (
                <Link key={q.name} href={q.href} className={"flex items-center gap-3 rounded-lg p-3 text-left text-white " + q.bg}>
                  <q.icon className="size-5 shrink-0" />
                  <div>
                    <b className="block text-xs">{q.name}</b>
                    <small className="text-[0.6rem] opacity-90">{q.note}</small>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className={card}>
            <div className="mb-2 flex items-center">
              <h3 className="mr-auto text-sm font-semibold text-navy">Recent Transactions</h3>
              <button type="button" onClick={viewAll} className="text-xs text-brand">View All →</button>
            </div>
            <div className="flex flex-col">
              {recent.length === 0 && <div className="py-3 text-center text-xs text-muted">No transactions yet.</div>}
              {recent.map((e) => (
                <div key={e.id} className="border-b border-slate-100 py-2 text-xs last:border-0">
                  <div className="flex items-center justify-between">
                    <b className="text-navy">{e.description}</b>
                    <span className={"rounded-full px-2 py-0.5 text-[0.6rem] " + typePill[e.type]}>{e.type}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[0.65rem] text-muted">
                    <span>{fmtDate(e.entry_date)} · {e.campus || "-"} · {e.created_by || "-"}</span>
                    <b className="text-navy">{money(e.amount)}</b>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={card}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-navy">Monthly Overview</h3>
              <Link href="/ledger/reports" className="text-xs text-brand">View Report →</Link>
            </div>
            <div className="flex h-24 items-end justify-around gap-2">
              {monthly.map((m, i) => (
                <div key={m.name + i} className="flex h-full flex-1 flex-col items-end justify-end gap-0.5">
                  <div className="flex h-full w-full items-end gap-0.5">
                    <div className="flex-1 rounded-t bg-emerald-500" style={{ height: Math.max((m.income / monthlyMax) * 100, m.income ? 3 : 0) + "%" }} title={"Income: " + money(m.income)} />
                    <div className="flex-1 rounded-t bg-orange-400" style={{ height: Math.max((m.expense / monthlyMax) * 100, m.expense ? 3 : 0) + "%" }} title={"Expenses: " + money(m.expense)} />
                  </div>
                  <span className="text-[0.55rem] text-muted">{m.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Edit entry (opened by the pencil icon) */}
      {editOpen && (
        <Modal title="Edit Entry" onClose={() => setEditOpen(false)}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-navy">Date *</label>
              <input type="date" className={field + " w-full"} value={form.entry_date} onChange={(e) => setForm({ ...form, entry_date: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Campus *</label>
              <select className={field + " w-full"} value={form.campus} onChange={(e) => setForm({ ...form, campus: e.target.value })} disabled={!isAdmin}>
                <option value="">Select campus</option>
                {campuses.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Description *</label>
              <input className={field + " w-full"} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Type *</label>
              <select className={field + " w-full"} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as "Income" | "Expense", category: "" })}>
                <option value="Income">Income</option>
                <option value="Expense">Expense</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Category</label>
              <select className={field + " w-full"} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="">No category</option>
                {formCategories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Amount (Rs) *</label>
              <input type="number" min="0" className={field + " w-full"} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setEditOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
            <button type="button" onClick={saveEntry} disabled={busy} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">
              {busy ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}