"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import {
  Bell,
  LayoutList,
  Plus,
  Search,
  Pencil,
  Trash2,
  Smile,
  ToggleLeft,
  RotateCcw,
  Save,
  ArrowLeft,
} from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import Link from "next/link";

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full text-xs outline-none placeholder:text-slate-400 bg-transparent";
const card = "rounded-xl bg-white p-4 shadow-sm";

interface Category {
  id: string;
  name: string;
  icon: string | null;
  status: string | null;
  description: string | null;
}

const emptyForm = { name: "", icon: "", status: "Active", description: "" };

export default function ExpenseCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function loadCategories() {
    const { data, error } = await supabase
      .from("ledger_categories")
      .select("*")
      .eq("type", "Expense")
      .order("name", { ascending: true });
    if (error) console.log(error);
    else setCategories((data || []) as Category[]);
  }

  useEffect(() => {
    loadCategories();
  }, []);

  function update(key: keyof typeof form, value: string) {
    setForm({ ...form, [key]: value });
  }

  function startNew() {
    setEditingId(null);
    setForm(emptyForm);
  }

  function startEdit(c: Category) {
    setEditingId(c.id);
    setForm({ name: c.name, icon: c.icon || "", status: c.status || "Active", description: c.description || "" });
  }

  async function handleSave() {
    const name = form.name.trim();
    if (!name) {
      alert("Category Name is required.");
      return;
    }
    if (categories.some((c) => c.id !== editingId && c.name.trim().toLowerCase() === name.toLowerCase())) {
      alert("This category already exists.");
      return;
    }
    setSaving(true);
    const payload = { name, icon: form.icon, status: form.status, description: form.description };
    const { error } = editingId
      ? await supabase.from("ledger_categories").update(payload).eq("id", editingId)
      : await supabase.from("ledger_categories").insert({ ...payload, type: "Expense" });
    setSaving(false);
    if (error) {
      alert("Could not save: " + error.message);
      return;
    }
    startNew();
    loadCategories();
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this category? Old expenses keep their category name.")) return;
    const { error } = await supabase.from("ledger_categories").delete().eq("id", id);
    if (error) {
      alert("Could not delete: " + error.message);
      return;
    }
    if (editingId === id) startNew();
    loadCategories();
  }

  const filtered = categories.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <main className="flex flex-col gap-3 p-4">
      {/* Top bar */}
      <header className="flex h-12 items-center gap-4">
        <input className={field + " flex-1 py-3"} placeholder="Search anything..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <Bell className="size-5 text-navy" />
        <div className="flex items-center gap-2">
          <div className="grid size-10 place-items-center rounded-full bg-navy text-white">A</div>
          <div className="leading-tight">
            <b className="text-sm">Admin</b>
            <small className="block text-xs text-slate-700">Administrator</small>
          </div>
        </div>
      </header>

      {/* Title */}
      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-navy text-white">
            <LayoutList className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-navy">Expense Categories</h1>
            <p className="text-xs text-slate-700">Manage and organize expense categories for better tracking and reporting.</p>
          </div>
        </div>
        <Link href="/ledger" className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-navy">
          <ArrowLeft className="size-4" /> Back to Ledger
        </Link>
      </section>

      <section className="grid grid-cols-[1.6fr_1fr] gap-3">
        {/* Left: list */}
        <div className={card}>
          <div className="mb-3 flex items-center gap-2">
            <h3 className="mr-auto text-sm font-semibold text-navy">Categories List</h3>
            <button type="button" onClick={startNew} className="flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs text-white">
              <Plus className="size-3.5" /> Add Category
            </button>
          </div>
          <div className={field + " mb-3"}>
            <Search className="size-3.5 text-slate-700" />
            <input className={input} placeholder="Search categories..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          <table className="w-full text-left text-xs">
            <thead className="bg-blue-50">
              <tr>
                {["#", "Category Name", "Status", "Actions"].map((h) => (
                  <th key={h} className="p-2 font-semibold text-navy">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={4} className="p-3 text-center text-slate-700">No categories found.</td></tr>
              )}
              {filtered.map((c, i) => (
                <tr key={c.id} className="border-b border-slate-100">
                  <td className="p-2">{i + 1}.</td>
                  <td className="p-2 font-medium text-navy">{c.name}</td>
                  <td className="p-2">
                    <span className={"rounded-full px-2.5 py-0.5 " + ((c.status || "Active") === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>
                      {c.status || "Active"}
                    </span>
                  </td>
                  <td className="p-2">
                    <span className="flex items-center gap-2">
                      <button type="button" onClick={() => startEdit(c)} aria-label="Edit category">
                        <Pencil className="size-4 text-brand" />
                      </button>
                      <button type="button" onClick={() => handleDelete(c.id)} aria-label="Delete category">
                        <Trash2 className="size-4 text-red-500" />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-3 flex items-center justify-between text-xs text-slate-700">
            <span>Showing {filtered.length} of {categories.length} entries</span>
          </div>
        </div>

        {/* Right: add / edit form */}
        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
            <Plus className="size-4" /> {editingId ? "Edit Category" : "Add New Category"}
          </h3>
          <div className="flex flex-col gap-3">
            <div>
              <label className={label}>Category Name *</label>
              <div className={field}><input className={input} placeholder="Enter category name" value={form.name} onChange={(e) => update("name", e.target.value)} /></div>
            </div>
            <div>
              <label className={label}>Select Icon *</label>
              <div className={field}>
                <Smile className="size-3.5 text-slate-700" />
                <select className={input} value={form.icon} onChange={(e) => update("icon", e.target.value)}>
                  <option value="">Choose an icon</option>
                  <option value="wallet">💰 Wallet</option>
                  <option value="bolt">⚡ Utilities</option>
                  <option value="tool">🛠️ Maintenance</option>
                  <option value="book">📚 Books</option>
                  <option value="bus">🚌 Transport</option>
                  <option value="other">📌 Other</option>
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Status *</label>
              <div className={field}>
                <ToggleLeft className="size-3.5 text-emerald-500" />
                <select className={input} value={form.status} onChange={(e) => update("status", e.target.value)}>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Description (Optional)</label>
              <div className="relative">
                <textarea
                  className="h-24 w-full resize-none rounded-lg border border-slate-300 p-2 text-xs outline-none"
                  placeholder="Enter brief description about this category..."
                  maxLength={500}
                  value={form.description}
                  onChange={(e) => update("description", e.target.value)}
                />
                <span className="absolute bottom-2 right-2 text-[0.6rem] text-slate-700">{form.description.length}/500</span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={startNew} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              <RotateCcw className="size-4" /> Reset
            </button>
            <button type="button" onClick={handleSave} disabled={saving} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs text-white disabled:opacity-60">
              <Save className="size-4" /> {saving ? "Saving..." : editingId ? "Update Category" : "Save Category"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}