"use client";

import { createContext, useContext } from "react";

export type Level = "none" | "view" | "edit";
export type Scope = "own" | "all";
export interface Permission {
  level: Level;
  scope: Scope;
}

export interface SubModule {
  key: string; // the permission key, like "fees.collect"
  label: string;
  path: string; // the address of the page
}
export interface ModuleGroup {
  key: string; // the same key the sidebar uses, like "fees"
  label: string;
  items: SubModule[];
}

// Every module of the sidebar and the pages inside it.
// The owner chooses the access of every page in Settings > Roles & Permissions.
export const MODULE_GROUPS: ModuleGroup[] = [
  { key: "dashboard", label: "Dashboard", items: [{ key: "dashboard", label: "Dashboard", path: "/" }] },
  {
    key: "fees",
    label: "Fees Management",
    items: [
      { key: "fees.overview", label: "Fees Overview", path: "/fee-management" },
      { key: "fees.collect", label: "Collect Fee", path: "/fee-management/collect" },
      { key: "fees.collection", label: "Fee Collection", path: "/fee-management/collection" },
      { key: "fees.challan", label: "Challan", path: "/fee-management/challan" },
      { key: "fees.status", label: "Fee Status", path: "/fee-management/status" },
      { key: "fees.structure", label: "Fee Structure", path: "/fee-management/structure" },
      { key: "fees.reports", label: "Fee Reports", path: "/fee-management/reports" },
    ],
  },
  {
    key: "admission",
    label: "Admission",
    items: [
      { key: "admission.list", label: "Applications", path: "/admissions" },
      { key: "admission.new", label: "New Application", path: "/admissions/new" },
    ],
  },
  {
    key: "students",
    label: "Students",
    items: [
      { key: "students.list", label: "Students List", path: "/students" },
      { key: "students.new", label: "Add Student", path: "/students/new" },
    ],
  },
  {
    key: "attendance",
    label: "Attendance",
    items: [
      { key: "attendance.students", label: "Student Attendance", path: "/attendance" },
      { key: "attendance.mark", label: "Mark Student Attendance", path: "/attendance/mark" },
      { key: "attendance.teachers", label: "Teacher Attendance", path: "/attendance/teachers" },
      { key: "attendance.teachers_mark", label: "Mark Teacher Attendance", path: "/attendance/teachers/mark" },
    ],
  },
  {
    key: "exams",
    label: "Examination and Result",
    items: [
      { key: "exams.list", label: "Examinations", path: "/examinations" },
      { key: "exams.create", label: "Create Exam", path: "/examinations/create" },
      { key: "exams.marks", label: "Enter Marks", path: "/examinations/marks" },
      { key: "exams.result_card", label: "Result Card", path: "/examinations/result-card" },
    ],
  },
  {
    key: "classes",
    label: "Classes and Section",
    items: [
      { key: "classes.list", label: "Classes", path: "/classes" },
      { key: "classes.new", label: "Add Class", path: "/classes/new" },
      { key: "classes.edit", label: "Edit Class", path: "/classes/edit" },
    ],
  },
  {
    key: "teachers",
    label: "Teacher",
    items: [
      { key: "teachers.list", label: "Teachers List", path: "/teachers" },
      { key: "teachers.new", label: "Add Teacher", path: "/teachers/new" },
      { key: "teachers.salary", label: "Salary", path: "/teachers/salary" },
      { key: "teachers.staff_new", label: "Add Supporting Staff", path: "/teachers/staff/new" },
    ],
  },
  {
    key: "ledger",
    label: "Ledger and Expenses",
    items: [
      { key: "ledger.list", label: "Ledger", path: "/ledger" },
      { key: "ledger.new", label: "New Entry", path: "/ledger/new" },
      { key: "ledger.categories", label: "Categories", path: "/ledger/categories" },
      { key: "ledger.owner", label: "Owner Withdrawals", path: "/ledger/owner" },
      { key: "ledger.reports", label: "Ledger Reports", path: "/ledger/reports" },
    ],
  },
  { key: "reports", label: "Reports", items: [{ key: "reports", label: "Reports", path: "/reports" }] },
];

export const ALL_ITEMS: SubModule[] = MODULE_GROUPS.flatMap((g) => g.items);

export interface Profile {
  id: string;
  fullName: string;
  role: "admin" | "campus";
  campus: string;
  // what this user may do in each page (not used for the administrator, who can do everything)
  permissions: Record<string, Permission>;
  // modules the owner has switched off for the whole school (Settings > Manage Modules)
  disabledModules: string[];
}

export const ProfileContext = createContext<Profile | null>(null);

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2 };

// a page that has no saved permission works as it did before: full access to the own campus
const DEFAULT_PERMISSION: Permission = { level: "edit", scope: "own" };

// Use this in any page:
//   const { isAdmin, campus, ownsCampus, can, scopeOf, canEditCampus } = useProfile();
// - isAdmin: true for the owner / administrator, who can do everything
// - campus: "" for the administrator, otherwise the campus of the logged-in user
// - ownsCampus(x): true if the user may add / edit / delete records of campus x
// - can("fees.collect"): true if the user may open that page;  can("fees.collect", "edit"): true if the user may change things there
// - can("fees"): true if the user may open at least one page of that module (the sidebar uses this)
// - scopeOf("fees.collect"): "all" if the user may work in every campus, "own" for the own campus only
// - canEditCampus("fees.collect", x): true if the user may add / edit / delete records of campus x on that page
export function useProfile() {
  const profile = useContext(ProfileContext);
  const isAdmin = profile?.role === "admin";

  // true if the module of this page is switched off for the whole school (even the owner does not see it)
  const moduleOff = (key: string) => (profile?.disabledModules ?? []).includes(key.split(".")[0]);

  // the permission of a page: its own setting, else the old setting of its module, else the default
  function permissionOf(key: string): Permission {
    if (isAdmin) return { level: "edit", scope: "all" };
    const perms = profile?.permissions ?? {};
    return perms[key] ?? perms[key.split(".")[0]] ?? DEFAULT_PERMISSION;
  }

  // a user whose campus is "All Campuses" (or empty) is not tied to one campus, like the administrator
  const ownCampus = String(profile?.campus ?? "").trim();
  const allCampuses = isAdmin || !ownCampus || /^all\b/i.test(ownCampus);

  const ownsCampus = (c: unknown) => allCampuses || sameText(c, ownCampus);

  function can(key: string, need: "view" | "edit" = "view"): boolean {
    if (moduleOff(key)) return false;
    // a module with several pages: allowed when at least one of its pages is allowed
    const group = MODULE_GROUPS.find((g) => g.key === key);
    if (group && !(group.items.length === 1 && group.items[0].key === key)) {
      return group.items.some((i) => RANK[permissionOf(i.key).level] >= RANK[need]);
    }
    return RANK[permissionOf(key).level] >= RANK[need];
  }

  return {
    profile,
    isAdmin,
    campus: allCampuses ? "" : ownCampus,
    ownsCampus,
    can,
    moduleOff,
    scopeOf: (key: string): Scope => permissionOf(key).scope,
    canEditCampus: (key: string, c: unknown) => {
      const p = permissionOf(key);
      return !moduleOff(key) && RANK[p.level] >= RANK.edit && (p.scope === "all" || ownsCampus(c));
    },
  };
}
