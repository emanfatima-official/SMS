/* eslint-disable @typescript-eslint/no-explicit-any */

type Row = Record<string, any>;

// Preferred order and headings. Each entry lists the possible database column names.
const PREFERRED: { keys: string[]; label: string }[] = [
  { keys: ["name", "full_name", "student_name"], label: "Name" },
  { keys: ["father_name", "father"], label: "Father Name" },
  { keys: ["date_of_birth"], label: "Date of Birth" },
  { keys: ["gender"], label: "Gender" },
  { keys: ["phone"], label: "Phone" },
  { keys: ["cnic"], label: "CNIC / B-Form" },
  { keys: ["campus"], label: "Campus" },
  { keys: ["grade", "class", "class_name"], label: "Class" },
  { keys: ["section"], label: "Section" },
  { keys: ["roll_number", "roll_no"], label: "Roll Number" },
  { keys: ["admission_date"], label: "Admission Date" },
  { keys: ["address"], label: "Address" },
  { keys: ["previous_school"], label: "Previous School" },
  { keys: ["notes"], label: "Notes" },
  { keys: ["status"], label: "Status" },
  { keys: ["created_at"], label: "Date Added" },
];

const HIDDEN = ["id"];
const DATE_KEYS = ["date_of_birth", "admission_date", "created_at", "decided_at"];

function titleCase(key: string) {
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function fmtDate(v: unknown) {
  const m = String(v ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(v ?? "");
}

function fmtValue(key: string, v: unknown) {
  if (v === null || v === undefined) return "";
  if (DATE_KEYS.includes(key)) return fmtDate(v);
  if (["grade", "class", "class_name"].includes(key)) {
    const n = parseInt(String(v).replace(/\D/g, ""), 10);
    return isNaN(n) ? String(v) : String(n);
  }
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

// Builds a header row and data rows with EVERY column of the given students.
// Columns added to the table later are included automatically.
export function studentTable(list: Row[]) {
  const present = new Set<string>();
  list.forEach((r) => Object.keys(r).forEach((k) => present.add(k)));

  const cols: { key: string; label: string }[] = [];
  const used = new Set<string>(HIDDEN);

  PREFERRED.forEach((p) => {
    const key = p.keys.find((k) => present.has(k));
    if (key) {
      cols.push({ key, label: p.label });
      p.keys.forEach((k) => used.add(k)); // skip duplicate aliases such as father / father_name
    }
  });

  Array.from(present)
    .filter((k) => !used.has(k))
    .sort()
    .forEach((k) => cols.push({ key: k, label: titleCase(k) }));

  return {
    header: cols.map((c) => c.label),
    rows: list.map((r) => cols.map((c) => fmtValue(c.key, r[c.key]))),
  };
}

export function downloadCSV(filename: string, header: string[], rows: unknown[][]) {
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [header.map(q).join(","), ...rows.map((r) => r.map(q).join(","))].join("\n");
  // the BOM makes Excel read Urdu / special characters correctly
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}