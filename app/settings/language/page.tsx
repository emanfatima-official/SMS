"use client";

// ============================================================
// LANGUAGE SETTINGS (sirf admin)
//   - Default Language dropdown
//   - Available Languages ki table: har language on / off
//   - Save Changes: languages table + school_settings.default_language mein save
// ============================================================
import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Globe, Lock, Save } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

interface Lang {
  code: string;
  name: string;
  enabled: boolean;
}

const card = "rounded-xl bg-white p-5 shadow-sm";

export default function LanguageSettings() {
  const { isAdmin } = useProfile();

  const [langs, setLangs] = useState<Lang[]>([]);
  const [defaultLang, setDefaultLang] = useState("en");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  // ---------- database se languages aur default language lana ----------
  useEffect(() => {
    if (!isAdmin) return;
    async function load() {
      const [l, s] = await Promise.all([
        supabase.from("languages").select("code,name,enabled").order("sort_order"),
        supabase.from("school_settings").select("default_language").eq("id", 1).maybeSingle(),
      ]);
      if (l.error) setError("Could not load the languages: " + l.error.message);
      else setLangs((l.data || []) as Lang[]);
      if (s.data?.default_language) setDefaultLang(s.data.default_language);
      setLoading(false);
    }
    load();
  }, [isAdmin]);

  // sirf owner (admin) ye page khol sakta hai
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can open Language Settings.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  // ---------- on / off ----------
  function toggle(code: string) {
    setSaved(false);
    setLangs((list) => list.map((l) => (l.code === code ? { ...l, enabled: !l.enabled } : l)));
  }

  // ---------- Save Changes ----------
  async function save() {
    setError("");
    setSaved(false);

    const enabled = langs.filter((l) => l.enabled);
    if (enabled.length === 0) return setError("At least one language must stay enabled.");
    if (!enabled.some((l) => l.code === defaultLang)) {
      return setError("The default language must be an enabled language.");
    }

    setBusy(true);
    const results = await Promise.all([
      ...langs.map((l) => supabase.from("languages").update({ enabled: l.enabled }).eq("code", l.code)),
      supabase.from("school_settings").update({ default_language: defaultLang }).eq("id", 1),
    ]);
    setBusy(false);

    const failed = results.find((r: any) => r.error)?.error;
    if (failed) return setError("Could not save: " + failed.message);
    setSaved(true);
  }

  const enabledLangs = langs.filter((l) => l.enabled);

  return (
    <main className="flex flex-col gap-4 px-4 pb-4 pt-2">
      <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Settings
      </Link>

      {/* ---------- Title ---------- */}
      <section className="flex items-center gap-4">
        <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-navy text-white">
          <Globe className="size-8" />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-navy">Language Settings</h1>
          <p className="text-sm text-slate-700">Select and manage system languages.</p>
        </div>
      </section>

      <section className={card}>
        {loading ? (
          <p className="py-6 text-center text-sm text-slate-700">Loading...</p>
        ) : (
          <>
            {/* ---------- Default Language ---------- */}
            <label className="mb-2 block text-base font-bold text-navy">Default Language</label>
            <select
              className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-navy outline-none focus:border-blue-500"
              value={defaultLang}
              onChange={(e) => { setDefaultLang(e.target.value); setSaved(false); }}
            >
              {enabledLangs.map((l) => (
                <option key={l.code} value={l.code}>{l.name}</option>
              ))}
            </select>

            {/* ---------- Available Languages ---------- */}
            <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
              <div className="grid grid-cols-[1fr_140px_220px] bg-sky-50 px-5 py-3 text-sm font-bold text-navy">
                <span>Available Languages</span>
                <span className="text-center">Language Code</span>
                <span>Status</span>
              </div>

              {langs.map((l) => (
                <div key={l.code} className="grid grid-cols-[1fr_140px_220px] items-center border-t border-slate-100 px-5 py-4 text-sm text-navy">
                  <span className="text-base">{l.name}</span>
                  <span className="text-center">
                    <span className="rounded-full bg-sky-100 px-4 py-1 text-xs font-semibold text-blue-600">{l.code}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={l.enabled}
                      aria-label={"Toggle " + l.name}
                      onClick={() => toggle(l.code)}
                      className={"relative h-7 w-12 shrink-0 rounded-full transition " + (l.enabled ? "bg-blue-600" : "bg-slate-300")}
                    >
                      <span
                        className={"absolute top-0.5 size-6 rounded-full bg-white shadow transition-all " + (l.enabled ? "left-[1.375rem]" : "left-0.5")}
                      />
                    </button>
                    {l.enabled ? "Enabled" : "Disabled"}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        {saved && <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">Language settings saved.</p>}

        {/* ---------- Save Changes ---------- */}
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={save}
            disabled={busy || loading}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <Save className="size-4" /> {busy ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </section>
    </main>
  );
}