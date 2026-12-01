"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, LayoutGrid, Lock } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { useProfile, MODULE_GROUPS } from "@/components/profileContext";

const card = "rounded-xl bg-white p-4 shadow-sm";

// the Dashboard can never be switched off
const GROUPS = MODULE_GROUPS.filter((g) => g.key !== "dashboard");

export default function ManageModules() {
  const { isAdmin } = useProfile();

  // a module without a saved setting is switched on
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from("module_settings")
      .select("module,enabled")
      .then(({ data, error }) => {
        if (error) setError("Could not load the modules: " + error.message);
        else {
          const m: Record<string, boolean> = {};
          (data || []).forEach((r: any) => (m[r.module] = r.enabled !== false));
          setEnabled(m);
        }
        setLoading(false);
      });
  }, [isAdmin]);

  // only the owner can open this page
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can open Manage Modules.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  const isOn = (key: string) => enabled[key] !== false;

  async function toggle(key: string, label: string) {
    setError("");
    const turnOn = !isOn(key);
    if (!turnOn && !confirm(`Switch off ${label} for everybody? It disappears from the sidebar and its pages cannot be opened. No data is deleted.`)) return;

    setBusyKey(key);
    const { error } = await supabase
      .from("module_settings")
      .upsert({ module: key, enabled: turnOn, updated_at: new Date().toISOString() }, { onConflict: "module" });
    setBusyKey("");
    if (error) return setError("Could not change the module: " + error.message);
    setEnabled({ ...enabled, [key]: turnOn });
  }

  const onCount = GROUPS.filter((g) => isOn(g.key)).length;

  return (
    <main className="flex flex-col gap-3 px-4 pb-4 pt-2">
      <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Settings
      </Link>

      <section className="flex items-center gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy text-white"><LayoutGrid className="size-6" /></div>
        <div>
          <h1 className="text-2xl font-bold text-navy">Manage Modules</h1>
          <p className="text-xs text-slate-700">Switch a whole module on or off for the school. A switched off module disappears for everybody, including the owner. No data is deleted.</p>
        </div>
      </section>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      <section className={card + " w-full max-w-2xl"}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold text-navy">Modules</h3>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-[0.7rem] font-semibold text-emerald-700">{loading ? "-" : onCount} of {GROUPS.length} switched on</span>
        </div>

        <div className="flex flex-col">
          {loading && <p className="py-4 text-center text-xs text-slate-700">Loading...</p>}
          {!loading &&
            GROUPS.map((g) => {
              const on = isOn(g.key);
              return (
                <div key={g.key} className="flex items-center justify-between gap-3 border-b border-slate-100 py-3 last:border-0">
                  <div>
                    <b className="block text-sm text-navy">{g.label}</b>
                    <small className="text-[0.7rem] text-slate-700">
                      {g.items.length > 1 ? `${g.items.length} pages: ` + g.items.map((i) => i.label).join(", ") : "1 page"}
                    </small>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={"text-xs font-medium " + (on ? "text-emerald-700" : "text-slate-700")}>{on ? "On" : "Off"}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={"Switch " + g.label}
                      disabled={busyKey === g.key}
                      onClick={() => toggle(g.key, g.label)}
                      className={"relative h-6 w-11 rounded-full transition disabled:opacity-60 " + (on ? "bg-emerald-500" : "bg-slate-300")}
                    >
                      <span className={"absolute top-0.5 size-5 rounded-full bg-white shadow transition-all " + (on ? "left-[1.375rem]" : "left-0.5")} />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>

        <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-[0.7rem] text-navy">The Dashboard and Settings can never be switched off.</p>
      </section>
    </main>
  );
}
