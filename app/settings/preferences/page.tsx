"use client";

// ============================================================
// SYSTEM PREFERENCES (sirf admin)
//   General Settings : Date Format, Time Format, Default Session, Items Per Page
//   Security Settings: Session Timeout, Login Attempts
//   Reset to Default : sab values default par (Save dabane par database mein jati hain)
//   Save Changes     : school_settings table (id = 1) mein save
// ============================================================
import { useState, useEffect, ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Lock, Save, RefreshCw, Settings, SlidersHorizontal, ShieldCheck, ChevronDown } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";
import { usePrefs } from "@/components/preferencesContext";

// ---------- default values ----------
const thisYear = new Date().getFullYear();
const defaults = {
  date_format: "DD-MM-YYYY",
  time_format: "12h",
  default_session: `${thisYear}-${thisYear + 1}`,
  items_per_page: 10,
  session_timeout: 30,
  login_attempts: 3,
};
type Prefs = typeof defaults;

// ---------- dropdowns ke options (value, label) ----------
const DATE_FORMATS = [
  { value: "DD-MM-YYYY", label: "DD-MM-YYYY" },
  { value: "MM-DD-YYYY", label: "MM-DD-YYYY" },
  { value: "YYYY-MM-DD", label: "YYYY-MM-DD" },
];
const TIME_FORMATS = [
  { value: "12h", label: "12 Hours (AM/PM)" },
  { value: "24h", label: "24 Hours" },
];
// pichla saal se le kar 3 saal aage tak ke sessions
const SESSIONS = [-1, 0, 1, 2].map((d) => {
  const y = thisYear + d;
  return { value: `${y}-${y + 1}`, label: `${y} – ${y + 1}` };
});
const PER_PAGE = [10, 25, 50, 100].map((n) => ({ value: String(n), label: String(n) }));
const TIMEOUTS = [15, 30, 60, 120].map((n) => ({ value: String(n), label: n === 60 ? "1 Hour" : n === 120 ? "2 Hours" : `${n} Minutes` }));
const ATTEMPTS = [3, 5, 10].map((n) => ({ value: String(n), label: `${n} Attempts` }));

const card = "rounded-xl bg-white p-5 shadow-sm";

// ---------- ek dropdown wali row (label + select) ----------
function Row({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-[140px_1fr] items-center gap-3">
      <label className="text-sm font-semibold text-navy">{label}</label>
      <div className="relative">
        <select
          className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-4 py-3 pr-10 text-sm text-navy outline-none focus:border-blue-500"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-navy" />
      </div>
    </div>
  );
}

// ---------- ek section (General / Security) ----------
function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="flex items-center gap-3 bg-sky-50 px-5 py-3.5 text-base font-bold text-navy">
        <span className="text-blue-600">{icon}</span> {title}
      </div>
      <div className="grid gap-x-10 gap-y-4 p-5 md:grid-cols-2">{children}</div>
    </div>
  );
}

export default function SystemPreferences() {
  const { isAdmin } = useProfile();
const { reload } = usePrefs();
  const [form, setForm] = useState<Prefs>(defaults);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  // ---------- database se purani values lana ----------
  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from("school_settings")
      .select("date_format,time_format,default_session,items_per_page,session_timeout,login_attempts")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setError("Could not load the preferences: " + error.message);
        else if (data) {
          setForm({
            date_format: data.date_format || defaults.date_format,
            time_format: data.time_format || defaults.time_format,
            default_session: data.default_session || defaults.default_session,
            items_per_page: Number(data.items_per_page) || defaults.items_per_page,
            session_timeout: Number(data.session_timeout) || defaults.session_timeout,
            login_attempts: Number(data.login_attempts) || defaults.login_attempts,
          });
        }
        setLoading(false);
      });
  }, [isAdmin]);

  // sirf owner (admin) ye page khol sakta hai
  if (!isAdmin) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" /> Only the owner (administrator) can open System Preferences.
        </div>
        <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Settings
        </Link>
      </main>
    );
  }

  function change<K extends keyof Prefs>(key: K, value: Prefs[K]) {
    setNote("");
    setForm((f) => ({ ...f, [key]: value }));
  }

  // ---------- Reset to Default ----------
  function reset() {
    setError("");
    setForm(defaults);
    setNote("Default values are back in the boxes. Click Save Changes to keep them.");
  }

  // ---------- Save Changes ----------
  async function save() {
    setError("");
    setNote("");
    setBusy(true);
    const { data, error } = await supabase
      .from("school_settings")
      .update({ ...form, updated_at: new Date().toISOString() })
      .eq("id", 1)
      .select("id");
    setBusy(false);
    if (error) return setError("Could not save: " + error.message);
    if (!data || data.length === 0) return setError("Nothing was saved. Please check the access rules in Supabase.");
    setNote("System preferences saved.");
    reload();
  }

  return (
    <main className="flex flex-col gap-4 px-4 pb-4 pt-2">
      <Link href="/settings" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Settings
      </Link>

      {/* ---------- Title ---------- */}
      <section className="flex items-center gap-4">
        <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-navy text-white">
          <Settings className="size-8" />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-navy">System Preferences</h1>
          <p className="text-sm text-slate-700">Configure general settings for the system.</p>
        </div>
      </section>

      <section className={card + " flex flex-col gap-5"}>
        {loading ? (
          <p className="py-6 text-center text-sm text-slate-700">Loading...</p>
        ) : (
          <>
            {/* ---------- General Settings ---------- */}
            <Section title="General Settings" icon={<SlidersHorizontal className="size-5" />}>
              <Row label="Date Format" value={form.date_format} options={DATE_FORMATS} onChange={(v) => change("date_format", v)} />
              <Row label="Time Format" value={form.time_format} options={TIME_FORMATS} onChange={(v) => change("time_format", v)} />
              <Row label="Default Session" value={form.default_session} options={SESSIONS} onChange={(v) => change("default_session", v)} />
              <Row label="Items Per Page" value={String(form.items_per_page)} options={PER_PAGE} onChange={(v) => change("items_per_page", Number(v))} />
            </Section>

            {/* ---------- Security Settings ---------- */}
            <Section title="Security Settings" icon={<ShieldCheck className="size-5" />}>
              <Row label="Session Timeout" value={String(form.session_timeout)} options={TIMEOUTS} onChange={(v) => change("session_timeout", Number(v))} />
              <Row label="Login Attempts" value={String(form.login_attempts)} options={ATTEMPTS} onChange={(v) => change("login_attempts", Number(v))} />
            </Section>
          </>
        )}

        {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        {note && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{note}</p>}

        {/* ---------- Buttons ---------- */}
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={reset}
            disabled={busy || loading}
            className="flex items-center gap-2 rounded-lg border border-blue-300 bg-white px-5 py-3 text-sm font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-60"
          >
            <RefreshCw className="size-4" /> Reset to Default
          </button>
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