"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, RotateCcw, FileBadge, Clock, User, Building2, UsersRound, Wallet, StickyNote, Zap, Send, Printer, CheckCircle2, Plus, Pencil, X } from "lucide-react";
import { supabase } from "@/components/supabaseClient";
import { GRADES } from "@/components/gradeData";
import { campuses as allCampuses } from "@/components/campusData";
import { SPECIAL_CATEGORIES, isSpecial } from "@/components/feeRules";
import { currentPeriods } from "@/components/feeGenerator";
import ChallanSheet, { challanNo, ChallanData } from "@/components/ChallanSheet";
import { useProfile } from "@/components/profileContext";
import { useFeatures } from "@/components/useFeatures";

// remove any "All Campuses" entry from campusData
const campuses = allCampuses.filter((c) => !/^\s*all\b/i.test(c.name));

const field = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs";
const label = "mb-1 block text-xs font-medium text-navy";
const input = "w-full text-xs outline-none placeholder:text-slate-400 bg-transparent";
const card = "rounded-xl bg-white p-4 shadow-sm";

// the id of a fee change request that is waiting for the owner is kept here,
// so the page can continue after a refresh
const PENDING_KEY = "pendingFeeRequest";

type Fees = { registration_fee: number; monthly_fee: number; annual_charges: number };
const FEE_LABELS: [keyof Fees, string][] = [
  ["registration_fee", "Registration Fee"],
  ["monthly_fee", "Monthly Fee"],
  ["annual_charges", "Annual Charges"],
];
const toFees = (f: any): Fees => ({
  registration_fee: Number(f?.registration_fee) || 0,
  monthly_fee: Number(f?.monthly_fee) || 0,
  annual_charges: Number(f?.annual_charges) || 0,
});
const sumFees = (f: Fees) => f.registration_fee + f.monthly_fee + f.annual_charges;
const rs = (n: number) => "Rs " + Math.round(n).toLocaleString("en-US");

// discount = percent of the total fee, only for a special category
const calcConcession = (category: string, percent: string, gross: number) =>
  isSpecial(category) ? Math.round((gross * Math.min(100, Math.max(0, Number(percent) || 0))) / 100) : 0;

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

// Every new application starts with this status. It is shown on the page and saved to the database.
const NEW_STATUS = "Pending";
const statusColor: Record<string, string> = {
  Pending: "text-orange-500",
  Approved: "text-emerald-600",
  Rejected: "text-red-500",
};

// Converts 24-12-2004, 24/12/2004, 24.12.2004 or 2004-12-24 to YYYY-MM-DD. Returns null for an invalid date.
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

// Reads the highest Application ID from the database and returns the next one, like APP-0005
async function fetchNextAppNumber(): Promise<string> {
  const { data } = await supabase.from("applications").select("application_number");
  const highest = (data || []).reduce(
    (max: number, r: { application_number: string | null }) =>
      Math.max(max, parseInt(String(r.application_number ?? "").replace(/\D/g, ""), 10) || 0),
    0
  );
  return "APP-" + String(highest + 1).padStart(4, "0");
}

// Takes the registration number of the most recently added application and adds 1.
// Girls get the prefix F and boys get M, but the number sequence is shared (F-1006, M-1007, F-1008).
// It also checks that the number is not already used by any student or application.
async function fetchNextRegNumber(gender: string): Promise<string> {
  const prefix = gender === "Female" || gender === "Girl" ? "F" : "M";
  const { data } = await supabase
    .from("applications")
    .select("registration_number")
    .not("registration_number", "is", null)
    .neq("registration_number", "")
    .order("created_at", { ascending: false })
    .limit(1);
  const digits = String(data?.[0]?.registration_number ?? "").replace(/\D/g, "");
  let n = (parseInt(digits, 10) || 0) + 1;
  for (let i = 0; i < 100; i++) {
    const num = String(n).padStart(digits.length, "0");
    const codes = ["F-" + num, "M-" + num, "B-" + num];
    const [a, s] = await Promise.all([
      supabase.from("applications").select("id").in("registration_number", codes).limit(1),
      supabase.from("students").select("id").in("registration_number", codes).limit(1),
    ]);
    if (!a.data?.length && !s.data?.length) return prefix + "-" + num;
    n++;
  }
  return prefix + "-" + n;
}

// All roll numbers already used by students and applications (read page by page, 1000 rows at a time)
async function fetchAllRolls(): Promise<string[]> {
  const out: string[] = [];
  for (const [table, col] of [["students", "roll_number"], ["applications", "roll_no"]] as const) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select(col).range(from, from + 999);
      if (error || !data) break;
      for (const r of data as any[]) out.push(String(r[col] ?? "").trim());
      if (data.length < 1000) break;
    }
  }
  return out;
}

// Next roll number: 5 digits = the last two digits of the admission year + a 3 digit number (2026: 26001, 26002 ... 26999; 2027: 27001 ...).
// It starts again from 001 every year and never repeats an existing roll number. Returns "" when the 999 numbers of the year are used up.
function nextRoll(rolls: string[]): string {
  const yy = String(new Date().getFullYear()).slice(-2);
  const used = new Set(rolls);
  let max = 0;
  for (const v of rolls) if (new RegExp("^" + yy + "\\d{3}$").test(v)) max = Math.max(max, Number(v.slice(2)));
  let n = max + 1;
  while (n <= 999 && used.has(yy + String(n).padStart(3, "0"))) n++;
  return n > 999 ? "" : yy + String(n).padStart(3, "0");
}

const emptyForm = {
  name: "", date_of_birth: "", gender: "", cnic: "", mobile_number: "", email: "", previous_school: "",
  grade: "", section: "", campus: "", branch: "Pattoki", admission_type: "", roll_no: "", session_year: "",
  registration_number: "", father_name: "", mother_name: "", guardian_phone: "", relation: "",
  registration_fee: "", monthly_fee: "", annual_charges: "", special_category: "", discount_percent: "",
  remarks: "", notes: "",
};

export default function NewApplication() {
  const router = useRouter();

  // the admin can choose any campus, a campus user can only admit students into their own campus
  const { profile, isAdmin, campus: myCampus } = useProfile();

  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [classesList, setClassesList] = useState<{ grade: string; section: string }[]>([]);
  const [appId, setAppId] = useState("");
  const [structure, setStructure] = useState<Record<string, any>>({});
  // the percent of every special category, set by the owner in Settings
  const [discounts, setDiscounts] = useState<Record<string, number>>({});
  const [challan, setChallan] = useState<ChallanData | null>(null);
  const [copies, setCopies] = useState(3);
  // the number of challan copies it starts with is chosen by the owner in Settings > Feature Settings
  const { features, loaded: featuresLoaded } = useFeatures();
  useEffect(() => {
    if (featuresLoaded) setCopies(features.challan_copies);
  }, [featuresLoaded, features.challan_copies]);
  // the owner can switch the special category discount off in Settings > Feature Settings
  const discountOn = features.special_discount;

  // fee editing and the owner approval
  const [feeEdit, setFeeEdit] = useState(false);
  const [waiting, setWaiting] = useState<null | { id: string; name: string; grade: string; orig: Fees; next: Fees; remarks: string }>(null);
  const [approvalNote, setApprovalNote] = useState("");
  const finalizing = useRef(false);

  // the campus that is really used for this application
  const campusValue = isAdmin ? form.campus : myCampus;
  const campusChoices = isAdmin ? campuses : campuses.filter((c) => sameText(c.name, myCampus));

  function update(key: keyof typeof form, value: string) {
    setForm({ ...form, [key]: value });
  }

  useEffect(() => {
    supabase.from("classes").select("grade, section").then(({ data, error }) => {
      if (!error && data) setClassesList(data as { grade: string; section: string }[]);
    });
  }, []);

  // the fee of every class, from the Fee Structure page
  useEffect(() => {
    supabase.from("fee_structure").select("*").then(({ data, error }) => {
      if (error) {
        console.log(error);
        return;
      }
      const m: Record<string, any> = {};
      (data || []).forEach((r: any) => (m[r.grade] = r));
      setStructure(m);
    });
  }, []);

  // the percent of every special category (the owner sets it once in Settings)
  useEffect(() => {
    supabase.from("special_category_discounts").select("category,percent").then(({ data }) => {
      const m: Record<string, number> = {};
      (data || []).forEach((r: any) => (m[r.category] = Number(r.percent) || 0));
      setDiscounts(m);
    });
  }, []);

  // when the class is chosen, the fees are filled in from the Fee Structure
  useEffect(() => {
    const row = structure[form.grade];
    const val = (n: unknown) => (Number(n) > 0 ? String(Number(n)) : "");
    setForm((prev) => ({
      ...prev,
      registration_fee: row ? val(row.registration_fee) : "",
      monthly_fee: row ? val(row.monthly_fee) : "",
      annual_charges: row ? val(row.annual_charges) : "",
    }));
  }, [form.grade, structure]);

  // the Admission Session / Year comes from the current Academic Year (set by the owner in Settings)
  const [currentYear, setCurrentYear] = useState("");
  useEffect(() => {
    supabase
      .from("academic_years")
      .select("name")
      .eq("is_current", true)
      .maybeSingle()
      .then(({ data }) => setCurrentYear(data?.name || ""));
  }, []);
  useEffect(() => {
    if (currentYear && form.session_year !== currentYear) setForm((prev) => ({ ...prev, session_year: currentYear }));
  }, [currentYear, form.session_year]);

  // the next Application ID, read from the database
  useEffect(() => {
    fetchNextAppNumber().then(setAppId);
  }, []);

  // the roll number fills itself (and again after Reset)
  const [rolls, setRolls] = useState<string[] | null>(null);
  useEffect(() => {
    fetchAllRolls().then(setRolls);
  }, []);
  useEffect(() => {
    if (rolls && !form.roll_no) setForm((prev) => (prev.roll_no ? prev : { ...prev, roll_no: nextRoll(rolls) }));
  }, [rolls, form.roll_no]);

  // when the gender is chosen, the next number in the sequence is shown with F (female) or M (male)
  useEffect(() => {
    if (!form.gender) return;
    fetchNextRegNumber(form.gender).then((code) => setForm((prev) => ({ ...prev, registration_number: code })));
  }, [form.gender]);

  // if a request was waiting for the owner when the page was closed, continue it
  useEffect(() => {
    const id = typeof window !== "undefined" ? localStorage.getItem(PENDING_KEY) : null;
    if (!id) return;
    supabase
      .from("fee_change_requests")
      .select("*")
      .eq("id", id)
      .single()
      .then(({ data }) => {
        if (!data || data.finalized) {
          localStorage.removeItem(PENDING_KEY);
          return;
        }
        setWaiting({
          id: data.id,
          name: data.student_name,
          grade: data.grade,
          orig: toFees(data.original_fees),
          next: toFees(data.new_fees),
          remarks: String(data.payload?.form?.remarks ?? ""),
        });
      });
  }, []);

  // while waiting, check the owner's decision every 4 seconds
  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    async function check() {
      if (!waiting) return;
      const { data } = await supabase.from("fee_change_requests").select("*").eq("id", waiting.id).single();
      if (stop || !data) return;
      if (data.status === "Approved" || data.status === "Rejected") await finalizeRequest(data);
    }
    check();
    const t = setInterval(check, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

  const sectionsForGrade = Array.from(
    new Set(classesList.filter((c) => c.grade === form.grade).map((c) => c.section))
  );

  // original fees (Fee Structure) and the fees that are in the form now
  const origRow = structure[form.grade];
  const orig = toFees(origRow);
  const cur = toFees(form);
  const origGross = sumFees(orig);
  const grossFee = sumFees(cur);
  const concession = calcConcession(discountOn ? form.special_category : "", form.discount_percent, grossFee);
  const totalFee = grossFee - concession;
  const feesChanged =
    !!form.grade &&
    (orig.registration_fee !== cur.registration_fee || orig.monthly_fee !== cur.monthly_fee || orig.annual_charges !== cur.annual_charges);
  // the owner can switch the approval off in Settings > Feature Settings
  const needsApproval = feesChanged && !isAdmin && features.fee_change_approval;

  function cancelFeeEdit() {
    const val = (n: number) => (n > 0 ? String(n) : "");
    setFeeEdit(false);
    setForm((prev) => ({
      ...prev,
      registration_fee: val(orig.registration_fee),
      monthly_fee: val(orig.monthly_fee),
      annual_charges: val(orig.annual_charges),
    }));
  }

  // saves the application, the student, the fee records and shows the challan
  async function persistApplication(data0: typeof emptyForm, campusName: string, fees: Fees): Promise<boolean> {
    setSaving(true);
    // read the roll numbers again, in case another student was added in the meantime
    const freshRolls = await fetchAllRolls();
    const rollToSave = !data0.roll_no || freshRolls.includes(data0.roll_no) ? nextRoll(freshRolls) : data0.roll_no;
    if (!rollToSave) {
      setSaving(false);
      alert("All 999 roll numbers of this year are used.");
      return false;
    }
    if (data0.roll_no && rollToSave !== data0.roll_no) alert("Roll number " + data0.roll_no + " was just taken by another student, so " + rollToSave + " is used instead.");
    const data = { ...data0, roll_no: rollToSave };
    const gross = sumFees(fees);
    const concessionAmount = calcConcession(discountOn ? data.special_category : "", data.discount_percent, gross);
    const dob = data.date_of_birth ? toISODate(data.date_of_birth) : null;

    // read the Application ID again, in case another application was saved in the meantime
    const applicationNumber = await fetchNextAppNumber();
    const category = discountOn && isSpecial(data.special_category) ? data.special_category : "None";

    const { error: applicationError } = await supabase.from("applications").insert({
      application_number: applicationNumber,
      name: data.name,
      grade: data.grade,
      campus: campusName,
      status: NEW_STATUS,
      date_of_birth: dob,
      gender: data.gender,
      cnic: data.cnic,
      mobile_number: data.mobile_number,
      email: data.email,
      previous_school: data.previous_school,
      section: data.section,
      branch: data.branch,
      admission_type: data.admission_type,
      roll_no: data.roll_no,
      session_year: data.session_year,
      registration_number: data.registration_number,
      father_name: data.father_name,
      mother_name: data.mother_name,
      guardian_phone: data.guardian_phone,
      relation: data.relation,
      registration_fee: fees.registration_fee,
      monthly_fee: fees.monthly_fee,
      annual_charges: fees.annual_charges,
      special_category: category,
      concession: concessionAmount,
      remarks: data.remarks,
      notes: data.notes,
    });

    if (applicationError) {
      setSaving(false);
      alert("Could not save: " + applicationError.message);
      return false;
    }

    const { data: newStudent, error: studentError } = await supabase
      .from("students")
      .insert({
        name: data.name,
        father: data.father_name,
        father_name: data.father_name,
        grade: data.grade,
        section: data.section,
        campus: campusName,
        gender: data.gender,
        status: "New Admission",
        date_of_birth: dob,
        phone: data.mobile_number,
        cnic: data.cnic,
        roll_number: data.roll_no,
        admission_date: new Date().toISOString().slice(0, 10),
        previous_school: data.previous_school,
        registration_number: data.registration_number,
        special_category: category,
        concession: concessionAmount,
      })
      .select("id")
      .single();

    if (studentError || !newStudent) {
      setSaving(false);
      alert("The application was saved, but there was a problem adding the student to the Students List: " + (studentError?.message || "unknown error"));
      router.push("/admissions");
      return true;
    }

    // create the fee records of this student, so they show up in Collect Fee
    // Registration Fee and Annual Charges belong to the session, Monthly Fee belongs to the month
    const today = new Date().toISOString().slice(0, 10);
    const per = currentPeriods();
    const base = [
      { fee_type: "Registration Fee", amount: fees.registration_fee, period: per.session },
      { fee_type: "Monthly Fee", amount: fees.monthly_fee, period: per.month },
      { fee_type: "Annual Charges", amount: fees.annual_charges, period: per.session },
    ];

    // the discount is taken off the Monthly Fee first, then the next fees if that is not enough
    let left = concessionAmount;
    ["Monthly Fee", "Registration Fee", "Annual Charges"].forEach((type) => {
      const line = base.find((b) => b.fee_type === type);
      if (line && left > 0 && line.amount > 0) {
        const cut = Math.min(left, line.amount);
        line.amount -= cut;
        left -= cut;
      }
    });
    const feeLines = base.filter((f) => f.amount > 0);

    if (feeLines.length > 0) {
      const { error: feeError } = await supabase.from("student_fees").insert(
        feeLines.map((f) => ({
          student_id: newStudent.id,
          student_name: data.name,
          grade: data.grade,
          roll_no: data.roll_no,
          campus: campusName,
          fee_type: f.fee_type,
          amount: f.amount,
          paid_amount: 0,
          status: "Pending",
          due_date: today,
          period: f.period,
        }))
      );
      if (feeError) alert("The application and student were saved, but the fee records could not be created: " + feeError.message + ". You can add them from Collect Fee.");
    }

    // show the fee challan of this student on this same screen
    const challanTotal = feeLines.reduce((s, f) => s + f.amount, 0);
    setChallan({
      no: challanNo(String(newStudent.id)),
      studentName: data.name,
      registrationNo: data.registration_number,
      rollNo: data.roll_no,
      className: data.grade,
      fatherName: data.father_name,
      campusLabel: /campus/i.test(campusName) ? campusName : campusName + " Campus",
      dueDate: today,
      heads: feeLines.map((f) => ({ name: f.fee_type, amount: f.amount })),
      total: challanTotal,
      special: isSpecial(category) ? { category, concession: concessionAmount } : null,
      // the remarks are printed at the bottom of the challan
      remarks: String(data.remarks ?? "").trim(),
    });
    setSaving(false);
    window.scrollTo({ top: 0 });
    return true;
  }

  // the owner has decided: save with the new fees (approved) or the original fees (not approved)
  async function finalizeRequest(req: any) {
    if (finalizing.current) return;
    finalizing.current = true;

    // only one browser tab can take this request, so the application is never saved twice
    const { data: claimed } = await supabase
      .from("fee_change_requests")
      .update({ finalized: true })
      .eq("id", req.id)
      .eq("finalized", false)
      .select("id");
    if (!claimed || claimed.length === 0) {
      finalizing.current = false;
      return;
    }

    localStorage.removeItem(PENDING_KEY);
    const approved = req.status === "Approved";
    setWaiting(null);
    setApprovalNote(
      approved
        ? "The owner approved the new fees, so the edited fees were saved."
        : "The owner did not approve the change, so the original fees were saved."
    );

    const ok = await persistApplication(req.payload.form, req.payload.campus, toFees(approved ? req.new_fees : req.original_fees));
    if (!ok) {
      // let the page try again after a refresh
      await supabase.from("fee_change_requests").update({ finalized: false }).eq("id", req.id);
      localStorage.setItem(PENDING_KEY, req.id);
      alert("The owner's decision was received, but the application could not be saved. Please refresh this page to try again.");
    }
    finalizing.current = false;
  }

  async function sendForApproval(fees: Fees) {
    setSaving(true);
    // the whole form (including the Remarks) is stored in payload.form,
    // so the owner can read the remarks from payload.form.remarks
    const { data, error } = await supabase
      .from("fee_change_requests")
      .insert({
        student_name: form.name,
        grade: form.grade,
        campus: campusValue,
        requested_by: profile?.fullName || "",
        original_fees: orig,
        new_fees: fees,
        payload: { form, campus: campusValue },
        status: "Pending",
        finalized: false,
      })
      .select("id")
      .single();
    setSaving(false);
    if (error || !data) {
      alert("Could not send the request to the owner: " + (error?.message || "unknown error"));
      return;
    }
    localStorage.setItem(PENDING_KEY, data.id);
    setWaiting({ id: data.id, name: form.name, grade: form.grade, orig, next: fees, remarks: form.remarks });
    window.scrollTo({ top: 0 });
  }

  async function cancelRequest() {
    if (!waiting) return;
    const { data, error } = await supabase
      .from("fee_change_requests")
      .update({ status: "Cancelled", finalized: true })
      .eq("id", waiting.id)
      .eq("status", "Pending")
      .select("id");
    if (error) return alert("Could not cancel the request: " + error.message);
    if (!data || data.length === 0) return alert("The owner has already decided on this request. Please wait a moment.");
    localStorage.removeItem(PENDING_KEY);
    setWaiting(null);
  }

  async function handleSave() {
    if (!form.name || !form.grade) {
      alert("Full Name and Class Applying For are required.");
      return;
    }
    if (origGross <= 0) {
      alert("The fee of " + form.grade + " is not set yet. Please set it in Fee Management > Fee Structure first.");
      return;
    }
    if (grossFee <= 0) {
      alert("The total fee cannot be zero.");
      return;
    }
    if (!campusValue) {
      alert("Please select a Campus.");
      return;
    }
    if (!form.section) {
      alert("Please select a section. If the list is empty, create a section for this class in Classes first.");
      return;
    }
    if (!form.gender) {
      alert("Please select a Gender.");
      return;
    }
    const dob = form.date_of_birth ? toISODate(form.date_of_birth) : null;
    if (form.date_of_birth && !dob) {
      alert("Date of Birth is not valid. Please use dd-mm-yyyy, for example 24-12-2004.");
      return;
    }

    // changed fees of a campus user need the owner's approval first
    if (needsApproval) {
      await sendForApproval(cur);
      return;
    }
    await persistApplication(form, campusValue, cur);
  }

  function resetForm() {
    setFeeEdit(false);
    setForm(emptyForm);
  }

  function addAnother() {
    setChallan(null);
    setApprovalNote("");
    setRolls(null);
    fetchAllRolls().then(setRolls);
    resetForm();
    fetchNextAppNumber().then(setAppId);
  }

  const text = (key: keyof typeof form, lbl: string, ph: string, extra?: string) => (
    <div>
      <label className={label}>{lbl}</label>
      <div className={field}><input className={input + (extra ? " " + extra : "")} placeholder={ph} value={form[key]} onChange={(e) => update(key, e.target.value)} /></div>
    </div>
  );

  // the fee boxes are filled from the Fee Structure, they can be changed only after clicking Edit Fees
  const money = (key: keyof Fees, lbl: string) => (
    <div>
      <label className={label}>{lbl}</label>
      <div className={field + (feeEdit ? " bg-white ring-2 ring-blue-300" : " bg-slate-50")}>
        <span className="text-muted">Rs</span>
        <input
          className={input + " font-medium text-navy"}
          placeholder="0"
          inputMode="decimal"
          value={form[key]}
          readOnly={!feeEdit}
          onChange={(e) => update(key, e.target.value.replace(/[^\d.]/g, ""))}
        />
      </div>
    </div>
  );

  // ---------- Waiting for the owner ----------
  if (waiting) {
    return (
      <main className="flex flex-col gap-4 p-4">
        <section className={card + " mx-auto w-full max-w-2xl"}>
          <div className="flex items-center gap-3">
            <div className="grid size-12 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-600"><Clock className="size-6" /></div>
            <div>
              <h1 className="text-lg font-bold text-navy">Waiting for owner approval</h1>
              <p className="text-xs text-muted">
                The owner has been asked to approve the new fees of {waiting.name} ({waiting.grade}). This page checks by itself every few seconds.
                If you leave this page, open Add New Application again and it will continue from here.
              </p>
            </div>
          </div>

          <table className="mt-4 w-full text-left text-xs">
            <thead className="bg-blue-50">
              <tr>
                {["Fee", "Original", "Requested"].map((h) => <th key={h} className="p-2 font-semibold text-navy">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {FEE_LABELS.map(([k, l]) => (
                <tr key={k} className="border-b border-slate-100">
                  <td className="p-2 text-navy">{l}</td>
                  <td className="p-2 text-muted">{rs(waiting.orig[k])}</td>
                  <td className={"p-2 font-medium " + (waiting.orig[k] !== waiting.next[k] ? "text-amber-600" : "text-navy")}>{rs(waiting.next[k])}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="p-2 text-navy">Total</td>
                <td className="p-2 text-muted">{rs(sumFees(waiting.orig))}</td>
                <td className="p-2 text-navy">{rs(sumFees(waiting.next))}</td>
              </tr>
            </tbody>
          </table>

          {waiting.remarks.trim() && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <b className="block text-navy">Remarks sent to the owner</b>
              <span className="whitespace-pre-line text-slate-700">{waiting.remarks}</span>
            </div>
          )}

          <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-[0.7rem] text-navy">
            If the owner approves, the new fees are saved and the challan is made. If the owner does not approve, the original fees are saved.
          </p>

          <div className="mt-4 flex justify-end">
            <button type="button" onClick={cancelRequest} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              Cancel Request
            </button>
          </div>
        </section>
      </main>
    );
  }

  // ---------- After submit: the fee challan of the new student ----------
  if (challan) {
    return (
      <main className="flex flex-col gap-4 p-4">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 print:hidden">
          <div className="flex items-center gap-3 text-emerald-800">
            <CheckCircle2 className="size-8 shrink-0" />
            <div>
              <h1 className="text-lg font-bold">Application submitted</h1>
              <p className="text-xs">
                {challan.studentName} has been added to the Students List with the status &quot;New Admission&quot;. The fee challan is below. Print it and give it to the parent.
                The admission will be approved once the Registration Fee and Annual Charges are paid in full.
              </p>
              {approvalNote && <p className="mt-1 text-xs font-semibold">{approvalNote}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-navy outline-none" value={copies} onChange={(e) => setCopies(Number(e.target.value))}>
              <option value={1}>1 Copy</option>
              <option value={2}>2 Copies</option>
              <option value={3}>3 Copies</option>
            </select>
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-xs font-medium text-white hover:opacity-90">
              <Printer className="size-4" /> Print Challan
            </button>
            <button type="button" onClick={addAnother} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              <Plus className="size-4" /> Add Another Application
            </button>
            <Link href="/admissions" className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs text-navy">
              <ArrowLeft className="size-4" /> Back to Applications
            </Link>
          </div>
        </section>

        <ChallanSheet data={challan} copies={copies} />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-3 p-4">
      <Link href="/admissions" className="flex w-fit items-center gap-1 text-xs text-muted hover:text-brand">
        <ArrowLeft className="size-4" /> Back to Applications
      </Link>

      <section className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-white"><FileBadge className="size-5" /></div>
          <div>
            <h1 className="text-xl font-bold text-navy">Add New Admission Application</h1>
            <p className="text-xs text-muted">Fill in all the details below to submit a new admission request.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={resetForm} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-navy">
            <RotateCcw className="size-4" /> Reset Form
          </button>
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
            <FileBadge className="size-4 text-brand" />
            <div><div className="text-[0.6rem] text-muted">Application ID</div><b>{appId || "..."}</b></div>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
            <Clock className={"size-4 " + (statusColor[NEW_STATUS] || "text-slate-500")} />
            <div><div className="text-[0.6rem] text-muted">Status</div><b className={statusColor[NEW_STATUS] || "text-slate-500"}>{NEW_STATUS}</b></div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-[1.4fr_1fr] gap-3">
        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><User className="size-4" /> Student Information</h3>
          <div className="grid grid-cols-3 gap-3">
            {text("name", "Full Name *", "Enter student full name")}
            <div>
              <label className={label}>Date of Birth *</label>
              <div className={field}><input type="text" inputMode="numeric" className={input} placeholder="dd-mm-yyyy" value={form.date_of_birth} onChange={(e) => update("date_of_birth", e.target.value)} /></div>
            </div>
            <div>
              <label className={label}>Gender *</label>
              <div className={field}>
                <select className={input} value={form.gender} onChange={(e) => update("gender", e.target.value)}>
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>
            </div>
            {text("cnic", "CNIC / B-Form No.", "Enter CNIC or B-Form number")}
            {text("mobile_number", "Mobile Number *", "Enter mobile number")}
            {text("email", "Email Address", "Enter email address")}
            {text("previous_school", "Previous School (if any)", "Enter previous school name")}
            <div>
              <label className={label}>Class Applying For *</label>
              <div className={field}>
                <select className={input} value={form.grade} onChange={(e) => { setForm({ ...form, grade: e.target.value, section: "" }); setFeeEdit(false); }}>
                  <option value="">Select class</option>
                  {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Section *</label>
              <div className={field}>
                <select className={input} value={form.section} onChange={(e) => update("section", e.target.value)} disabled={!form.grade}>
                  <option value="">
                    {!form.grade ? "Select class first" : sectionsForGrade.length === 0 ? "No section found" : "Select section"}
                  </option>
                  {sectionsForGrade.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><Building2 className="size-4" /> Campus Details</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Campus *</label>
              <div className={field}>
                <select className={input} value={campusValue} disabled={!isAdmin} onChange={(e) => update("campus", e.target.value)}>
                  {isAdmin && <option value="">Select campus</option>}
                  {campusChoices.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Branch / Location *</label>
              <div className={field + " bg-slate-50"}><input className={input + " font-medium text-navy"} value="Pattoki" readOnly /></div>
            </div>
            <div>
              <label className={label}>Admission Type *</label>
              <div className={field}>
                <select className={input} value={form.admission_type} onChange={(e) => update("admission_type", e.target.value)}>
                  <option value="">Select type</option>
                  <option value="New">New</option>
                  <option value="Transfer">Transfer</option>
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Roll No.</label>
              <div className={field + " bg-slate-50"}><input className={input + " font-semibold text-navy"} placeholder="Generating..." value={form.roll_no} readOnly /></div>
            </div>
            <div>
              <label className={label}>Admission Session / Year *</label>
              <div className={field + (currentYear ? " bg-slate-50" : "")}>
                <input
                  className={input + (currentYear ? " font-medium text-navy" : "")}
                  placeholder="e.g. 2026-2027"
                  value={form.session_year}
                  readOnly={!!currentYear}
                  onChange={(e) => update("session_year", e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className={label}>Registration Number</label>
              <div className={field}><input className={input + " font-semibold text-navy"} placeholder="Select gender first" value={form.registration_number} readOnly /></div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy"><UsersRound className="size-4" /> Parent / Guardian Information</h3>
          <div className="grid grid-cols-2 gap-3">
            {text("father_name", "Father's Name *", "Enter father's name")}
            {text("mother_name", "Mother's Name", "Enter mother's name")}
            {text("guardian_phone", "Guardian Phone *", "Enter phone number")}
            {text("relation", "Relation *", "e.g. Father")}
          </div>
        </div>

        <div className={card}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-navy"><Wallet className="size-4" /> Fee Details</h3>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-violet-100 px-2 py-1 text-[0.6rem] font-semibold text-violet-700">Total fee: Rs {totalFee.toFixed(2)}</span>
              {!feeEdit ? (
                <button
                  type="button"
                  disabled={!form.grade || origGross <= 0}
                  onClick={() => setFeeEdit(true)}
                  className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[0.65rem] font-medium text-brand disabled:opacity-50"
                >
                  <Pencil className="size-3" /> Edit Fees
                </button>
              ) : (
                <button
                  type="button"
                  onClick={cancelFeeEdit}
                  className="flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[0.65rem] font-medium text-red-600"
                >
                  <X className="size-3" /> Cancel Edit
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {money("registration_fee", "Registration Fee")}
            {money("monthly_fee", "Monthly Fee")}
            {money("annual_charges", "Annual Charges")}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Special Category</label>
              <div className={field}>
                <select
                  className={input}
                  value={discountOn ? form.special_category : ""}
                  disabled={!discountOn}
                  onChange={(e) => {
                    const v = e.target.value;
                    // the percent comes from the owner's Settings
                    setForm({ ...form, special_category: v, discount_percent: v ? String(discounts[v] ?? 0) : "" });
                  }}
                >
                  <option value="">None</option>
                  {SPECIAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Discount (% off)</label>
              <div className={field + " bg-slate-50"}>
                <input
                  className={input + " font-medium text-navy"}
                  readOnly
                  placeholder={discountOn ? "Select a category first" : "Discount is switched off"}
                  value={isSpecial(form.special_category) ? form.discount_percent : ""}
                />
                <span className="text-muted">%</span>
              </div>
            </div>
            <div className="col-span-2">{text("remarks", "Remarks", "Enter remarks (optional)")}</div>
          </div>

          {!form.grade && (
            <p className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-[0.7rem] text-navy">Select a class and the fees are filled in from the Fee Structure.</p>
          )}
          {form.grade && origGross <= 0 && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[0.7rem] text-amber-700">
              The fee of {form.grade} is not set yet. Please set it in Fee Management &gt; Fee Structure.
            </p>
          )}
          {feesChanged && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[0.7rem] text-amber-800">
              The fees were changed from {rs(origGross)} to {rs(grossFee)}.{" "}
              {isAdmin
                ? "As the admin, the changed fees are saved directly."
                : needsApproval
                  ? "When you submit, a request goes to the owner together with your remarks. The application is saved only after the owner decides. If the owner approves, the changed fees are saved. If not, the original fees are saved."
                  : "The changed fees are saved directly. The owner's approval is switched off."}
            </p>
          )}
          {discountOn && isSpecial(form.special_category) && grossFee > 0 && (
            <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[0.7rem] text-emerald-700">
              Special category student: {Number(form.discount_percent) || 0}% discount = Rs {concession.toFixed(2)} is taken off the total fee (Rs {grossFee.toFixed(2)} - Rs {concession.toFixed(2)}).
            </p>
          )}
        </div>
      </section>

      <section className="grid grid-cols-[2fr_1fr] gap-3">
        <div className={card}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><StickyNote className="size-4" /> Notes / Remarks</h3>
          <textarea className="h-24 w-full resize-none rounded-lg border border-slate-300 p-2 text-xs outline-none" placeholder="Enter any additional notes or remarks..." value={form.notes} onChange={(e) => update("notes", e.target.value)} />
        </div>
        <div className={card}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><Zap className="size-4" /> Quick Actions</h3>
          <button onClick={handleSave} disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-2 text-xs text-white disabled:opacity-60">
            <Send className="size-4" /> {saving ? "Saving..." : needsApproval ? "Send for Owner Approval" : "Submit Application"}
          </button>
        </div>
      </section>
    </main>
  );
}