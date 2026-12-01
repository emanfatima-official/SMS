"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import { useProfile, ALL_ITEMS } from "@/components/profileContext";

// the longest address first, so /attendance/teachers/mark is matched before /attendance
const ITEMS_BY_PATH = [...ALL_ITEMS].sort((a, b) => b.path.length - a.path.length);

// which page (permission key) an address belongs to; "" if it is not a controlled page
function keyOf(pathname: string): string {
  if (pathname === "/") return "dashboard";
  for (const item of ITEMS_BY_PATH) {
    if (item.path === "/") continue;
    if (pathname === item.path || pathname.startsWith(item.path + "/")) return item.key;
  }
  return "";
}

// Wrap the pages with this. A person who types the address of a page they may not open
// sees a message instead of the page. (The sidebar already hides the modules they cannot open.)
export default function PermissionGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isAdmin, can, moduleOff } = useProfile();

  // Settings is only for the owner / administrator
  const settingsBlocked = (pathname === "/settings" || pathname.startsWith("/settings/")) && !isAdmin;
  const key = keyOf(pathname);
  const pageBlocked = !!key && !can(key);
  const switchedOff = !!key && moduleOff(key);

  if (!settingsBlocked && !pageBlocked) return <>{children}</>;

  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="max-w-md rounded-xl bg-white p-6 text-center shadow-sm">
        <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-amber-100 text-amber-600">
          <Lock className="size-6" />
        </div>
        <h2 className="text-lg font-bold text-navy">{switchedOff ? "Module switched off" : "No access"}</h2>
        <p className="mt-1 text-sm text-slate-700">
          {switchedOff
            ? "This module is switched off. The owner can switch it on again in Settings > Manage Modules."
            : "You do not have permission to open this page. Please ask the owner if you need it."}
        </p>
        {can("dashboard") && pathname !== "/" && (
          <Link href="/" className="mt-4 inline-block rounded-lg bg-brand px-5 py-2 text-xs text-white">Go to Dashboard</Link>
        )}
      </div>
    </main>
  );
}
