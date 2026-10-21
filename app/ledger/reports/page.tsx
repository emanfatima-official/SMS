"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, ReactNode } from "react";
import Link from "next/link";
import {
  Bell,
  ArrowLeft,
  FileText,
  Calendar,
  Building2,
  Tag,
  CreditCard,
  Wallet,
  Layers,
  TrendingUp,
  Search,
  Download,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { campuses } from "@/components/campusData";
import { useProfile } from "@/components/profileContext";

const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const card = "rounded-xl bg-white p-3 shadow-sm";
const PAGE_SIZE = 10;

interface Expense {
  id: string;
  entry_date: string;
  category: string | null;
  description: string;
  payment_type: string | null;
  amount: number;
  campus: string | null;
}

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

export default function ExpenseReport() {
  const today = new Date();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [from, setFrom] = useState(toISO(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(toISO(new Date(today.getFullYear(), today.getMonth() + 1, 0)));
    // who is logged in: the admin sees every campus, a campus user sees only their own campus
  const { profile, isAdmin, campus: myCampus } = useProfile();
  const [campusSel, setCampusSel] = useState("");
  const campus = isAdmin ? campusSel : myCampus;
  const setCampus = (v: string) => {
    if (isAdmin) setCampusSel(v);
  };
  const [category, setCategory] = useState("");
  const [payment, setPayment] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState({ entry_date: "", campus: "", category: "", description: "", payment_type: "", amount: "" });
  const [busy, setBusy] = useState(false);

    async function load() {
    // wait until we know who is logged in
    if (!isAdmin && !myCampus) return;
    setLoading(true);
    let eq = supabase
      .from("ledger_entries")
      .select("*")
      .eq("type", "Expense")
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false });
    // a campus user only receives the expenses of their own campus
    if (!isAdmin) eq = eq.ilike("campus", myCampus);
    const [e, c] = await Promise.all([eq, supabase.from("ledger_categories").select("name").eq("type", "Expense")]);
    if (e.error) console.log(e.error);
    else
      setExpenses(
        ((e.data || []) as any[])
          .filter((r) => isAdmin || sameText(r.campus, myCampus))
          .map((r) => ({ ...r, amount: Number(r.amount) }))
      );
    if (!c.error) setCategories((c.data || []).map((x: any) => x.name));
    setLoading(false);
  }

    useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, myCampus]);

  useEffect(() => {
    setPage(1);
  }, [from, to, campus, category, payment, search]);

  const matchesFilters = (e: Expense) =>
    (!campus || sameText(e.campus, campus)) && (!category || sameText(e.category, category)) && (!payment || sameText(e.payment_type, payment));

  const inRange = expenses.filter((e) => e.entry_date >= from && e.entry_date <= to && matchesFilters(e));

  const q = search.trim().toLowerCase();
  const filtered = inRange.filter(
    (e) => !q || [e.description, e.category, e.campus, e.payment_type].some((v) => String(v ?? "").toLowerCase().includes(q))
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  // ---------- Stats ----------
  const total = inRange.reduce((s, e) => s + e.amount, 0);
  const len = Math.max(1, daysBetween(from, to) + 1);
  const months = Math.max(1, len / 30.4);
  const average = total / months;

  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(len - 1));
  const prevTotal = expenses.filter((e) => e.entry_date >= prevFrom && e.entry_date <= prevTo && matchesFilters(e)).reduce((s, e) => s + e.amount, 0);
  const change = prevTotal ? ((total - prevTotal) / prevTotal) * 100 : null;

  const byCategory = new Map<string, number>();
  inRange.forEach((e) => {
    const k = e.category || "Uncategorized";
    byCategory.set(k, (byCategory.get(k) || 0) + e.amount);
  });
  const highest = Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1])[0];
  const highestPercent = highest && total ? Math.round((highest[1] / total) * 100) : 0;

  const categoryOptions = Array.from(new Set([...categories, ...expenses.map((e) => e.category || "").filter(Boolean)])).sort();

  const stats = [
    { title: "Total Expenses", value: money(total), showChange: true, icon: Wallet, bg: "bg-emerald-100", iconColor: "text-emerald-600" },
    { title: "Average Monthly Expense", value: money(average), note: "for the selected dates", icon: Calendar, bg: "bg-blue-100", iconColor: "text-brand" },
    { title: "Total Categories", value: String(byCategory.size), note: "used in this period", icon: Layers, bg: "bg-violet-100", iconColor: "text-violet-600" },
    { title: "Highest Expense Category", value: highest ? highest[0] : "-", note: highest ? `${money(highest[1])} (${highestPercent}%)` : "", icon: TrendingUp, bg: "bg-cyan-100", iconColor: "text-cyan-600" },
  ];

  // ---------- Actions ----------
  function openEdit(e: Expense) {
    setEditing(e);
    setForm({
      entry_date: e.entry_date,
      campus: e.campus || "",
      category: e.category || "",
      description: e.description,
      payment_type: e.payment_type || "",
      amount: String(e.amount),
    });
  }

  async function saveEdit() {
    if (!editing) return;
    const amount = Number(form.amount);
    if (!form.description.trim() || !form.entry_date || !form.campus) return alert("Date, Campus and Description are required.");
    if (!amount || amount <= 0) return alert("Please enter an amount greater than 0.");
    setBusy(true);
    const { error } = await supabase
      .from("ledger_entries")
      .update({
        entry_date: form.entry_date,
                campus: isAdmin ? form.campus : myCampus,
        category: form.category || null,
        description: form.description.trim(),
        payment_type: form.payment_type || null,
        amount,
      })
      .eq("id", editing.id);
    setBusy(false);
    if (error) return alert("Could not save: " + error.message);
    setEditing(null);
    load();
  }

  async function deleteExpense(e: Expense) {
    if (!confirm(`Delete "${e.description}" (${money(e.amount)})? This cannot be undone.`)) return;
    const { error } = await supabase.from("ledger_entries").delete().eq("id", e.id);
    if (error) return alert("Could not delete: " + error.message);
    load();
  }

  function exportCSV() {
    if (filtered.length === 0) return alert("There are no records to export.");
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["Date", "Category", "Description", "Payment Type", "Amount", "Campus"];
    const lines = filtered.map((e) => [e.entry_date, e.category, e.description, e.payment_type, e.amount, e.campus].map(esc).join(","));
    const blob = new Blob([[header.map(esc).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expenses_${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      {/* Top bar */}
      <header className="flex h-12 items-center gap-4">
        <input className={field + " flex-1 py-3"} placeholder="Search anything..." value={search} onChange={(e) => setSearch(e.target.value)} />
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
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-navy text-white">
            <FileText className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-navy">Expense Report</h1>
            <p className="text-xs text-muted">View and analyze your school&apos;s expense data with detailed reports and summaries.</p>
          </div>
        </div>
        <Link href="/ledger" className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-navy">
          <ArrowLeft className="size-4" /> Back to Ledger
        </Link>
      </section>

      {/* Filters */}
      <section className="grid grid-cols-4 gap-2">
        <div>
          <label className="mb-1 block text-[0.65rem] text-muted">Date Range</label>
          <div className={field + " flex items-center gap-1 bg-white"}>
            <Calendar className="size-3.5 text-muted" />
            <input type="date" className="w-full bg-transparent outline-none" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            <span>-</span>
            <input type="date" className="w-full bg-transparent outline-none" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[0.65rem] text-muted">Campus</label>
          <div className={field + " flex items-center gap-1"}>
            <Building2 className="size-3.5 text-muted" />
                        <select className="w-full bg-transparent outline-none" value={campus} onChange={(e) => setCampus(e.target.value)} disabled={!isAdmin}>
              <option value="">All Campuses</option>
              {campuses.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[0.65rem] text-muted">Category</label>
          <div className={field + " flex items-center gap-1"}>
            <Tag className="size-3.5 text-muted" />
            <select className="w-full bg-transparent outline-none" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All Categories</option>
              {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[0.65rem] text-muted">Payment Type</label>
          <div className={field + " flex items-center gap-1"}>
            <CreditCard className="size-3.5 text-muted" />
            <select className="w-full bg-transparent outline-none" value={payment} onChange={(e) => setPayment(e.target.value)}>
              <option value="">All Payment Types</option>
              {["Cash", "Bank Transfer", "Cheque", "Card"].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="grid grid-cols-4 gap-3">
        {stats.map((s) => (
          <div key={s.title} className={card + " flex items-center gap-3"}>
            <div className={"grid size-12 shrink-0 place-items-center rounded-full " + s.bg}>
              <s.icon className={"size-5 " + s.iconColor} />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-navy">{s.title}</h4>
              <div className="text-lg font-bold text-navy">{loading ? "-" : s.value}</div>
              {s.showChange &&
                (change === null ? (
                  <span className="text-[0.65rem] text-muted">No previous period data</span>
                ) : (
                  <span className="text-[0.65rem]">
                    <span className={"font-semibold " + (change <= 0 ? "text-emerald-500" : "text-pinky")}>
                      {change >= 0 ? "↑" : "↓"} {Math.abs(change).toFixed(0)}%
                    </span>{" "}
                    <span className="text-muted">vs previous period</span>
                  </span>
                ))}
              {s.note && <span className="text-[0.65rem] text-muted">{s.note}</span>}
            </div>
          </div>
        ))}
      </section>

      {/* Expense records */}
      <section className={card}>
        <div className="mb-2 flex items-center gap-2">
          <h3 className="mr-auto text-sm font-semibold text-navy">Expense Records ({filtered.length})</h3>
          <div className={field + " flex items-center gap-1"}>
            <Search className="size-3.5 text-muted" />
            <input className="w-40 text-xs outline-none" placeholder="Search description..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button type="button" onClick={exportCSV} className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-navy">
            <Download className="size-3.5" /> Export
          </button>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="bg-blue-50">
            <tr>
              {["Date", "Category", "Description", "Payment Type", "Amount", "Campus", "Status", "Action"].map((h) => (
                <th key={h} className="p-2 font-semibold text-navy">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} className="p-3 text-center text-muted">Loading...</td></tr>}
            {!loading && pageRows.length === 0 && (
              <tr><td colSpan={8} className="p-3 text-center text-muted">No expenses found for these filters.</td></tr>
            )}
            {pageRows.map((e) => (
              <tr key={e.id} className="border-b border-slate-100">
                <td className="p-2">{fmtDate(e.entry_date)}</td>
                <td className="p-2">{e.category || "-"}</td>
                <td className="p-2">{e.description}</td>
                <td className="p-2">{e.payment_type || "-"}</td>
                <td className="p-2">{money(e.amount)}</td>
                <td className="p-2">{e.campus || "-"}</td>
                <td className="p-2"><span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-700">Paid</span></td>
                <td className="p-2">
                  <span className="flex items-center gap-2 text-muted">
                    <button type="button" onClick={() => openEdit(e)} aria-label="Edit expense"><Pencil className="size-4" /></button>
                    <button type="button" onClick={() => deleteExpense(e)} aria-label="Delete expense"><Trash2 className="size-4 text-red-500" /></button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span>Showing {pageRows.length} of {filtered.length} entries</span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-40">‹</button>
            <span className="px-2">Page {currentPage} of {totalPages}</span>
            <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-40">›</button>
          </div>
        </div>
      </section>

      {/* Edit expense */}
      {editing && (
        <Modal title="Edit Expense" onClose={() => setEditing(null)}>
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
            <div>
              <label className="mb-1 block font-medium text-navy">Category</label>
              <select className={field + " w-full"} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="">No category</option>
                {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Payment Type</label>
              <select className={field + " w-full"} value={form.payment_type} onChange={(e) => setForm({ ...form, payment_type: e.target.value })}>
                <option value="">Select payment type</option>
                {["Cash", "Bank Transfer", "Cheque", "Card"].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Description *</label>
              <input className={field + " w-full"} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-navy">Amount (Rs) *</label>
              <input type="number" min="0" className={field + " w-full"} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
            <button type="button" onClick={saveEdit} disabled={busy} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">
              {busy ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}