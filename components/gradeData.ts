export const GRADES = [
  "P.G",
  "Nursery",
  "Prep",
  "Grade 1",
  "Grade 2",
  "Grade 3",
  "Grade 4",
  "Grade 5",
  "Grade 6",
  "Grade 7",
  "Grade 8",
  "Grade 9",
  "Grade 10",
];

// Badge / class code ke liye chhota naam: P.G -> PG, Nursery -> N, Prep -> P, Grade 3 -> 3
export function gradeShort(g: string) {
  const m = String(g ?? "").match(/\d+/);
  if (m) return m[0];
  if (g === "P.G") return "PG";
  if (g === "Nursery") return "N";
  if (g === "Prep") return "P";
  return "";
}

// Old records may have only a number (3) or "Class 3". All become "Grade 3".
// P.G, Nursery and Prep stay as they are.
export function normGrade(g: unknown): string {
  const v = String(g ?? "").trim();
  if (!v) return "";
  const m = v.match(/^(?:grade|class)?\s*(\d+)$/i);
  return m ? "Grade " + m[1] : v;
}