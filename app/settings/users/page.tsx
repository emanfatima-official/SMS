"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Users, Search, Lock, Pencil, X, UserPlus } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { campuses as allCampuses } from "@/components/campusData";
import { useProfile } from "@/components/profileContext";

// remove any "All Campuses" entry from campusData
const campuses = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));

const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none";
const card = "rounded-xl bg-white p-4 shadow-sm";

interface Row {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  role_id: string | null;
  campus: string | null;
  active: boolean | null;
  created_at: string | null;
}
interface RoleItem {
  id: string;
  name: string;
}

export default function UserList() {
  const { profile, isAdmin } = useProfile();

  const [rows, setRows] = useState<Row[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [campusFilter, setCampusFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // the user that is being edited
  const [editing, setEditing] = useState<Row | null>(null);
  const [editType, setEditType] = useState("campus"); // "admin" or "campus" (staff)
  const [editRoleId, setEditRoleId] = useState("");
  const [editCampus, setEditCampus] = useState("");
  const [busy, setBusy] = useState(false);

  // a staff member without a role works as Campus Staff
  const defaultRoleId = roles.find((r) => r.name === "Campus Staff")?.id || "";

  async function load() {
    setLoading(true);
    const [p, r] = await Promise.all([
      supabase.from("profiles").select("id,full_name,email,role,role_id,campus,active,created_at").order("created_at", { ascending: true }),
      supabase.from("roles").select("id,name").order("created_at", { ascending: true }),
    ]);
    if (p.error) setError("Could not load the users: " + p.error.message);
    else if (r.error) setError("Could not load the roles: " + r.error.message);
    else {
      setError("");
      setRows((p.data || []) as Row[]);
      setRoles((r.data || []) as RoleItem[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  // only the owner can open this page
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can open the User List.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  // the name of the role of a person, as shown in the table
  const roleName = (r: Row) => (r.role === "admin" ? "Administrator" : roles.find((x) => x.id === (r.role_id || defaultRoleId))?.name || "Campus Staff");

  const text = q.trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (text && !(String(r.full_name ?? "") + " " + String(r.email ?? "")).toLowerCase().includes(text)) return false;
    if (roleFilter === "admin" && r.role !== "admin") return false;
    if (roleFilter && roleFilter !== "admin" && (r.role === "admin" || (r.role_id || defaultRoleId) !== roleFilter)) return false;
    if (campusFilter && (r.campus ?? "") !== campusFilter) return false;
    if (statusFilter === "active" && r.active === false) return false;
    if (statusFilter === "inactive" && r.active !== false) return false;
    return true;
  });

  const total = rows.length;
  const adminCount = rows.filter((r) => r.role === "admin").length;
  const staffCount = total - adminCount;
  const inactiveCount = rows.filter((r) => r.active === false).length;

  async function toggleActive(r: Row) {
    if (r.id === profile?.id) {
      alert("You cannot deactivate your own account.");
      return;
    }
    const makeActive = r.active === false;
    const name = r.full_name || r.email || "this user";
    if (!confirm(makeActive ? `Activate ${name}?` : `Deactivate ${name}? They will not be able to use the system until you activate them again.`)) return;
    const { data, error } = await supabase.from("profiles").update({ active: makeActive }).eq("id", r.id).select("id");
    if (error) return alert("Could not change the status: " + error.message);
    if (!data || data.length === 0) return alert("The status was not changed. Please check the access rules in Supabase.");
    load();
  }

  function openEdit(r: Row) {
    setEditing(r);
    setEditType(r.role === "admin" ? "admin" : "campus");
    setEditRoleId(r.role_id || defaultRoleId);
    setEditCampus(r.campus ?? "");
  }

  async function saveEdit() {
    if (!editing) return;
    if (editing.id === profile?.id && editType !== "admin") {
      alert("You cannot remove your own administrator role.");
      return;
    }
    if (editType === "campus" && !editCampus) {
      alert("Please select a campus for a staff user.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase
      .from("profiles")
      .update({
        role: editType,
        campus: editType === "admin" ? null : editCampus,
        role_id: editType === "admin" ? null : editRoleId || defaultRoleId || null,
      })
      .eq("id", editing.id)
      .select("id");
    setBusy(false);
    if (error) return alert("Could not save: " + error.message);
    if (!data || data.length === 0) return alert("Nothing was saved. Please check the access rules in Supabase.");
    setEditing(null);
    load();
  }

  const stat = (lbl: string, value: number, color: string) => (
    <div className={card + " flex items-center gap-3"}>
      <span className={"grid size-11 place-items-center rounded-full " + color}><Users className="size-5" /></span>
      <div>
        <div className="text-[0.7rem] text-slate-700">{lbl}</div>
        <div className="text-2xl font-bold text-navy">{loading ? "-" : value}</div>
      </div>
    </div>
  );

  return (
    <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Settings
      </Link>

      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy text-white"><Users className="size-6" /></div>
          <div>
            <h1 className="text-2xl font-bold text-navy">User List</h1>
            <p className="text-xs text-slate-700">All the people who can log in to the system. Only the owner can see and change this page.</p>
          </div>
        </div>
        <Link href="/settings/users/new" className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-medium text-white">
          <UserPlus className="size-4" /> Add New User
        </Link>
      </section>

      <section className="grid grid-cols-4 gap-3">
        {stat("Total Users", total, "bg-sky-100 text-blue-600")}
        {stat("Administrators", adminCount, "bg-violet-100 text-violet-600")}
        {stat("Staff", staffCount, "bg-emerald-100 text-emerald-600")}
        {stat("Inactive", inactiveCount, "bg-red-100 text-red-500")}
      </section>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      <section className={card}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className={field + " flex min-w-56 flex-1 items-center gap-2"}>
            <Search className="size-3.5 text-slate-700" />
            <input className="w-full bg-transparent outline-none" placeholder="Search by name or email..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className={field} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">All Roles</option>
            <option value="admin">Administrator</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select className={field} value={campusFilter} onChange={(e) => setCampusFilter(e.target.value)}>
            <option value="">All Campuses</option>
            {campuses.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          <select className={field} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="bg-blue-50">
            <tr>
              {["Name", "Email", "Role", "Campus", "Status", "Actions"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={6} className="p-4 text-center text-slate-700">Loading...</td></tr>}
            {!loading && shown.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-slate-700">No users found.</td></tr>}
            {shown.map((r) => {
              const inactive = r.active === false;
              const me = r.id === profile?.id;
              return (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="p-2">
                    <div className="flex items-center gap-2">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-navy text-[0.7rem] text-white">{(r.full_name || r.email || "?").trim()[0]?.toUpperCase()}</span>
                      <b className="text-navy">{r.full_name || "-"}{me && <span className="ml-1 font-normal text-slate-700">(you)</span>}</b>
                    </div>
                  </td>
                  <td className="p-2 text-slate-700">{r.email || "-"}</td>
                  <td className="p-2">
                    <span className={"rounded-full px-2.5 py-0.5 " + (r.role === "admin" ? "bg-violet-100 text-violet-700" : "bg-blue-100 text-brand")}>{roleName(r)}</span>
                  </td>
                  <td className="p-2">{r.role === "admin" ? "All Campuses" : r.campus || "-"}</td>
                  <td className="p-2">
                    <span className={"rounded-full px-2.5 py-0.5 " + (inactive ? "bg-red-100 text-red-600" : "bg-emerald-100 text-emerald-700")}>{inactive ? "Inactive" : "Active"}</span>
                  </td>
                  <td className="p-2">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => openEdit(r)} className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[0.7rem] text-brand">
                        <Pencil className="size-3" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={me}
                        onClick={() => toggleActive(r)}
                        className={"rounded-lg border bg-white px-2.5 py-1 text-[0.7rem] disabled:opacity-40 " + (inactive ? "border-emerald-300 text-emerald-700" : "border-red-300 text-red-600")}
                      >
                        {inactive ? "Activate" : "Deactivate"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Edit window */}
      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-navy">Edit {editing.full_name || editing.email}</h3>
              <button type="button" onClick={() => setEditing(null)} aria-label="Close"><X className="size-5 text-slate-700" /></button>
            </div>

            <label className="mb-1 block text-xs font-medium text-navy">Type</label>
            <select
              className={field + " mb-3 w-full"}
              value={editType}
              disabled={editing.id === profile?.id}
              onChange={(e) => setEditType(e.target.value)}
            >
              <option value="admin">Administrator (full access to everything)</option>
              <option value="campus">Staff (works in one campus)</option>
            </select>
            {editing.id === profile?.id && <p className="-mt-2 mb-3 text-[0.65rem] text-slate-700">You cannot change your own type.</p>}

            {editType === "campus" && (
              <>
                <label className="mb-1 block text-xs font-medium text-navy">Role</label>
                <select className={field + " mb-3 w-full"} value={editRoleId} onChange={(e) => setEditRoleId(e.target.value)}>
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>

                <label className="mb-1 block text-xs font-medium text-navy">Campus</label>
                <select className={field + " mb-3 w-full"} value={editCampus} onChange={(e) => setEditCampus(e.target.value)}>
                  <option value="">Select campus</option>
                  {campuses.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </>
            )}

            <div className="mt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">Cancel</button>
              <button type="button" onClick={saveEdit} disabled={busy} className="rounded-lg bg-brand px-5 py-2 text-xs text-white disabled:opacity-60">
                {busy ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
