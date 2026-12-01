"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck, Lock, Plus, Trash2, Save } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { useProfile, MODULE_GROUPS, ALL_ITEMS, Level, Scope, Permission } from "@/components/profileContext";

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const input = "w-full bg-transparent text-xs outline-none placeholder:text-slate-400";
const card = "rounded-xl bg-white p-4 shadow-sm";
const select = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none disabled:bg-slate-50 disabled:text-slate-400";

interface Role {
  id: string;
  name: string;
  is_system: boolean;
}

// a page without a saved permission starts as: full access (Fees can work in every campus)
const defaultFor = (key: string): Permission => ({ level: "edit", scope: key.split(".")[0] === "fees" ? "all" : "own" });

// the saved rows -> the permission of every page.
// A page that has no row of its own takes the old setting of its module, else the default.
function buildPerms(rows: any[]): Record<string, Permission> {
  const saved: Record<string, Permission> = {};
  rows.forEach((r) => {
    saved[r.module] = {
      level: r.level === "none" || r.level === "view" ? r.level : "edit",
      scope: r.scope === "all" ? "all" : "own",
    };
  });
  const out: Record<string, Permission> = {};
  ALL_ITEMS.forEach((i) => {
    out[i.key] = saved[i.key] ?? saved[i.key.split(".")[0]] ?? defaultFor(i.key);
  });
  return out;
}

export default function RolesAndPermissions() {
  const { isAdmin } = useProfile();

  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [perms, setPerms] = useState<Record<string, Permission>>(buildPerms([]));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [newName, setNewName] = useState("");

  async function loadPerms(roleId: string) {
    const { data, error } = await supabase.from("role_permissions").select("module,level,scope").eq("role_id", roleId);
    if (error) {
      setError("Could not load the permissions: " + error.message);
      return;
    }
    setPerms(buildPerms(data || []));
  }

  async function loadRoles(selectId?: string) {
    const { data, error } = await supabase.from("roles").select("id,name,is_system").order("created_at", { ascending: true });
    if (error) {
      setError("Could not load the roles: " + error.message);
      setLoading(false);
      return;
    }
    const list = (data || []) as Role[];
    setRoles(list);
    const pick = selectId && list.some((r) => r.id === selectId) ? selectId : list[0]?.id || "";
    setSelectedId(pick);
    if (pick) await loadPerms(pick);
    setLoading(false);
  }

  useEffect(() => {
    if (isAdmin) loadRoles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // only the owner can open this page
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can open Roles &amp; Permissions.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  const selected = roles.find((r) => r.id === selectedId);

  async function pickRole(id: string) {
    setError("");
    setSaved(false);
    setSelectedId(id);
    await loadPerms(id);
  }

  function setLevel(key: string, level: Level) {
    setSaved(false);
    setPerms({ ...perms, [key]: { ...perms[key], level } });
  }
  function setScope(key: string, scope: Scope) {
    setSaved(false);
    setPerms({ ...perms, [key]: { ...perms[key], scope } });
  }
  // one choice for every page of a module
  function setAll(keys: string[], level: Level) {
    setSaved(false);
    const next = { ...perms };
    keys.forEach((k) => (next[k] = { ...next[k], level }));
    setPerms(next);
  }

  async function savePerms() {
    if (!selected) return;
    setError("");
    setSaved(false);
    setBusy(true);
    const rows = ALL_ITEMS.map((i) => ({
      role_id: selected.id,
      module: i.key,
      level: perms[i.key].level,
      scope: perms[i.key].level === "none" ? "own" : perms[i.key].scope,
    }));
    const { error } = await supabase.from("role_permissions").upsert(rows, { onConflict: "role_id,module" });
    setBusy(false);
    if (error) return setError("Could not save: " + error.message);
    setSaved(true);
  }

  async function addRole() {
    setError("");
    const name = newName.trim();
    if (!name) return setError("Please write the name of the role, for example Clerk.");
    setBusy(true);
    const { data: created, error } = await supabase.from("roles").insert({ name, is_system: false }).select("id").single();
    if (error || !created) {
      setBusy(false);
      return setError(error?.code === "23505" ? `The role ${name} already exists.` : "Could not add the role: " + (error?.message || "unknown error"));
    }

    // the new role starts with the permissions of Campus Staff, the owner can change them after that
    const base = roles.find((r) => r.name === "Campus Staff");
    let start = buildPerms([]);
    if (base) {
      const { data } = await supabase.from("role_permissions").select("module,level,scope").eq("role_id", base.id);
      start = buildPerms(data || []);
    }
    await supabase.from("role_permissions").insert(
      ALL_ITEMS.map((i) => ({ role_id: created.id, module: i.key, level: start[i.key].level, scope: start[i.key].scope }))
    );
    setBusy(false);
    setNewName("");
    await loadRoles(created.id);
  }

  async function deleteRole() {
    if (!selected || selected.is_system) return;
    if (!confirm(`Delete the role ${selected.name}? People who have this role will get the Campus Staff permissions.`)) return;
    setError("");
    const { data, error } = await supabase.from("roles").delete().eq("id", selected.id).select("id");
    if (error) return setError("Could not delete: " + error.message);
    if (!data || data.length === 0) return setError("Nothing was deleted. Please check the access rules in Supabase.");
    await loadRoles();
  }

  // one row of the table: a page and its two choices
  const itemRow = (key: string, label: string, indent: boolean) => {
    const p = perms[key];
    return (
      <tr key={key} className="border-b border-slate-100">
        <td className={"p-2 " + (indent ? "pl-8 text-navy" : "font-semibold text-navy")}>{label}</td>
        <td className="p-2">
          <select className={select} value={p.level} onChange={(e) => setLevel(key, e.target.value as Level)}>
            <option value="none">No access</option>
            <option value="view">View only</option>
            <option value="edit">View and change</option>
          </select>
        </td>
        <td className="p-2">
          <select className={select} value={p.scope} disabled={p.level === "none"} onChange={(e) => setScope(key, e.target.value as Scope)}>
            <option value="own">Own campus only</option>
            <option value="all">All campuses</option>
          </select>
        </td>
      </tr>
    );
  };

  return (
    <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Settings
      </Link>

      <section className="flex items-center gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy text-white"><ShieldCheck className="size-6" /></div>
        <div>
          <h1 className="text-2xl font-bold text-navy">Roles &amp; Permissions</h1>
          <p className="text-xs text-slate-700">Choose what each role can do in every module and in every page of it. The owner and the administrator always have full access to everything.</p>
        </div>
      </section>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      <section className="grid grid-cols-[0.8fr_2fr] gap-3">
        {/* Roles list */}
        <div className={card + " self-start"}>
          <h3 className="mb-3 text-base font-semibold text-navy">Roles</h3>
          <div className="flex flex-col gap-1">
            {loading && <p className="py-3 text-center text-xs text-slate-700">Loading...</p>}
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => pickRole(r.id)}
                className={"flex items-center justify-between rounded-lg px-3 py-2 text-left text-xs " + (r.id === selectedId ? "bg-brand text-white" : "text-navy hover:bg-sky-50")}
              >
                <span className="font-medium">{r.name}</span>
                {r.is_system && <span className={"text-[0.6rem] " + (r.id === selectedId ? "text-white/80" : "text-slate-700")}>Default</span>}
              </button>
            ))}
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <label className="mb-1 block text-xs font-medium text-navy">Add a new role</label>
            <div className={field}><input className={input} placeholder="e.g. Clerk" value={newName} onChange={(e) => setNewName(e.target.value)} /></div>
            <button type="button" onClick={addRole} disabled={busy} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-2 text-xs text-white disabled:opacity-60">
              <Plus className="size-4" /> Add Role
            </button>
            <p className="mt-2 text-[0.65rem] text-slate-700">A new role starts with the Campus Staff permissions. Change them on the right.</p>
          </div>
        </div>

        {/* Permissions of the chosen role */}
        <div className={card}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-navy">Permissions of {selected?.name || "..."}</h3>
            {selected && !selected.is_system && (
              <button type="button" onClick={deleteRole} className="flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[0.7rem] text-red-600">
                <Trash2 className="size-3" /> Delete Role
              </button>
            )}
          </div>

          <table className="w-full text-left text-xs">
            <thead className="bg-blue-50">
              <tr>{["Module / Page", "Access", "Works in"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}</tr>
            </thead>
            <tbody>
              {MODULE_GROUPS.map((g) => {
                // a module with one page: only one row
                if (g.items.length === 1) return itemRow(g.items[0].key, g.label, false);
                const keys = g.items.map((i) => i.key);
                return [
                  <tr key={g.key} className="border-b border-slate-100 bg-slate-50">
                    <td className="p-2 font-semibold text-navy">{g.label}</td>
                    <td className="p-2">
                      <select
                        className={select}
                        value=""
                        onChange={(e) => e.target.value && setAll(keys, e.target.value as Level)}
                        aria-label={"Set every page of " + g.label}
                      >
                        <option value="">Set all pages to...</option>
                        <option value="none">No access</option>
                        <option value="view">View only</option>
                        <option value="edit">View and change</option>
                      </select>
                    </td>
                    <td className="p-2" />
                  </tr>,
                  ...g.items.map((i) => itemRow(i.key, i.label, true)),
                ];
              })}
            </tbody>
          </table>

          {saved && <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">Permissions saved.</p>}

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-[0.65rem] text-slate-700">Changes reach a person the next time they open or refresh the system.</p>
            <button type="button" onClick={savePerms} disabled={busy || !selected} className="flex shrink-0 items-center gap-2 rounded-lg bg-brand px-5 py-2 text-xs text-white disabled:opacity-60">
              <Save className="size-4" /> {busy ? "Saving..." : "Save Permissions"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
