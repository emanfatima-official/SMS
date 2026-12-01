"use client";

// ============================================================
// SYSTEM PREFERENCES (Date Format, Time Format, Items Per Page ...)
// Settings > System Preferences mein jo save hota hai wo yahan se har page ko milta hai.
//
// Kisi bhi component mein:
//     const { formatDate, formatTime } = usePrefs();
//     {formatDate(r.date)}              // "21-11-2026" ya "11-21-2026" ya "2026-11-21"
//     {formatDate(new Date(), true)}    // "Saturday, 21-11-2026"
//     {formatTime(new Date())}          // "02:30 PM" ya "14:30"
// Database mein date hamesha YYYY-MM-DD hi rehti hai, sirf dikhane ka tareeqa badalta hai.
// ============================================================
import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import { supabase } from "@/components/supabaseClient";

export interface Prefs {
  date_format: string; // DD-MM-YYYY | MM-DD-YYYY | YYYY-MM-DD
  time_format: string; // 12h | 24h
  default_session: string;
  items_per_page: number;
}

const defaults: Prefs = { date_format: "DD-MM-YYYY", time_format: "12h", default_session: "", items_per_page: 10 };
const pad = (n: number) => String(n).padStart(2, "0");

type DateInput = string | Date | null | undefined;

// "2026-11-21", "2026-11-21T10:30:00Z" ya Date, teeno ko (saal, mahina, din) mein badalta hai
function parts(d: DateInput): { y: number; m: number; day: number; date: Date } | null {
  if (!d) return null;
  if (typeof d === "string") {
    const m = d.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m && d.trim().length === 10) {
      const y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
      return { y, m: mo, day: da, date: new Date(y, mo - 1, da, 12) }; // sirf date wali string: timezone ka masla nahi
    }
  }
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return null;
  return { y: date.getFullYear(), m: date.getMonth() + 1, day: date.getDate(), date };
}

const PrefsContext = createContext<{
  prefs: Prefs;
  formatDate: (d: DateInput, withWeekday?: boolean) => string;
  formatTime: (d: DateInput) => string;
  reload: () => void;
}>({
  prefs: defaults,
  formatDate: (d) => (typeof d === "string" ? d : ""),
  formatTime: () => "",
  reload: () => {},
});

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(defaults);

  const reload = useCallback(async () => {
    const { data, error } = await supabase
      .from("school_settings")
      .select("date_format,time_format,default_session,items_per_page")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) return;
    setPrefs({
      date_format: data.date_format || defaults.date_format,
      time_format: data.time_format || defaults.time_format,
      default_session: data.default_session || "",
      items_per_page: Number(data.items_per_page) || defaults.items_per_page,
    });
  }, []);

  useEffect(() => {
    reload();
    // Login ke baad dobara load (login se pehle database shayad na de)
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      setTimeout(reload, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [reload]);

  function formatDate(d: DateInput, withWeekday = false): string {
    const p = parts(d);
    if (!p) return "-";
    const dd = pad(p.day), mm = pad(p.m), yyyy = String(p.y);
    const text =
      prefs.date_format === "MM-DD-YYYY" ? `${mm}-${dd}-${yyyy}` : prefs.date_format === "YYYY-MM-DD" ? `${yyyy}-${mm}-${dd}` : `${dd}-${mm}-${yyyy}`;
    return withWeekday ? p.date.toLocaleDateString("en-US", { weekday: "long" }) + ", " + text : text;
  }

  function formatTime(d: DateInput): string {
    const date = typeof d === "string" ? new Date(d) : d;
    if (!date || isNaN(date.getTime())) return "-";
    return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: prefs.time_format !== "24h" });
  }

  return <PrefsContext.Provider value={{ prefs, formatDate, formatTime, reload }}>{children}</PrefsContext.Provider>;
}

export const usePrefs = () => useContext(PrefsContext);