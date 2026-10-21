"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users, LayoutGrid, Zap, FileText, Eye, ChevronRight,
  UserCheck, Wallet, History, ArrowUp,
} from "lucide-react";
import { supabase } from "@/lib/supabase"; // <-- apni baqi pages jaisa import path rakhein

const card = "rounded-2xl bg-white p-5 shadow-sm border border-slate-100";

function Donut({ parts, size = 130, children }: { parts: [number, string][]; size?: number; children?: React.ReactNode }) {
  let acc = 0;
  const stops = parts.map(([v, c]) => { const s = `${c} ${acc}% ${acc + v}%`; acc += v; return s; }).join(", ");
  return (
    <div className="relative shrink-0 rounded-full" style={{ width: size, height: size, background: `conic-gradient(${stops})` }}>
      <div className="absolute inset-[22%] flex flex-col items-center justify-center rounded-full bg-white text-center">{children}</div>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-1.5 h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      <div><p className="text-sm font-semibold text-slate-800">{label}</p><p className="text-xs text-slate-500">{value}</p></div>
    </div>
  );
}

const feeRows = [
  ["Class 1", "400,000", "420,000", "60,000", 95], ["Class 2", "520,000", "420,000", "80,000", 63],
  ["Class 3", "320,000", "400,000", "80,000", 63], ["Class 4", "450,000", "406,000", "80,000", 82],
  ["Class 5", "440,000", "360,000", "80,000", 82], ["Class 6", "420,000", "340,000", "80,000", 81],
];

const activity = [
  ["Fee Received", "Aymtha Khan (Class 9 - Science)", "10:42 AM", "Paid", "bg-green-100 text-green-700"],
  ["New Student Added", "Bloc Aumed (Class 8 - General)", "09:26 AM", "Admission", "bg-purple-100 text-purple-700"],
  ["Admission Completed", "Sarch Fahma (Class 1 - A)", "06:16 AM", "Completed", "bg-green-100 text-green-700"],
  ["Payment Pending", "Ali Hussan (Class 3 - Arts)", "01:42 AM", "Pending", "bg-orange-100 text-orange-700"],
  ["New Teacher Added", "Samirne Rone (English)", "11:30 AM", "Staff", "bg-blue-100 text-blue-700"],
];

export default function DashboardPage() {
  const [totalClasses, setTotalClasses] = useState(0);
  const [totalSections, setTotalSections] = useState(0);
  const [male, setMale] = useState(0);
  const [female, setFemale] = useState(0);

  useEffect(() => {
    async function load() {
      const { data: cls } = await supabase.from("classes").select("grade, section");
      if (cls) {
        setTotalClasses(new Set(cls.map((c: any) => c.grade)).size);
        setTotalSections(cls.length);
      }
      const { data: st } = await supabase.from("students").select("gender");
      if (st) {
        setMale(st.filter((s: any) => String(s.gender).toLowerCase() === "male").length);
        setFemale(st.filter((s: any) => String(s.gender).toLowerCase() === "female").length);
      }
    }
    load();
  }, []);

  const total = male + female;
  const malePct = total ? Math.round((male / total) * 100) : 0;
  const femalePct = total ? 100 - malePct : 0;
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="space-y-5 bg-slate-50 p-6">
      {/* Welcome + filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900">Welcome Back, Admin!</h1>
          <p className="text-slate-600">Here&apos;s what&apos;s happening at Muslim Model High School Pattoki.</p>
        </div>
        <div className="flex gap-3">
          <select className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm"><option>All Campuses</option></select>
          <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm">{today}</div>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[2fr_1fr]">
        {/* LEFT */}
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            {[
              { t: "Total Classes", v: totalClasses, icon: Users, c: "bg-purple-600", line: "#9333ea" },
              { t: "Total Sections", v: totalSections, icon: LayoutGrid, c: "bg-sky-500", line: "#0ea5e9" },
            ].map((s) => (
              <div key={s.t} className={`${card} flex items-center gap-4`}>
                <div className={`flex h-16 w-16 items-center justify-center rounded-full text-white ${s.c}`}><s.icon size={30} /></div>
                <div className="flex-1">
                  <p className="font-semibold text-slate-800">{s.t}</p>
                  <p className="text-4xl font-bold text-slate-900">{s.v}</p>
                  <p className="flex items-center gap-1 text-sm text-slate-500"><ArrowUp size={14} className="text-green-600" /><b className="text-green-600">+6%</b> vs. last month</p>
                </div>
                <svg viewBox="0 0 100 40" className="h-12 w-28"><path d="M0 35 Q20 20 40 28 T70 18 T100 5" fill="none" stroke={s.line} strokeWidth="2" /></svg>
              </div>
            ))}
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {[
              { t: "Student Attendance", total: "1,041", p: "1,941 (83%)", a: "207 (17%)", icon: UserCheck },
              { t: "Teacher Attendance", total: "186", p: "154 (83%)", a: "32 (17%)", icon: UserCheck },
            ].map((s) => (
              <div key={s.t} className={card}>
                <p className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><s.icon size={20} className="text-blue-900" />{s.t}</p>
                <div className="flex items-center gap-5">
                  <Donut parts={[[83, "#16a34a"], [17, "#ef4444"]]} size={130}>
                    <span className="text-xs text-slate-500">Total</span><b className="text-xl">{s.total}</b>
                  </Donut>
                  <div className="space-y-3">
                    <Legend color="#16a34a" label="Present" value={s.p} />
                    <Legend color="#ef4444" label="Absent" value={s.a} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-5 md:grid-cols-[1.3fr_1fr]">
            <div className={card}>
              <p className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><Wallet size={20} />Collection by Fee Type</p>
              <div className="flex items-center gap-4">
                <Donut parts={[[40, "#2563eb"], [30, "#f59e0b"], [20, "#16a34a"], [10, "#9333ea"]]} size={140}>
                  <span className="text-xs text-slate-500">Total</span><b className="text-sm">Rs. 3,249,000</b>
                </Donut>
                <div className="space-y-2">
                  <Legend color="#2563eb" label="Tuition Fee" value="Rs. 1,290,000 (40%)" />
                  <Legend color="#f59e0b" label="Admission Fee" value="Rs. 973,300 (30%)" />
                  <Legend color="#16a34a" label="Monthly Fee" value="Rs. 649,000 (20%)" />
                  <Legend color="#9333ea" label="Other Charges" value="Rs. 324,500 (10%)" />
                </div>
              </div>
            </div>

            <div className={card}>
              <p className="mb-4 flex items-center gap-2 font-semibold text-slate-800"><Users size={20} />Student Gender Ratio</p>
              <div className="flex items-center justify-around">
                <div className="text-center"><p className="text-sm text-slate-500">Male</p><p className="text-3xl font-bold text-blue-600">{malePct}%</p></div>
                <div className="h-12 w-px bg-slate-200" />
                <div className="text-center"><p className="text-sm text-slate-500">Female</p><p className="text-3xl font-bold text-pink-500">{femalePct}%</p></div>
              </div>
              <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-slate-100">
                <div className="bg-blue-600" style={{ width: `${malePct}%` }} />
                <div className="bg-pink-500" style={{ width: `${femalePct}%` }} />
              </div>
            </div>
          </div>

          <div className={card}>
            <div className="mb-3 flex items-center justify-between">
              <p className="font-semibold text-slate-800">Class-wise Fee Collection</p>
              <select className="rounded-lg border border-slate-200 px-3 py-1 text-sm"><option>Last 6 Months</option></select>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-sky-50 text-left text-slate-600">
                <tr><th className="p-2">Class</th><th>Paid</th><th>Collected</th><th>Pending</th><th>%</th></tr>
              </thead>
              <tbody>
                {feeRows.map(([c, p, col, pen, pct]) => (
                  <tr key={String(c)} className="border-b border-slate-100">
                    <td className="p-2">{c}</td><td>Rs. {p}</td><td>Rs. {col}</td><td>Rs. {pen}</td>
                    <td><span className={`rounded-full px-3 py-0.5 font-semibold ${Number(pct) >= 80 ? "bg-green-100 text-green-700" : "bg-green-50 text-green-600"}`}>{pct}%</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* RIGHT */}
        <div className="space-y-5">
          <div className={card}>
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 text-lg font-semibold text-slate-800"><Zap size={20} />Quick Actions</p>
              <Link href="#" className="text-xs text-slate-500">View All</Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Link href="/fees" className="flex items-center gap-3 rounded-xl bg-sky-50 p-3">
                <span className="rounded-full bg-blue-100 p-3 text-blue-700"><FileText size={22} /></span>
                <span className="flex-1"><b className="block text-sm">Collect Fee</b><span className="text-xs text-slate-500">Record and manage fee payments.</span></span>
                <ChevronRight size={16} />
              </Link>
              <Link href="/attendance" className="flex items-center gap-3 rounded-xl bg-indigo-50 p-3">
                <span className="rounded-full bg-blue-100 p-3 text-blue-700"><Eye size={22} /></span>
                <span className="flex-1"><b className="block text-sm">View Attendance</b><span className="text-xs text-slate-500">Check student &amp; teacher attendance.</span></span>
                <ChevronRight size={16} />
              </Link>
            </div>
          </div>

          <div className={card}>
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 text-lg font-semibold text-slate-800"><History size={20} />Recent Activity</p>
              <Link href="#" className="text-xs text-slate-500">View All</Link>
            </div>
            <ul className="divide-y divide-slate-100">
              {activity.map(([t, d, time, tag, tagCls], i) => (
                <li key={i} className="flex items-center gap-3 py-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 text-green-700"><UserCheck size={18} /></span>
                  <div className="flex-1"><p className="text-sm font-semibold">{t}</p><p className="text-xs text-slate-500">{d}</p></div>
                  <div className="text-right"><p className="text-xs text-slate-500">{time}</p><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tagCls}`}>{tag}</span></div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
