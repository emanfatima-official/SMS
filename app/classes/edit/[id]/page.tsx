"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, UsersRound, ClipboardList, UserCog, Save, RotateCcw, Lock } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { GRADES, gradeShort } from "@/components/gradeData";
import { useProfile } from "@/components/profileContext";

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full text-xs outline-none placeholder:text-slate-400 bg-transparent";
const card = "rounded-xl bg-white p-4 shadow-sm";
const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

interface FormState {
  name: string;
  grade: string;
  section: string;
  academic_year: string;
  teacher: string;
  status: string;
}

export default function EditClass({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { profile, isAdmin, campus: myCampus } = useProfile();
  // the admin and the All-Campuses account may change every campus
  const seeAll = isAdmin || (!!profile && (!myCampus || /^all\b/i.test(myCampus)));
  const [form, setForm] = useState<FormState | null>(null);
  const [classCampus, setClassCampus] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadClass() {
      const { data, error } = await supabase.from("classes").select("*").eq("id", id).single();
      if (error) {
        alert("Class nahi mili: " + error.message);
        return;
      }
      setClassCampus(String(data.campus ?? ""));
      setForm({
        name: data.name,
        grade: data.grade || "",
        section: data.section,
        academic_year: data.academic_year || "2025 - 2026",
        teacher: data.teacher,
        status: data.status,
      });
    }
    loadClass();
  }, [id]);

  function update(key: keyof FormState, value: string) {
    if (form) setForm({ ...form, [key]: value });
  }

  async function handleSave() {
    if (!form) return;
    if (!seeAll && norm(classCampus) !== norm(myCampus)) return alert("You can only change the classes of your own campus.");
    setSaving(true);
    const code = gradeShort(form.grade) + form.section;
    const { data: saved, error } = await supabase
      .from("classes")
      .update({
        name: form.name,
        grade: form.grade,
        section: form.section,
        academic_year: form.academic_year,
        teacher: form.teacher,
        status: form.status,
        code,
      })
      .eq("id", id)
      .select("id");
    setSaving(false);
    if (error) {
      alert("Update nahi hua: " + error.message);
      return;
    }
    if (!saved || saved.length === 0) {
      alert("Not saved: the database did not allow this change (permission / RLS).");
      return;
    }
    router.push("/classes");
  }

  if (!form) {
    return <main className="p-4 text-sm text-muted">Loading...</main>;
  }

  // a campus user cannot change the class of another campus
  if (!profile) {
    return <main className="p-4 text-sm text-muted">Loading...</main>;
  }
  if (!seeAll && norm(classCampus) !== norm(myCampus)) {
    return (
      <main className="flex flex-col gap-3 p-4">
        <Link href="/classes" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
          <ArrowLeft className="size-4" /> Back to Classes
        </Link>
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="size-4 shrink-0" />
          This class belongs to {classCampus || "another campus"}. You can only view it. Only the classes of {myCampus} can be changed.
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      <Link href="/classes" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Classes
      </Link>

      <section className="flex items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-blue-100 text-brand">
          <UsersRound className="size-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-navy">Edit Class</h1>
          <p className="text-xs text-muted">Update class information{classCampus ? ` (${classCampus})` : ""}.</p>
        </div>
      </section>

      <div className={card + " max-w-2xl"}>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
          <ClipboardList className="size-4" /> Class Information
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Class Name *</label>
            <div className={field}><input className={input} value={form.name} onChange={(e) => update("name", e.target.value)} /></div>
          </div>
          <div>
            <label className={label}>Grade Level *</label>
            <div className={field}>
              <select className={input} value={form.grade} onChange={(e) => update("grade", e.target.value)}>
                {GRADES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={label}>Section *</label>
            <div className={field}><input className={input} value={form.section} onChange={(e) => update("section", e.target.value)} /></div>
          </div>
          <div>
            <label className={label}>Academic Year</label>
            <div className={field}><input className={input} value={form.academic_year} onChange={(e) => update("academic_year", e.target.value)} /></div>
          </div>
          <div>
            <label className={label}>Status</label>
            <div className={field}>
              <select className={input} value={form.status} onChange={(e) => update("status", e.target.value)}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>

        <h3 className="mb-3 mt-4 flex items-center gap-2 text-sm font-semibold text-navy">
          <UserCog className="size-4" /> Teacher
        </h3>
        <div className={field}><input className={input} value={form.teacher} onChange={(e) => update("teacher", e.target.value)} /></div>

        <div className="mt-4 flex justify-end gap-2">
          <Link href="/classes" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
            <RotateCcw className="size-4" /> Cancel
          </Link>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs text-white disabled:opacity-60">
            <Save className="size-4" /> {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </main>
  );
}