"use client";

import { useState, useEffect, ReactNode } from "react";
import Link from "next/link";
import {
  Bell, Search, Settings, School, Calendar, SlidersHorizontal, Languages, Users, UserCog, ShieldCheck, UserPlus,
  LayoutGrid, ToggleLeft, Mail, MessageSquare, BellRing, ChevronRight, CloudUpload, FileText, Shield, Database,
  Zap, RefreshCw, RotateCcw, Info, Code2, Clock, Monitor, X,
} from "lucide-react";

type LinkItem = { name: string; href: string; icon: typeof School };
type Group = { title: string; desc: string; icon: typeof School; ring: string; items: LinkItem[] };

const groups: Group[] = [
  {
    title: "General Settings", desc: "Manage general system settings and school information.", icon: Settings, ring: "bg-sky-100 text-blue-600",
    items: [
      { name: "School Information", href: "/settings/school", icon: School },
      { name: "Academic Year", href: "/settings/academic-year", icon: Calendar },
      { name: "System Preferences", href: "/settings/preferences", icon: SlidersHorizontal },
      { name: "Language Settings", href: "/settings/language", icon: Languages },
    ],
  },
  {
    title: "User Management", desc: "Manage users, roles and permissions.", icon: Users, ring: "bg-emerald-100 text-emerald-600",
    items: [
      { name: "User List", href: "/settings/users", icon: Users },
      { name: "Roles & Permissions", href: "/settings/roles", icon: ShieldCheck },
      { name: "Add New User", href: "/settings/users/new", icon: UserPlus },
    ],
  },
  {
    title: "Modules & Features", desc: "Enable or disable modules and system features.", icon: LayoutGrid, ring: "bg-violet-100 text-violet-600",
    items: [
      { name: "Manage Modules", href: "/settings/modules", icon: LayoutGrid },
      { name: "Feature Settings", href: "/settings/features", icon: ToggleLeft },
    ],
  },
  {
    title: "Communication", desc: "Configure email, SMS and notification settings.", icon: Mail, ring: "bg-orange-100 text-orange-500",
    items: [
      { name: "Email Settings", href: "/settings/email", icon: Mail },
      { name: "SMS Settings", href: "/settings/sms", icon: MessageSquare },
      { name: "Notification Settings", href: "/settings/notifications", icon: BellRing },
    ],
  },
];

const systemItems = [
  { name: "Backup & Restore", desc: "Manage system backup and restore data.", href: "/settings/backup", icon: CloudUpload, ring: "bg-sky-100 text-blue-600" },
  { name: "System Logs", desc: "View system activity logs and important events.", href: "/settings/logs", icon: FileText, ring: "bg-blue-100 text-blue-600" },
  { name: "Security Settings", desc: "Configure password policy and security options.", href: "/settings/security", icon: Shield, ring: "bg-sky-100 text-blue-600" },
  { name: "Database Settings", desc: "Configure database and maintenance settings.", href: "/settings/database", icon: Database, ring: "bg-violet-100 text-violet-600" },
];

function Toast({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-lg bg-navy px-4 py-3 text-sm text-white shadow-lg">
      {text}
      <button type="button" onClick={onClose} aria-label="Close"><X className="size-4" /></button>
    </div>
  );
}

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={"rounded-xl bg-white p-5 shadow-sm " + className}>{children}</div>;
}

export default function SettingsPage() {
  const [now, setNow] = useState<Date | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  function clearCache() {
    try { sessionStorage.clear(); } catch {}
    setToast("Cache clear ho gayi.");
  }
  function backup() {
    setToast("Database backup abhi connect nahi hua. Backup Supabase dashboard se lein.");
  }
  function reset() {
    if (!confirm("System settings reset karein? Ye amal wapas nahi ho sakta.")) return;
    setToast("System settings reset ho gayi.");
  }
  async function testNotification() {
    if (typeof Notification === "undefined") return setToast("Is browser mein notifications maujood nahi.");
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm === "granted") {
      new Notification("Muslim Model High School", { body: "Ye ek test notification hai." });
      setToast("Test notification bhej di gayi.");
    } else setToast("Notification ki ijazat nahi mili.");
  }

  const quick = [
    { name: "Clear Cache", note: "Clear system cache", icon: RefreshCw, box: "bg-sky-50 border-sky-100 text-blue-700", onClick: clearCache },
    { name: "Database Backup", note: "Backup database now", icon: Database, box: "bg-emerald-50 border-emerald-100 text-emerald-700", onClick: backup },
    { name: "System Reset", note: "Reset system settings", icon: RotateCcw, box: "bg-orange-50 border-orange-100 text-orange-600", onClick: reset },
    { name: "Test Notification", note: "Send test notification", icon: Bell, box: "bg-violet-50 border-violet-100 text-violet-700", onClick: testNotification },
  ];

  const info = [
    { label: "Software Version", value: "v2.5.0", icon: Code2, ring: "bg-sky-100 text-blue-600" },
    { label: "Last Update", value: "30 Sep 2025", icon: Calendar, ring: "bg-emerald-100 text-emerald-600" },
    { label: "Server Time", value: now ? now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : "-", icon: Clock, ring: "bg-violet-100 text-violet-600" },
    { label: "Total Users", value: "24", icon: Users, ring: "bg-orange-100 text-orange-500" },
    { label: "Active Sessions", value: "8", icon: Monitor, ring: "bg-teal-100 text-teal-600" },
  ];

  return (
    <main className="flex flex-col gap-4 p-4">
      {/* Top bar */}
      <header className="flex h-12 items-center gap-4">
        <div className="flex max-w-xl flex-1 items-center gap-2 rounded-lg bg-slate-100 px-3 py-2.5">
          <Search className="size-4 text-brand" />
          <input className="w-full bg-transparent text-sm outline-none" placeholder="Search anything..." />
        </div>
        <div className="ml-auto flex items-center gap-4">
          <Bell className="size-5 text-navy" />
          <div className="flex items-center gap-2">
            <div className="grid size-10 place-items-center rounded-full bg-blue-600 text-white">A</div>
            <div className="leading-tight">
              <b className="text-sm text-navy">Admin</b>
              <small className="block text-xs text-muted">Administrator</small>
            </div>
          </div>
        </div>
      </header>

      {/* Title */}
      <section className="flex items-center gap-4">
        <div className="grid size-16 place-items-center rounded-xl bg-navy text-white"><Settings className="size-8" /></div>
        <div>
          <h1 className="text-3xl font-bold text-navy">Settings</h1>
          <p className="text-sm text-muted">Manage and configure system settings and preferences.</p>
        </div>
      </section>

      {/* Four groups */}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {groups.map((g) => (
          <Panel key={g.title}>
            <div className="mb-3 flex gap-3">
              <span className={"grid size-11 shrink-0 place-items-center rounded-xl " + g.ring}><g.icon className="size-6" /></span>
              <div>
                <h3 className="font-bold text-navy">{g.title}</h3>
                <p className="text-xs text-muted">{g.desc}</p>
              </div>
            </div>
            <ul className="flex flex-col">
              {g.items.map((it) => (
                <li key={it.name}>
                  <Link href={it.href} className="flex items-center gap-3 rounded-lg px-1 py-2.5 text-sm text-navy hover:bg-sky-50">
                    <span className="grid size-6 place-items-center rounded bg-sky-50 text-blue-600"><it.icon className="size-3.5" /></span>
                    <span className="flex-1">{it.name}</span>
                    <ChevronRight className="size-4 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </section>

      {/* System settings + quick actions */}
      <section className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
        <Panel>
          <div className="mb-3 flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-violet-100 text-violet-600"><Shield className="size-6" /></span>
            <div>
              <h3 className="font-bold text-navy">System Settings</h3>
              <p className="text-xs text-muted">Configure system behavior and security settings.</p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {systemItems.map((s) => (
              <Link key={s.name} href={s.href} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 hover:bg-sky-50">
                <span className={"grid size-11 shrink-0 place-items-center rounded-xl " + s.ring}><s.icon className="size-6" /></span>
                <div className="flex-1">
                  <b className="block text-sm text-blue-700">{s.name}</b>
                  <small className="text-xs text-muted">{s.desc}</small>
                </div>
                <ChevronRight className="size-4 text-muted" />
              </Link>
            ))}
          </div>
        </Panel>

        <Panel>
          <h3 className="mb-3 flex items-center gap-2 font-bold text-navy"><Zap className="size-5 text-violet-600" /> Quick Actions</h3>
          <div className="grid grid-cols-2 gap-3">
            {quick.map((q) => (
              <button key={q.name} type="button" onClick={q.onClick} className={"flex items-center gap-3 rounded-xl border p-3 text-left hover:opacity-80 " + q.box}>
                <q.icon className="size-6 shrink-0" />
                <span>
                  <b className="block text-sm">{q.name}</b>
                  <small className="text-xs opacity-80">{q.note}</small>
                </span>
              </button>
            ))}
          </div>
        </Panel>
      </section>

      {/* System information */}
      <Panel>
        <h3 className="mb-4 flex items-center gap-2 font-bold text-navy"><Info className="size-5 text-blue-600" /> System Information</h3>
        <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
          {info.map((i) => (
            <div key={i.label} className="flex items-center gap-3">
              <span className={"grid size-12 shrink-0 place-items-center rounded-full " + i.ring}><i.icon className="size-6" /></span>
              <div className="leading-tight">
                <small className="text-xs text-muted">{i.label}</small>
                <b className="block text-sm text-navy">{i.value}</b>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {toast && <Toast text={toast} onClose={() => setToast("")} />}
    </main>
  );
}