"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, UserPlus, Lock, CheckCircle2, Wand2 } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { campuses as allCampuses } from "@/components/campusData";
import { useProfile } from "@/components/profileContext";

// remove any "All Campuses" entry from campusData
const campuses = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full bg-transparent text-xs outline-none placeholder:text-slate-400";
const card = "rounded-xl bg-white p-4 shadow-sm";

const emptyForm = { fullName: "", email: "", password: "", role: "campus", campus: "" };

// a random password without look-alike letters (no 0/O, 1/l/I)
function makePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export default function AddNewUser() {
  const { isAdmin } = useProfile();

  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // after a user is created, their login details are shown once so the owner can hand them over
  const [done, setDone] = useState<null | { name: string; email: string; password: string; role: string; campus: string }>(null);

  function set(key: keyof typeof emptyForm, value: string) {
    setForm({ ...form, [key]: value });
  }

  // only the owner can open this page
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can add users.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  async function submit() {
    setError("");
    if (!form.fullName.trim()) return setError("Full name is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError("Please enter a valid email.");
    if (form.password.length < 8) return setError("The password must be at least 8 characters.");
    if (form.role === "campus" && !form.campus) return setError("Please select a campus for a Campus Staff user.");

    setBusy(true);
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    if (!token) {
      setBusy(false);
      return setError("Your login has expired. Please log in again.");
    }

    let res: Response;
    try {
      res = await fetch("/api/admin/create-user", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(form),
      });
    } catch {
      setBusy(false);
      return setError("Could not reach the server. Please try again.");
    }
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(json.error || "Could not create the user.");

    setDone({ name: form.fullName.trim(), email: form.email.trim().toLowerCase(), password: form.password, role: form.role, campus: form.campus });
    setForm(emptyForm);
  }

  // ---------- after the user was created ----------
  if (done) {
    return (
      <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
        <section className={card + " mx-auto w-full max-w-xl"}>
          <div className="flex items-center gap-3 text-emerald-700">
            <CheckCircle2 className="size-8 shrink-0" />
            <div>
              <h1 className="text-lg font-bold">User created</h1>
              <p className="text-xs text-slate-700">Give these login details to {done.name}. The password is shown only now, so note it down.</p>
            </div>
          </div>

          <table className="mt-4 w-full text-xs text-navy">
            <tbody>
              {[
                ["Name", done.name],
                ["Email", done.email],
                ["Password", done.password],
                ["Role", done.role === "admin" ? "Administrator" : "Campus Staff"],
                ["Campus", done.role === "admin" ? "All Campuses" : done.campus],
              ].map(([k, v]) => (
                <tr key={k} className="border-b border-slate-100">
                  <td className="w-28 p-2 text-slate-700">{k}</td>
                  <td className="p-2 font-semibold">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setDone(null)} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              <UserPlus className="size-4" /> Add Another User
            </button>
            <Link href="/settings/users" className="rounded-lg bg-brand px-5 py-2 text-xs text-white">Go to User List</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      <Link href="/settings/users" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to User List
      </Link>

      <section className="flex items-center gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy text-white"><UserPlus className="size-6" /></div>
        <div>
          <h1 className="text-2xl font-bold text-navy">Add New User</h1>
          <p className="text-xs text-slate-700">Create a login for a new campus staff member or administrator.</p>
        </div>
      </section>

      <section className={card + " w-full max-w-xl"}>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className={label}>Full Name *</label>
            <div className={field}><input className={input} placeholder="e.g. Abbas Park Staff" value={form.fullName} onChange={(e) => set("fullName", e.target.value)} /></div>
          </div>

          <div className="col-span-2">
            <label className={label}>Email *</label>
            <div className={field}><input className={input} type="email" placeholder="name@mmhs.school" value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
          </div>

          <div className="col-span-2">
            <label className={label}>Password * (at least 8 characters)</label>
            <div className="flex gap-2">
              <div className={field}><input className={input + " font-mono"} placeholder="Type a password or generate one" value={form.password} onChange={(e) => set("password", e.target.value)} /></div>
              <button type="button" onClick={() => set("password", makePassword())} className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-brand">
                <Wand2 className="size-3.5" /> Generate
              </button>
            </div>
          </div>

          <div>
            <label className={label}>Role *</label>
            <div className={field}>
              <select className={input} value={form.role} onChange={(e) => set("role", e.target.value)}>
                <option value="campus">Campus Staff</option>
                <option value="admin">Administrator</option>
              </select>
            </div>
          </div>

          <div>
            <label className={label}>Campus {form.role === "campus" ? "*" : ""}</label>
            <div className={field + (form.role === "admin" ? " bg-slate-50" : "")}>
              <select className={input} value={form.role === "admin" ? "" : form.campus} disabled={form.role === "admin"} onChange={(e) => set("campus", e.target.value)}>
                <option value="">{form.role === "admin" ? "All Campuses" : "Select campus"}</option>
                {campuses.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          </div>
        </div>

        {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        <div className="mt-4 flex justify-end">
          <button type="button" onClick={submit} disabled={busy} className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-xs text-white disabled:opacity-60">
            <UserPlus className="size-4" /> {busy ? "Creating..." : "Create User"}
          </button>
        </div>
      </section>
    </main>
  );
}
