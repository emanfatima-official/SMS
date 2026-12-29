"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  User,
  ClipboardCheck,
  UserCog,
  GraduationCap,
  IndianRupee,
  CalendarCheck,
  NotebookText,
  BarChart3,
  BookText,
  Settings,
  LogOut,
  Building2,
  Menu,
} from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";
import { useSidebar } from "@/components/sidebarContext";
import { useSchool } from "@/components/schoolContext";

// "module" is the permission key set in Settings > Roles & Permissions.
// Settings has no module: only the owner / administrator sees it.
const navItems = [
  { icon: Home, name: "Dashboard", href: "/", module: "dashboard" },
  { icon: IndianRupee, name: "Fees Management", href: "/fee-management", module: "fees" },
  { icon: ClipboardCheck, name: "Admission", href: "/admissions", module: "admission" },
  { icon: User, name: "Students", href: "/students", module: "students" },
  { icon: CalendarCheck, name: "Attendance", href: "/attendance", module: "attendance" },
  { icon: NotebookText, name: "Examination and Result", href: "/examinations", module: "exams" },
  { icon: GraduationCap, name: "Classes and Section", href: "/classes", module: "classes" },
  { icon: UserCog, name: "Teacher and Staff", href: "/teachers", module: "teachers" },
  { icon: BookText, name: "Ledger and Expenses", href: "/ledger", module: "ledger" },
  { icon: BarChart3, name: "Reports", href: "/reports", module: "reports" },
  { icon: Settings, name: "Setting", href: "/settings", module: "" },
];

export default function Sidebar() {
  // ---------- SAARE HOOKS PEHLE (return se pehle) ----------
  const pathname = usePathname();
  const router = useRouter();
  const { profile, isAdmin, can } = useProfile();
  const { open, toggle } = useSidebar(); // sidebar khula hai ya band
  const { school } = useSchool(); // school ka naam database se
  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  // ---------- BAND HO TO: sirf patli patti + 3 lines ka button (dobara kholne ke liye) ----------
  if (!open) {
    return (
      <aside className="sticky top-0 flex h-screen w-14 shrink-0 flex-col items-center bg-[#0a1f44] py-4 text-white">
        <button
          type="button"
          onClick={toggle}
          aria-label="Open sidebar"
          className="grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10"
        >
          <Menu size={22} />
        </button>
      </aside>
    );
  }

  // a module with permission "None" is hidden; Settings is only for the owner
  const visibleItems = navItems.filter((item) => (item.module ? can(item.module) : isAdmin));

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col overflow-hidden bg-[#0a1f44] p-2.5 text-white">
      {/* ---------- LOGO + NAAM + BAND KARNE KA BUTTON ---------- */}
      <div className="mb-2 flex items-center gap-2 px-1 py-1">
        <img src="/images/logo.png" alt="School logo" className="size-9 shrink-0 rounded-full bg-white object-contain p-0.5" />
        <b className="text-xs leading-tight">{school.school_name}</b>
        <button
          type="button"
          onClick={toggle}
          aria-label="Close sidebar"
          className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/10"
        >
          <Menu className="size-5" />
        </button>
      </div>

      <nav className="flex flex-col gap-0.5">
        {visibleItems.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.name}
              href={item.href}
              className={
                "flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition " +
                (active ? "bg-linear-to-r from-[#1a6dff] to-[#38bdf8] text-white" : "text-white/90 hover:bg-white/5")
              }
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-md bg-white">
                <Icon className="size-3.5 text-navy" />
              </span>
              <span className="flex-1 leading-tight">{item.name}</span>
            </Link>
          );
        })}
      </nav>

      <div className="relative mt-auto shrink-0">
        {profile && (
          <div className="relative z-10 mb-2 rounded-lg bg-white/10 p-2.5 text-xs">
            <b className="block leading-tight">{profile.fullName || (isAdmin ? "Admin" : "Staff")}</b>
            <span className="mt-0.5 flex items-center gap-1 text-[0.65rem] text-white/70">
              <Building2 className="size-3" /> {isAdmin ? "All Campuses" : profile.campus}
            </span>
            <button
              type="button"
              onClick={logout}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-md bg-white/15 py-1.5 text-xs hover:bg-white/25"
            >
              <LogOut className="size-3.5" /> Logout
            </button>
          </div>
        )}

        <div className="relative h-14">
          <svg viewBox="0 0 260 100" className="absolute bottom-0 w-full opacity-40">
            <g fill="#ffffff">
              <rect x="20" y="55" width="10" height="45" />
              <polygon points="25,30 18,55 32,55" />
              <circle cx="25" cy="24" r="4" />
              <rect x="120" y="35" width="18" height="65" />
              <polygon points="129,0 110,35 148,35" />
              <circle cx="129" cy="-6" r="6" />
              <rect x="220" y="50" width="10" height="50" />
              <polygon points="225,25 218,50 232,50" />
              <circle cx="225" cy="19" r="4" />
            </g>
          </svg>
        </div>
      </div>
    </aside>
  );
}