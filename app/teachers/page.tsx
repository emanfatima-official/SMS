"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, useRef, ReactNode } from "react";
import {
  Bell,
  Search,
  Building2,
  Calendar,
  Clock,
  Download,
  Upload,
  ChevronDown,
  Users,
  UserRound,
  UserPlus,
  Zap,
  Wallet,
  Eye,
  Pencil,
  MoreHorizontal,
  FileText,
  BarChart3,
  PieChart,
  List,
  Activity,
  Info,
  X,
  Lock,
} from "lucide-react";
import Link from "next/link";
import { campuses as allCampuses } from "@/components/campusData";
import { supabase } from "@/components/supabaseClient";
import { useProfile } from "@/components/profileContext";

const campuses = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));

type Row = Record<string, any>;

interface Teacher {
  id: string;
  name: string;
  empId: string;
  gender: "Male" | "Female" | "";
  designation: string;
  subject: string;
  status: string;
  campus: string;
  created: string;
    raw: Row;
  kind: "Teacher" | "Staff";
}

const card = "rounded-xl border border-slate-100 bg-white p-3 shadow-sm";
const field = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none";
const STATUSES = ["Active", "On Leave", "Inactive"];
const avatarColors = ["#1a6dff", "#12c47a", "#f5a623", "#ef4444", "#9b4dff", "#0ea5e9", "#14b8a6", "#ec4899"];

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
const realId = (id: string) => id.replace(/^staff-/, "");
function normGender(g: unknown): "Male" | "Female" | "" {
  const v = String(g ?? "").trim().toLowerCase();
  if (["male", "m", "boy"].includes(v)) return "Male";
  if (["female", "f", "girl"].includes(v)) return "Female";
  return "";
}
function statusClass(s: string) {
  const v = s.toLowerCase();
  if (v === "active") return "bg-emerald-100 text-emerald-700";
  if (v === "on leave") return "bg-amber-100 text-amber-700";
  return "bg-slate-200 text-slate-600";
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQ) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function pct(n: number, total: number) {
  return total ? (n / total) * 100 : 0;
}
function fmtDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function when(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) + ", " + d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div className={"max-h-[88vh] w-full overflow-y-auto rounded-xl bg-white p-4 shadow-xl " + (wide ? "max-w-4xl" : "max-w-lg")}>
        <div className="mb-3 flex items-center">
          <h3 className="mr-auto text-sm font-semibold text-navy">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="size-5 text-slate-700" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// the fields of the Edit window: the same fields as the Add Teacher and Add Supporting Staff pages
type EField = { key: string; label: string; type?: "text" | "date" | "select" | "number"; req?: boolean; options?: string[]; span?: number };
const campusNames = campuses.map((c) => c.name);

const TEACHER_SECTIONS: { title: string; fields: EField[] }[] = [
  {
    title: "Personal Information",
    fields: [
      { key: "name", label: "Full Name", req: true },
      { key: "father_name", label: "Father / Husband Name", req: true },
      { key: "date_of_birth", label: "Date of Birth", type: "date", req: true },
      { key: "gender", label: "Gender", type: "select", req: true, options: ["Male", "Female"] },
      { key: "religion", label: "Religion", type: "select", options: ["Islam", "Christianity", "Hinduism", "Other"] },
      { key: "cnic", label: "CNIC No.", req: true },
      { key: "phone", label: "Phone Number", req: true },
      { key: "email", label: "Email Address" },
      { key: "marital_status", label: "Marital Status", type: "select", options: ["Single", "Married", "Other"] },
    ],
  },
  {
    title: "Professional Information",
    fields: [
      { key: "employee_id", label: "Employee ID" },
      { key: "designation", label: "Designation", type: "select", req: true, options: ["Principal", "Vice Principal", "Senior Teacher", "Teacher", "Junior Teacher"] },
      { key: "department", label: "Department", type: "select", req: true, options: ["Science", "Arts", "General", "Computer", "Languages"] },
      { key: "subject", label: "Subjects", req: true },
      { key: "assigned_classes", label: "Assigned Classes" },
      { key: "class_teacher_of", label: "Class Teacher Of" },
      { key: "qualification", label: "Highest Qualification", req: true },
      { key: "experience_years", label: "Experience (Years)", type: "number" },
      { key: "joining_date", label: "Joining Date", type: "date", req: true },
      { key: "employment_type", label: "Employment Type", type: "select", req: true, options: ["Full-time", "Part-time"] },
      { key: "salary", label: "Monthly Salary (PKR)", type: "number", req: true },
      { key: "previous_institute", label: "Previous Institute" },
    ],
  },
  {
    title: "Additional Information",
    fields: [
      { key: "campus", label: "Campus", type: "select", req: true, options: campusNames },
      { key: "status", label: "Status", type: "select", options: STATUSES },
      { key: "emergency_contact", label: "Emergency Contact" },
      { key: "address", label: "Residential Address", span: 3 },
    ],
  },
];

const STAFF_ROLES = ["Clerk", "Peon", "Guard", "Driver", "Cleaner", "Gardener", "Lab Attendant", "Other"];
const STAFF_SECTIONS: { title: string; fields: EField[] }[] = [
  {
    title: "Personal Information",
    fields: [
      { key: "name", label: "Full Name", req: true },
      { key: "father_name", label: "Father / Husband Name" },
      { key: "gender", label: "Gender", type: "select", req: true, options: ["Male", "Female"] },
      { key: "cnic", label: "CNIC No." },
      { key: "phone", label: "Phone Number", req: true },
    ],
  },
  {
    title: "Job Information",
    fields: [
      { key: "designation", label: "Role / Designation", type: "select", req: true, options: STAFF_ROLES },
      { key: "joining_date", label: "Joining Date", type: "date" },
      { key: "employment_type", label: "Employment Type", type: "select", options: ["Full Time", "Part Time", "Contract", "Daily Wages"] },
      { key: "salary", label: "Monthly Salary (PKR)", type: "number", req: true },
      { key: "campus", label: "Campus", type: "select", req: true, options: campusNames },
      { key: "status", label: "Status", type: "select", options: STATUSES },
    ],
  },
  {
    title: "Additional Information",
    fields: [
      { key: "address", label: "Residential Address" },
      { key: "emergency_contact", label: "Emergency Contact" },
    ],
  },
];

// CNIC: 35103-5432123-4 and phone: 0306-4430079, written the same way as on the Add pages
const formatCnic = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return d.slice(0, 5) + "-" + d.slice(5);
  return d.slice(0, 5) + "-" + d.slice(5, 12) + "-" + d.slice(12);
};
const formatPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length <= 4 ? d : d.slice(0, 4) + "-" + d.slice(4);
};
const formatters: Record<string, (v: string) => string> = { cnic: formatCnic, phone: formatPhone, emergency_contact: formatPhone };

export default function TeacherDashboard() {
  // the admin sees every campus, a campus user sees only their own campus
  const { profile, isAdmin, campus: myCampus, ownsCampus } = useProfile();
  // the admin and the All-Campuses account may choose any campus
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));

  const [rows, setRows] = useState<Row[]>([]);
  const [staffRows, setStaffRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  const [campusSel, setCampusSel] = useState<string | null>(null);
  const campus = campusSel ?? (/^\s*all\b/i.test(myCampus || "") ? "" : myCampus); // shuru mein apna campus, baad mein koi bhi dekh sakte hain
  const campusChoices = campuses;

  const [gender, setGender] = useState("");
  // the subject chosen in the Teachers List ("" = all subjects)
  const [subjectSel, setSubjectSel] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showRange, setShowRange] = useState(false);
  const [search, setSearch] = useState("");
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);
  const [menuId, setMenuId] = useState<string | null>(null);

  const [modal, setModal] = useState<null | "view" | "form">(null);
  const [active, setActive] = useState<Teacher | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  // the list is shown separately: teachers and supporting staff
  const [listTab, setListTab] = useState<"Teacher" | "Staff">("Teacher");
  const [busy, setBusy] = useState(false);

  async function loadData() {
    setLoading(true);
    const [t, s] = await Promise.all([
      supabase.from("teachers").select("*"),
      supabase.from("staff").select("*"),
    ]);
    if (t.error) console.log(t.error);
    else setRows((t.data || []) as Row[]);
    if (!s.error) setStaffRows((s.data || []) as Row[]);
    setLoading(false);
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [campus, gender, fromDate, toDate, search, perPage, listTab, subjectSel]);

  // ---------- Detect real column names ----------
  const sample = rows[0];
  const pick = (opts: string[], fallback: string) => (sample ? opts.find((k) => k in sample) : undefined) || fallback;
  const nameKey = pick(["name", "full_name", "teacher_name"], "name");
  const empKey = pick(["employee_id", "emp_id", "teacher_id", "employee_no"], "employee_id");
  const designationKey = pick(["designation", "position", "role"], "designation");
  const subjectKey = pick(["subject", "subjects"], "subject");

  const teachers: Teacher[] = rows.map((r) => ({
    id: String(r.id),
    name: String(r[nameKey] ?? "Unnamed teacher"),
    empId: String(r[empKey] ?? ""),
    gender: normGender(r.gender),
    designation: String(r[designationKey] ?? ""),
    subject: String(r[subjectKey] ?? ""),
    status: String(r.status || "Active"),
    campus: String(r.campus ?? ""),
    created: String(r.created_at ?? ""),
    raw: r,
    kind: "Teacher",
  }));

  // ---------- Filters ----------
  const fromStart = fromDate ? new Date(fromDate + "T00:00:00").getTime() : null;
  const toEnd = toDate ? new Date(toDate + "T23:59:59").getTime() : null;
  const inRange = (created: string) => {
    if (!fromStart && !toEnd) return true;
    if (!created) return true;
    const ts = new Date(created).getTime();
    return (!fromStart || ts >= fromStart) && (!toEnd || ts <= toEnd);
  };
  const base = teachers.filter((t) => (!campus || sameText(t.campus, campus)) && inRange(t.created));
  const scoped = base.filter((t) => !gender || t.gender === gender);
    const staffList: Teacher[] = staffRows.map((r) => ({
    id: "staff-" + String(r.id),
    name: String(r.name ?? "Unnamed staff"),
    empId: String(r.employee_id ?? ""),
    gender: normGender(r.gender),
    designation: String(r.designation ?? ""),
    subject: "",
    status: String(r.status || "Active"),
    campus: String(r.campus ?? ""),
    created: String(r.created_at ?? ""),
    raw: r,
    kind: "Staff",
  }));
  const allPeople: Teacher[] = [
    ...scoped,
    ...staffList.filter((t) => (!campus || sameText(t.campus, campus)) && inRange(t.created) && (!gender || t.gender === gender)),
  ];

  const total = scoped.length;
  const male = scoped.filter((t) => t.gender === "Male").length;
  const female = scoped.filter((t) => t.gender === "Female").length;
  const supporting = staffRows.filter((r) => !campus || sameText(r.campus, campus)).length;

  const malePct = pct(male, male + female);
  const femalePct = male + female ? 100 - malePct : 0;
  const donut = male + female ? `conic-gradient(#1a8cff 0 ${malePct}%, #ff3d9a ${malePct}% 100%)` : "#e2e8f0";

  // ---------- Staff by campus ----------
  const byCampus = campusChoices.map((c) => {
    const list = teachers.filter((t) => sameText(t.campus, c.name) && inRange(t.created));
    return { name: c.name, male: list.filter((t) => t.gender === "Male").length, female: list.filter((t) => t.gender === "Female").length };
  });
  const barMax = Math.max(5, ...byCampus.flatMap((c) => [c.male, c.female]));
  const axis = [0, 1, 2, 3, 4].map((i) => Math.round((barMax / 4) * i));

  // ---------- List ----------
  const q = search.trim().toLowerCase();
  const teacherCount = allPeople.filter((t) => t.kind === "Teacher").length;
  const staffCount = allPeople.filter((t) => t.kind === "Staff").length;
  // a teacher may have more than one subject written like "Maths, Physics", so every subject is a separate choice
  const subjectsOf = (t: Teacher) => t.subject.split(/[,/&;]+/).map((x) => x.trim()).filter(Boolean);
  const subjectChoices = Array.from(
    new Map(allPeople.filter((t) => t.kind === "Teacher").flatMap(subjectsOf).map((x) => [x.toLowerCase(), x] as [string, string])).values()
  ).sort((a, b) => a.localeCompare(b));
  const filtered = allPeople.filter(
    (t) => t.kind === listTab && (listTab !== "Teacher" || !subjectSel || subjectsOf(t).some((x) => x.toLowerCase() === subjectSel.toLowerCase())) && (!q || [t.name, t.empId, t.designation, t.subject, String(t.raw.phone ?? "")].some((v) => v.toLowerCase().includes(q)))
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * perPage, currentPage * perPage);

  const activity = teachers
    .filter((t) => t.created)
    .sort((a, b) => (a.created < b.created ? 1 : -1))
    .slice(0, 5);

  // ---------- Actions ----------
  function openAdd() {
    setEditingId(null);
    setForm({ campus: campus || "", status: "Active" });
    setModal("form");
  }
  function openEdit(t: Teacher) {
    if (!ownsCampus(t.campus)) return alert("You can only edit teachers from your own campus.");
    setMenuId(null);
    const sections = t.kind === "Staff" ? STAFF_SECTIONS : TEACHER_SECTIONS;
    const next: Record<string, string> = {};
    sections.forEach((sec) =>
      sec.fields.forEach((f) => {
        const v = t.raw[f.key];
        next[f.key] = v === null || v === undefined ? "" : f.type === "date" ? String(v).slice(0, 10) : String(v);
      })
    );
    next.gender = normGender(t.raw.gender) || next.gender;
    next.campus = t.campus;
    next.status = t.status || "Active";
    setEditingId(t.id);
    setForm(next);
    setModal("form");
  }
  function openView(t: Teacher) {
    setActive(t);
    setModal("view");
  }

  async function saveTeacher() {
    const isStaffEdit = !!editingId && editingId.startsWith("staff-");
    const sections = isStaffEdit ? STAFF_SECTIONS : TEACHER_SECTIONS;
    const fields = sections.flatMap((x) => x.fields);
    const val = (k: string) => String(form[k] ?? "").trim();
    if (!val("name")) return alert("Name is required.");
    // a campus user can only save teachers into their own campus
    const saveCampus = seeAll ? form.campus : myCampus;
    if (!saveCampus) return alert("Please select a campus.");
    if (!ownsCampus(saveCampus)) return alert("You can only save teachers into your own campus.");
    // the numbers must be written the same way as on the Add pages
    const digits = (k: string) => val(k).replace(/\D/g, "").length;
    if (val("cnic") && digits("cnic") !== 13) return alert("CNIC must have 13 digits (e.g. 00000-0000000-0).");
    if (val("phone") && digits("phone") !== 11) return alert("Phone number must have 11 digits (e.g. 0000-0000000).");
    if (val("emergency_contact") && digits("emergency_contact") !== 11) return alert("Emergency contact must have 11 digits (e.g. 0000-0000000).");
    // the required fields of the Add page: an old record may not have them all, so the user can still save
    const missing = fields.filter((f) => f.req && !(f.key === "campus" ? saveCampus : val(f.key)));
    if (missing.length > 0 && !confirm("These required fields are empty: " + missing.map((m) => m.label).join(", ") + ".\n\nSave anyway?")) return;

    const payload: Row = {};
    fields.forEach((f) => {
      if (f.key === "campus") return;
      const v = val(f.key);
      payload[f.key] = f.type === "number" ? Number(v) || 0 : f.type === "date" ? v || null : (f.key === "email" || f.key === "cnic") && !String(v).trim() ? null : v;
    });
    payload.campus = saveCampus;
    payload.status = val("status") || "Active";
    if (!isStaffEdit && !payload.employee_id) payload.employee_id = "T-" + String(Date.now()).slice(-6);

    setBusy(true);
    const table = isStaffEdit ? "staff" : "teachers";
    const { data: saved, error } = editingId
      ? await supabase.from(table).update(payload).eq("id", realId(editingId)).select("id")
      : await supabase.from("teachers").insert(payload).select("id");
    setBusy(false);
    if (error) return alert("Could not save: " + error.message);
    if (!saved || saved.length === 0) return alert("Not saved: the database did not allow this change (permission / RLS).");
    setModal(null);
    loadData();
  }

  async function setStatus(t: Teacher, status: string) {
        if (!ownsCampus(t.campus)) return alert("You can only change the status of teachers from your own campus.");
    setMenuId(null);
    const isStaff = t.id.startsWith("staff-");
    const { error } = await supabase.from(isStaff ? "staff" : "teachers").update({ status }).eq("id", t.id.replace(/^staff-/, ""));
    if (error) return alert("Could not change status: " + error.message);
    loadData();
  }

  async function deleteTeacher(t: Teacher) {
        if (!ownsCampus(t.campus)) return alert("You can only delete teachers from your own campus.");
    setMenuId(null);
    if (!confirm(`Delete teacher "${t.name}"? This cannot be undone.`)) return;
    const isStaff = t.id.startsWith("staff-");
    const { error } = await supabase.from(isStaff ? "staff" : "teachers").delete().eq("id", t.id.replace(/^staff-/, ""));
    if (error) return alert("Could not delete: " + error.message);
    loadData();
  }
  const importRef = useRef<HTMLInputElement>(null);

  async function importCSV(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) return alert("Please choose a .csv file.");

    const table = parseCsv(await file.text());
    if (table.length < 2) return alert("The file has no data rows.");

    const head = table[0].map((h) => h.trim().toLowerCase().replace(/[^a-z]/g, ""));
    const col = (names: string[]) => head.findIndex((h) => names.includes(h));
    const iName = col(["name", "fullname", "teachername"]);
    const iEmp = col(["employeeid", "empid", "teacherid"]);
    const iGender = col(["gender"]);
    const iDesig = col(["designation", "position", "role"]);
    const iSubject = col(["subject", "subjects"]);
    const iStatus = col(["status"]);
    const iCampus = col(["campus"]);
    if (iName < 0) return alert('The file needs a "Name" column in the first row.');

    const seen = new Set(teachers.map((t) => t.empId.trim().toLowerCase()).filter(Boolean));
    const toInsert: Row[] = [];
    let noName = 0;
    let dup = 0;
    let noCampus = 0;

    for (const r of table.slice(1)) {
      const cell = (i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
      const name = cell(iName);
      if (!name) {
        noName++;
        continue;
      }
      const emp = cell(iEmp);
      if (emp && seen.has(emp.toLowerCase())) {
        dup++;
        continue;
      }
      // a campus user can only import teachers into their own campus
      const c = seeAll ? campuses.find((x) => sameText(x.name, cell(iCampus)))?.name || campus : myCampus;
      if (!c) {
        noCampus++;
        continue;
      }
      if (emp) seen.add(emp.toLowerCase());
      toInsert.push({
        [nameKey]: name,
        [empKey]: emp,
        gender: normGender(cell(iGender)),
        [designationKey]: cell(iDesig),
        [subjectKey]: cell(iSubject),
        status: STATUSES.find((s) => sameText(s, cell(iStatus))) || "Active",
        campus: c,
      });
    }

    if (toInsert.length === 0) {
      return alert(`Nothing to import. Skipped: ${noName} without name, ${dup} duplicate ID, ${noCampus} without a valid campus.`);
    }
    setBusy(true);
    const { error } = await supabase.from("teachers").insert(toInsert);
    setBusy(false);
    if (error) return alert("Import failed: " + error.message);
    alert(`${toInsert.length} teacher(s) imported. Skipped: ${noName} without name, ${dup} duplicate ID, ${noCampus} without a valid campus.`);
    loadData();
  }
  function exportCSV() {
    if (filtered.length === 0) return alert("There is nothing to export.");
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const isStaffList = listTab === "Staff";
    const header = isStaffList
      ? ["Name", "Gender", "Designation", "Phone", "Employment Type", "Status", "Campus"]
      : ["Name", "Employee ID", "Gender", "Designation", "Subject", "Status", "Campus"];
    const lines = filtered.map((t) =>
      (isStaffList
        ? [t.name, t.gender, t.designation, t.raw.phone, t.raw.employment_type, t.status, t.campus]
        : [t.name, t.empId, t.gender, t.designation, t.subject, t.status, t.campus]
      ).map(esc).join(",")
    );
    const blob = new Blob(["\uFEFF" + [header.map(esc).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isStaffList ? "staff.csv" : "teachers.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const show = (n: number) => (loading ? "-" : n.toLocaleString());

  const statCards = [
    { title: "Total Teachers", value: show(total), sub: "", icon: Users, bg: "bg-blue-100", color: "text-slate-700", tc: "text-navy" },
    { title: "Male", value: show(male), sub: `(${malePct.toFixed(1)}%)`, icon: UserRound, bg: "bg-sky-100", color: "text-blue-600", tc: "text-navy" },
    { title: "Female", value: show(female), sub: `(${femalePct.toFixed(1)}%)`, icon: UserRound, bg: "bg-pink-100", color: "text-pink-500", tc: "text-pink-500" },
    { title: "Supporting Staff", value: show(supporting), sub: "", icon: Users, bg: "bg-emerald-100", color: "text-emerald-600", tc: "text-navy" },
  ];

  return (
        <main className="flex flex-col gap-2.5 px-3 pb-3 pt-2">
      

      {/* Title row */}
      <section className="flex items-start justify-between gap-3">
        <div>
                    <h1 className="text-4xl font-bold leading-tight text-navy">Teacher Dashboard</h1>
          <p className="text-xs text-slate-700">Manage your teaching staff, classes and examination details across all campuses.</p>
        </div>
                <div className="flex flex-col items-end gap-2.5">
          <div className="flex items-center gap-2">
            <div className="grid size-9 place-items-center rounded-full bg-navy text-sm text-white">
              {(profile?.fullName || "A").trim()[0]?.toUpperCase()}
            </div>
            <div className="leading-tight">
              <b className="text-sm text-navy">{profile?.fullName || "Admin"}</b>
              <small className="block text-[0.7rem] text-slate-700">{isAdmin ? "Administrator" : "Campus Staff"}</small>
            </div>
          </div>
          <div className="flex items-center gap-4 text-[0.7rem] text-slate-700">
            <span className="flex items-center gap-1.5"><Calendar className="size-4" />{now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}</span>
            <span className="flex items-center gap-1.5"><Clock className="size-4" />{now ? now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
            <label className="relative flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-white shadow-sm">
              <Building2 className="size-4" />
                          <select className="cursor-pointer appearance-none bg-transparent pr-6 text-xs font-semibold text-white outline-none" value={campus || ""} onChange={(e) => setCampusSel(e.target.value)}>
                <option value="" className="text-navy">All Campuses</option>
                {campuses.map((c) => <option key={c.name} value={c.name} className="text-navy">{c.name}</option>)}
              </select>
                           <ChevronDown className="pointer-events-none absolute right-3 size-4" />
            </label>
            
          </div>
          <div className="flex items-center gap-2">
            <input ref={importRef} type="file" accept=".csv" className="hidden" onChange={importCSV} />
            <button type="button" onClick={() => importRef.current?.click()} disabled={busy} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-sm disabled:opacity-60">
              <Upload className="size-4" /> Import
            </button>
            <button type="button" onClick={exportCSV} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-sm">
              <Download className="size-4" /> Export
            </button>
          </div>
        </div>
      </section>

      {/* Gender + date filters */}
      <section className="grid grid-cols-2 gap-5">
        <div>
          <label className="mb-0.5 block text-base font-semibold text-navy">Gender</label>
          <select className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none" value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="">All</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </div>
        <div className="relative">
          <label className="mb-0.5 block text-base font-semibold text-navy">Date</label>
          <button type="button" onClick={() => setShowRange(!showRange)} className="flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-left text-sm text-slate-700">
            <Calendar className="size-4" />
            <span>
              {fromDate || toDate ? `${fromDate ? fmtDate(fromDate) : "Start"} - ${toDate ? fmtDate(toDate) : "Any"}` : "Select dates"}
            </span>
          </button>
          {showRange && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowRange(false)} />
              <div className="absolute left-0 top-full z-20 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                <label className="mb-1 block text-[0.7rem] font-semibold text-navy">From</label>
                <input
                  type="date"
                  aria-label="From date"
                  className={field + " mb-3 w-full"}
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(e) => setFromDate(e.target.value)}
                />
                <label className="mb-1 block text-[0.7rem] font-semibold text-navy">To</label>
                <input
                  type="date"
                  aria-label="To date"
                  className={field + " w-full"}
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(e) => setToDate(e.target.value)}
                />
                <div className="mt-3 flex items-center justify-between">
                  <button type="button" onClick={() => { setFromDate(""); setToDate(""); }} className="text-xs font-semibold text-slate-700">Clear</button>
                  <button type="button" onClick={() => setShowRange(false)} className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">Done</button>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Stats */}
      <section className="grid grid-cols-4 gap-3">
        {statCards.map((s) => (
          <div key={s.title} className="flex items-center gap-4 rounded-xl border border-slate-100 bg-white px-5 py-5 shadow-sm">
            <div className={"grid size-12 shrink-0 place-items-center rounded-full " + s.bg}>
              <s.icon className={"size-5 " + s.color} />
            </div>
            <div className="leading-tight">
              <h4 className={"text-base font-semibold " + s.tc}>{s.title}</h4>
              <div className="text-[1.65rem] font-bold text-navy">{s.value}</div>
              {s.sub && <div className="text-[0.65rem] text-slate-700">{s.sub}</div>}
            </div>
          </div>
        ))}
      </section>

      {/* Charts + list (one grid so the columns line up) */}
      <section className="grid grid-cols-[444fr_563fr_236fr] gap-2.5">
        {/* Staff by gender */}
        <div className={card}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><PieChart className="size-4 text-slate-700" /> Staff by Gender</h3>
          <div className="flex items-center justify-around">
            <div className="grid size-[8.5rem] shrink-0 place-items-center rounded-full" style={{ background: donut }}>
              <span className="grid size-[5.4rem] place-content-center rounded-full bg-white text-center text-[0.6rem] text-slate-700">
                <b className="text-2xl leading-none text-navy">{male + female}</b>
                Total Staff
              </span>
            </div>
            <ul className="space-y-2.5 text-sm">
              <li className="flex items-center gap-3 text-slate-700"><i className="size-3 rounded-full bg-[#1a8cff]" /> Male <b className="ml-auto pl-6 text-navy">{male}</b> <span>{malePct.toFixed(1)}%</span></li>
              <li className="flex items-center gap-3 text-slate-700"><i className="size-3 rounded-full bg-[#ff3d9a]" /> Female <b className="ml-auto pl-6 text-navy">{female}</b> <span>{femalePct.toFixed(1)}%</span></li>
            </ul>
          </div>
        </div>

        {/* Staff by campus */}
        <div className={card}>
          <div className="mb-1 flex items-center">
            <h3 className="mr-auto flex items-center gap-2 text-sm font-semibold text-navy"><BarChart3 className="size-4 text-slate-700" /> Staff by Campus</h3>
            <span className="mr-3 flex items-center gap-1 text-[0.65rem] text-slate-700"><i className="size-2 rounded-full bg-[#1a6dff]" /> Male</span>
            <span className="flex items-center gap-1 text-[0.65rem] text-slate-700"><i className="size-2 rounded-full bg-[#ff3d9a]" /> Female</span>
          </div>
          <div className="flex gap-2">
            <div className="flex h-[7.5rem] flex-col-reverse justify-between text-[0.6rem] text-slate-700">
              {axis.map((a) => <span key={a}>{a}</span>)}
            </div>
            <div className="flex flex-1 flex-col">
              <div className="flex h-[7.5rem] items-end justify-around gap-2 border-b border-l border-slate-200 px-2">
                {byCampus.map((c) => (
                  <div key={c.name} className="flex h-full flex-1 items-end justify-center gap-1">
                    <div className="flex h-full w-8 flex-col items-center justify-end">
                      <b className="text-[0.6rem] text-navy">{c.male}</b>
                      <div className="w-full rounded-t bg-[#1a6dff]" style={{ height: (c.male / barMax) * 85 + "%" }} />
                    </div>
                    <div className="flex h-full w-8 flex-col items-center justify-end">
                      <b className="text-[0.6rem] text-navy">{c.female}</b>
                      <div className="w-full rounded-t bg-[#ff3d9a]" style={{ height: (c.female / barMax) * 85 + "%" }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-1 flex justify-around gap-2 px-2">
                {byCampus.map((c) => <span key={c.name} className="flex-1 text-center text-[0.62rem] leading-tight text-slate-700">{c.name}</span>)}
              </div>
            </div>
          </div>
        </div>

        {/* Quick actions */}
        <div className={card}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><Zap className="size-4 text-slate-700" /> Quick Actions</h3>
          <div className="flex flex-col gap-2">
            <Link href="/teachers/new" className="flex items-center justify-center gap-3 rounded-lg bg-sky-100 py-3 text-xs font-medium text-slate-700 hover:bg-sky-200">
              <UserPlus className="size-5" /> Add Teacher
            </Link>
            <Link href="/teachers/staff/new" className="flex items-center justify-center gap-3 rounded-lg bg-emerald-100 py-3 text-xs font-medium text-emerald-700 hover:bg-emerald-200">
              <Users className="size-5" /> Add Supporting Staff
            </Link>
            <Link href="/teachers/salary" className="flex items-center justify-center gap-3 rounded-lg bg-pink-100 py-3 text-xs font-medium text-pink-600 hover:bg-pink-200">
              <Wallet className="size-5" /> Salary Record
            </Link>
          </div>
        </div>

        {/* Teachers list and Supporting staff list (shown separately) */}
        <div className={card + " col-span-full"}>
          <div className="mb-2 flex items-center gap-3">
            <div className="mr-auto flex items-center gap-2">
              {([
                ["Teacher", "Teachers List", teacherCount],
                ["Staff", "Supporting Staff List", staffCount],
              ] as const).map(([k, label, n]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setListTab(k); setMenuId(null); }}
                  className={
                    "flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold " +
                    (listTab === k ? "bg-brand text-white" : "border border-slate-300 bg-white text-navy hover:bg-blue-50")
                  }
                >
                  {k === "Teacher" ? <List className="size-4" /> : <Users className="size-4" />} {label}
                  <span className={"rounded-full px-2 py-0.5 text-[0.65rem] " + (listTab === k ? "bg-white/25" : "bg-slate-100")}>{loading ? "-" : n}</span>
                </button>
              ))}
            </div>
            {listTab === "Teacher" && (
              <div className={field + " flex items-center gap-2"}>
                <select className="bg-transparent text-[0.7rem] text-navy outline-none" value={subjectSel} onChange={(e) => setSubjectSel(e.target.value)} aria-label="Filter by subject">
                  <option value="">All Subjects</option>
                  {subjectChoices.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </div>
            )}
            <div className={field + " flex w-72 items-center gap-2"}>
              <Search className="size-3.5 text-slate-700" />
              <input
                className="w-full bg-transparent text-[0.7rem] outline-none"
                placeholder={listTab === "Staff" ? "Search by Name, Designation or Phone..." : "Search by Name, ID, Designation, or Subject..."}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button type="button" onClick={() => { setSearch(""); setGender(""); setFromDate(""); setToDate(""); setSubjectSel(""); }} className="text-[0.7rem] font-medium text-slate-700">View All →</button>
          </div>

          <table className="w-full text-left text-[0.72rem]">
            <thead className="bg-blue-50">
              <tr>
                {(listTab === "Staff"
                  ? ["Name", "Gender", "Designation", "Phone", "Employment", "Status", "Actions"]
                  : ["Name", "Employee ID", "Gender", "Designation", "Subject", "Status", "Actions"]
                ).map((h) => <th key={h} className="px-2 py-1.5 font-medium text-navy">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={7} className="p-4 text-center text-slate-700">Loading...</td></tr>}
              {!loading && pageRows.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-slate-700">{listTab === "Staff" ? "No supporting staff found." : "No teachers found."}</td></tr>}
              {pageRows.map((t) => (
                <tr key={t.id} className="border-b border-slate-100">
                  <td className="px-2 py-1">
                    <div className="flex items-center gap-2 text-slate-700">
                      <span className="grid size-7 place-items-center rounded-full text-[0.65rem] font-bold text-white" style={{ background: avatarColors[(t.name.charCodeAt(0) || 0) % avatarColors.length] }}>
                        {t.name.trim()[0]?.toUpperCase() || "T"}
                      </span>
                      {t.name}
                    </div>
                  </td>
                  {listTab === "Teacher" && <td className="px-2 py-1">{t.empId || "-"}</td>}
                  <td className="px-2 py-1">
                    {t.gender ? (
                      <span className={"rounded-full px-3 py-0.5 " + (t.gender === "Female" ? "bg-pink-100 text-pink-600" : "bg-sky-100 text-blue-600")}>{t.gender}</span>
                    ) : "-"}
                  </td>
                  <td className="px-2 py-1 text-slate-700">{t.designation || "-"}</td>
                  {listTab === "Teacher" ? (
                    <td className="px-2 py-1 text-slate-700">{t.subject || "-"}</td>
                  ) : (
                    <>
                      <td className="px-2 py-1 text-slate-700">{String(t.raw.phone ?? "") || "-"}</td>
                      <td className="px-2 py-1 text-slate-700">{String(t.raw.employment_type ?? "") || "-"}</td>
                    </>
                  )}
                  <td className="px-2 py-1"><span className={"rounded-full px-3 py-0.5 " + statusClass(t.status)}>{t.status}</span></td>
                  <td className="relative px-2 py-1">
                    <span className="flex items-center gap-2">
                      <button type="button" onClick={() => openView(t)} aria-label="View" className="grid size-7 place-items-center rounded-full bg-sky-100 text-slate-700"><Eye className="size-3.5" /></button>
                      {ownsCampus(t.campus) ? (
                        <>
                          <button type="button" onClick={() => openEdit(t)} aria-label="Edit" className="grid size-7 place-items-center rounded-full bg-sky-100 text-slate-700"><Pencil className="size-3.5" /></button>
                          <button type="button" onClick={() => setMenuId(menuId === t.id ? null : t.id)} aria-label="More actions" className="grid size-7 place-items-center rounded-full bg-sky-100 text-slate-700"><MoreHorizontal className="size-3.5" /></button>
                        </>
                      ) : (
                        <span title="View only (from another campus)" className="grid size-7 place-items-center"><Lock className="size-3.5 text-slate-300" /></span>
                      )}
                    </span>
                    {menuId === t.id && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setMenuId(null)} />
                        <div className="absolute right-2 top-9 z-20 w-40 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                          {STATUSES.map((st) => (
                            <button key={st} type="button" onClick={() => setStatus(t, st)} className="block w-full px-3 py-1.5 text-left text-xs text-navy hover:bg-blue-50">Mark as {st}</button>
                          ))}
                          <button type="button" onClick={() => deleteTeacher(t)} className="block w-full px-3 py-1.5 text-left text-xs text-red-500 hover:bg-red-50">{t.kind === "Staff" ? "Delete staff" : "Delete teacher"}</button>
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-2 flex items-center justify-between text-[0.7rem] text-slate-700">
            <span className="flex items-center gap-2">
              <Info className="size-4" />
              Showing {filtered.length === 0 ? 0 : (currentPage - 1) * perPage + 1} - {Math.min(currentPage * perPage, filtered.length)} of {filtered.length} {listTab === "Staff" ? "staff" : "teachers"}
            </span>
            <div className="flex items-center gap-2">
              <span>Rows per page</span>
              <select className={field + " py-1"} value={perPage} onChange={(e) => setPerPage(Number(e.target.value))}>
                {[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-md border border-slate-300 px-2 py-0.5 disabled:opacity-40">‹</button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((n) => n === 1 || n === totalPages || Math.abs(n - currentPage) <= 1)
                .map((n, i, arr) => (
                  <span key={n} className="flex items-center gap-2">
                    {i > 0 && n - arr[i - 1] > 1 && <span>...</span>}
                    <button type="button" onClick={() => setPage(n)} className={"rounded-md border px-2 py-0.5 " + (n === currentPage ? "border-brand bg-brand text-white" : "border-slate-300 text-navy")}>{n}</button>
                  </span>
                ))}
              <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-md border border-slate-300 px-2 py-0.5 disabled:opacity-40">›</button>
            </div>
          </div>
        </div>
      </section>

      {/* View teacher */}
      {modal === "view" && active && (
        <Modal title="Teacher Details" onClose={() => setModal(null)}>
          <div className="flex flex-col text-xs">
            {Object.entries(active.raw)
              .filter(([k]) => k !== "id")
              .map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-2 last:border-0">
                  <span className="capitalize text-slate-700">{k.replace(/_/g, " ")}</span>
                  <b className="text-right text-navy">{v === null || v === "" ? "-" : String(v)}</b>
                </div>
              ))}
          </div>
          <div className="mt-4 flex justify-end">
            {ownsCampus(active.campus) && <button type="button" onClick={() => openEdit(active)} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white">Edit</button>}
          </div>
        </Modal>
      )}

      {/* Add / edit: the same fields as the Add Teacher / Add Supporting Staff pages */}
      {modal === "form" && (() => {
        const isStaffForm = !!editingId && editingId.startsWith("staff-");
        const sections = isStaffForm ? STAFF_SECTIONS : TEACHER_SECTIONS;
        const editInput = "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-blue-500";
        const renderEditField = (f: EField) => {
          const isCampus = f.key === "campus";
          const value = isCampus ? (seeAll ? form.campus ?? "" : myCampus) : form[f.key] ?? "";
          // an old value that is not in the list is still shown (so it is not lost when saving)
          const opts = f.type === "select" ? Array.from(new Set([...(f.options || []), ...(value ? [value] : [])])) : [];
          return (
            <div key={f.key} className={f.span === 3 ? "col-span-3" : f.span === 2 ? "col-span-2" : ""}>
              <label className="mb-1 block text-xs font-semibold text-navy">
                {f.label}
                {f.req && <span className="text-red-500"> *</span>}
              </label>
              {f.type === "select" ? (
                <select
                  className={editInput + (isCampus && !seeAll ? " cursor-not-allowed bg-slate-100" : "")}
                  value={value}
                  disabled={isCampus && !seeAll}
                  onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                >
                  <option value="">Select {f.label.toLowerCase()}</option>
                  {opts.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input
                  className={editInput}
                  type={f.type || "text"}
                  min={f.type === "number" ? 0 : undefined}
                  inputMode={formatters[f.key] ? "numeric" : undefined}
                  maxLength={f.key === "cnic" ? 15 : f.key === "phone" || f.key === "emergency_contact" ? 12 : undefined}
                  value={value}
                  onChange={(e) => {
                    const v = formatters[f.key] ? formatters[f.key](e.target.value) : e.target.value;
                    setForm((p) => ({ ...p, [f.key]: v }));
                  }}
                />
              )}
            </div>
          );
        };
        return (
          <Modal title={editingId ? (isStaffForm ? "Edit Supporting Staff" : "Edit Teacher") : "Add Teacher"} onClose={() => setModal(null)} wide>
            <div className="flex flex-col gap-4">
              {sections.map((sec) => (
                <div key={sec.title}>
                  <div className="mb-2 rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-bold text-navy">{sec.title}</div>
                  <div className="grid grid-cols-3 gap-3">{sec.fields.map(renderEditField)}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs text-navy">Cancel</button>
              <button type="button" onClick={saveTeacher} disabled={busy} className="rounded-lg bg-brand px-4 py-1.5 text-xs text-white disabled:opacity-60">
                {busy ? "Saving..." : editingId ? "Save Changes" : "Add Teacher"}
              </button>
            </div>
          </Modal>
        );
      })()}
    </main>
  );
}