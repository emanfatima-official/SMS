"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  UserPlus,
  ArrowLeft,
  User,
  Calendar,
  Contact,
  IdCard,
  BookOpen,
  GraduationCap,
  Hash,
  Home,
  Building2,
  Plus,
  RotateCcw,
  Save,
} from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { campuses as allCampuses } from "@/components/campusData";
import { GRADES } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";

// remove any "All Campuses" entry from campusData
const campuses = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full text-xs outline-none placeholder:text-slate-400 bg-transparent";
const card = "rounded-xl bg-white p-4 shadow-sm";

// Converts 24-12-2004, 24/12/2004, 24.12.2004 or 2004-12-24 to YYYY-MM-DD. Returns null if invalid.
function toISODate(value: string): string | null {
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const dt = new Date(v);
    return !isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === v ? v : null;
  }
  const m = v.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(iso);
  return !isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso ? iso : null;
}

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

const emptyForm = {
  name: "",
  father: "",
  date_of_birth: "",
  gender: "",
  phone: "",
  cnic: "",
  campus: "",
  grade: "",
  section: "",
  roll_number: "",
  registration_number: "",
  admission_date: "",
  address: "",
  previous_school: "",
  notes: "",
};

export default function NewStudent() {
  const router = useRouter();

  // the admin can add a student to any campus, a campus user only to their own campus
  const { isAdmin, campus: myCampus } = useProfile();

  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [students, setStudents] = useState<any[]>([]);

  // the campus that is really used for this student
  const campusValue = isAdmin ? form.campus : myCampus;
  const campusChoices = isAdmin ? campuses : campuses.filter((c) => sameText(c.name, myCampus));

  function update(key: keyof typeof form, value: string) {
    setForm({ ...form, [key]: value });
  }

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase.from("students").select("*");
      if (error) console.log(error);
      else setStudents(data || []);
    }
    load();
  }, []);

  // Registration Number: B-1234 for a boy, F-1234 for a girl. It never repeats an existing number.
  useEffect(() => {
    if (!form.gender) return;
    const prefix = form.gender === "Girl" ? "F" : "B";
    const used = new Set(students.map((s) => String(s.registration_number ?? "")));
    let code = "";
    do {
      code = prefix + "-" + Math.floor(1000 + Math.random() * 9000);
    } while (used.has(code));
    setForm((prev) => ({ ...prev, registration_number: code }));
  }, [form.gender, students]);

  // ---------- Real numbers for Quick Info (for the campus of this user, or all campuses for the admin) ----------
  const scoped = students.filter((s) => isAdmin || sameText(s.campus, myCampus));
  const total = scoped.length;
  const active = scoped.filter((s) => String(s.status || "Active").toLowerCase() === "active").length;
  const newAdm = scoped.filter((s) => String(s.status || "").toLowerCase() === "new admission").length;

  const sectionOptions = Array.from(
    new Set(["A", "B", "C", "D", ...students.map((s) => String(s.section ?? "").trim()).filter(Boolean)])
  ).sort();

  async function handleSave() {
    if (!form.name.trim() || !form.father.trim()) return alert("Full Name and Father Name are required.");
    if (!form.gender) return alert("Please select a Gender.");
    if (!campusValue) return alert("Please select a Campus.");
    if (!form.grade) return alert("Please select a Class.");

    let dob: string | null = null;
    if (form.date_of_birth.trim()) {
      dob = toISODate(form.date_of_birth);
      if (!dob) return alert("Please enter a valid Date of Birth, for example 24-12-2004.");
    }
    let admDate: string | null = null;
    if (form.admission_date.trim()) {
      admDate = toISODate(form.admission_date);
      if (!admDate) return alert("Please enter a valid Admission Date, for example 01-04-2025.");
    }

    // warn about a duplicate student
    const dup = students.some(
      (s) =>
        sameText(s.name, form.name) &&
        sameText(s.father_name ?? s.father, form.father) &&
        sameText(s.campus, campusValue) &&
        s.grade === form.grade &&
        sameText(s.section, form.section)
    );
    if (dup && !confirm("A student with the same name, father name, class, section and campus already exists. Save anyway?")) return;

    setSaving(true);
    const { error } = await supabase.from("students").insert({
      name: form.name.trim(),
      father: form.father.trim(),
      father_name: form.father.trim(),
      date_of_birth: dob,
      gender: form.gender,
      phone: form.phone.trim(),
      cnic: form.cnic.trim(),
      campus: campusValue,
      grade: form.grade,
      section: form.section.trim(),
      roll_number: form.roll_number.trim(),
      registration_number: form.registration_number,
      admission_date: admDate,
      address: form.address.trim(),
      previous_school: form.previous_school.trim(),
      notes: form.notes,
      status: "Active",
    });
    setSaving(false);
    if (error) {
      alert("Could not save: " + error.message);
      return;
    }
    router.push("/students");
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      {/* Title row */}
      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-full bg-blue-100 text-brand">
            <UserPlus className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-navy">Add New Student</h1>
            <p className="text-xs text-muted">Fill in the student details below to register a new student in the system.</p>
          </div>
        </div>
        <Link href="/students" className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-navy">
          <ArrowLeft className="size-4" /> Back to Students
        </Link>
      </section>

      <section className="grid grid-cols-[1.6fr_1fr] gap-3">
        {/* Left column */}
        <div className="flex flex-col gap-3">
          {/* Personal Information */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <User className="size-4" /> Personal Information
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>Full Name *</label>
                <div className={field}><User className="size-3.5 text-muted" /><input className={input} placeholder="Enter student full name" value={form.name} onChange={(e) => update("name", e.target.value)} /></div>
              </div>
              <div>
                <label className={label}>Father Name *</label>
                <div className={field}><User className="size-3.5 text-muted" /><input className={input} placeholder="Enter father name" value={form.father} onChange={(e) => update("father", e.target.value)} /></div>
              </div>
              <div>
                <label className={label}>Date of Birth</label>
                <div className={field}><Calendar className="size-3.5 text-muted" /><input className={input} inputMode="numeric" placeholder="DD-MM-YYYY" value={form.date_of_birth} onChange={(e) => update("date_of_birth", e.target.value)} /></div>
              </div>
              <div>
                <label className={label}>Gender *</label>
                <div className={field}>
                  <Contact className="size-3.5 text-muted" />
                  <select className={input} value={form.gender} onChange={(e) => update("gender", e.target.value)}>
                    <option value="">Select gender</option>
                    <option value="Boy">Boy</option>
                    <option value="Girl">Girl</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={label}>Phone Number</label>
                <div className={field}><Contact className="size-3.5 text-muted" /><input className={input} placeholder="Enter phone number" value={form.phone} onChange={(e) => update("phone", e.target.value)} /></div>
              </div>
              <div>
                <label className={label}>CNIC / B-Form No.</label>
                <div className={field}><IdCard className="size-3.5 text-muted" /><input className={input} placeholder="Enter CNIC or B-Form number" value={form.cnic} onChange={(e) => update("cnic", e.target.value)} /></div>
              </div>
            </div>
          </div>

          {/* Academic Information */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <BookOpen className="size-4" /> Academic Information
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>Campus *</label>
                <div className={field}>
                  <Building2 className="size-3.5 text-muted" />
                  <select className={input} value={campusValue} disabled={!isAdmin} onChange={(e) => update("campus", e.target.value)}>
                    {isAdmin && <option value="">Select campus</option>}
                    {campusChoices.map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={label}>Class *</label>
                <div className={field}>
                  <GraduationCap className="size-3.5 text-muted" />
                  <select className={input} value={form.grade} onChange={(e) => update("grade", e.target.value)}>
                    <option value="">Select class</option>
                    {GRADES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={label}>Section <span className="font-normal text-muted">(select or type)</span></label>
                <div className={field}>
                  <Contact className="size-3.5 text-muted" />
                  <input className={input} list="new-student-sections" placeholder="Select or type section" value={form.section} onChange={(e) => update("section", e.target.value)} />
                  <datalist id="new-student-sections">
                    {sectionOptions.map((s) => <option key={s} value={s} />)}
                  </datalist>
                </div>
              </div>
              <div>
                <label className={label}>Roll Number</label>
                <div className={field}><Hash className="size-3.5 text-muted" /><input className={input} placeholder="Enter roll number" value={form.roll_number} onChange={(e) => update("roll_number", e.target.value)} /></div>
              </div>
              <div>
                <label className={label}>Registration Number</label>
                <div className={field}><IdCard className="size-3.5 text-muted" /><input className={input + " font-semibold text-navy"} placeholder="Select gender first" value={form.registration_number} readOnly /></div>
              </div>
              <div>
                <label className={label}>Admission Date</label>
                <div className={field}><Calendar className="size-3.5 text-muted" /><input className={input} inputMode="numeric" placeholder="DD-MM-YYYY" value={form.admission_date} onChange={(e) => update("admission_date", e.target.value)} /></div>
              </div>
            </div>
          </div>

          {/* Additional Information */}
          <div className={card}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <Plus className="size-4" /> Additional Information
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>Address</label>
                <div className={field}><Home className="size-3.5 text-muted" /><input className={input} placeholder="Enter residential address" value={form.address} onChange={(e) => update("address", e.target.value)} /></div>
              </div>
              <div>
                <label className={label}>Previous School</label>
                <div className={field}><Building2 className="size-3.5 text-muted" /><input className={input} placeholder="Enter previous school name" value={form.previous_school} onChange={(e) => update("previous_school", e.target.value)} /></div>
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button type="button" onClick={() => setForm(emptyForm)} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              <RotateCcw className="size-4" /> Reset
            </button>
          </div>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-3">
          <div className={card}>
            <h3 className="mb-3 text-sm font-semibold text-navy">Student Photo</h3>
            <div className="flex flex-col items-center gap-3">
              <div className="grid size-28 place-items-center rounded-full bg-slate-100 text-slate-300">
                <User className="size-12" />
              </div>
              <button type="button" className="rounded-lg bg-brand px-4 py-2 text-xs text-white">Upload Photo</button>
              <span className="text-[0.65rem] text-muted">JPG, PNG (Max 2MB)</span>
            </div>
          </div>

          <div className={card}>
            <h3 className="mb-2 text-sm font-semibold text-navy">Quick Info</h3>
            <div className="flex flex-col text-xs">
              {[
                ["Total Students", total.toLocaleString()],
                ["Active Students", active.toLocaleString()],
                ["New Admissions", newAdm.toLocaleString()],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-slate-100 py-2 last:border-0">
                  <span className="text-muted">{k}</span>
                  <b className="text-navy">{v}</b>
                </div>
              ))}
            </div>
          </div>

          <div className={card}>
            <h3 className="mb-2 text-sm font-semibold text-navy">Notes</h3>
            <textarea
              className="h-24 w-full resize-none rounded-lg border border-slate-300 p-2 text-xs outline-none"
              placeholder="Enter any notes (optional)..."
              value={form.notes}
              onChange={(e) => update("notes", e.target.value)}
            />
          </div>

          <div className="flex gap-2">
            <Link href="/students" className="flex flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white py-2 text-xs text-navy">
              Cancel
            </Link>
            <button type="button" onClick={handleSave} disabled={saving} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand py-2 text-xs text-white disabled:opacity-60">
              <Save className="size-4" /> {saving ? "Saving..." : "Save Student"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}