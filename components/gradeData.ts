export const GRADES = [
  "P.G",
  "Nursery",
  "Prep",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

const WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

// Badge / class code: P.G -> PG, Nursery -> N, Prep -> P, One -> 1, Ten -> 10
export function gradeShort(g: string) {
  const v = normGrade(g);
  const i = WORDS.indexOf(v);
  if (i >= 0) return String(i + 1);
  const m = String(g ?? "").match(/\d+/);
  if (m) return m[0];
  if (v === "P.G") return "PG";
  if (v === "Nursery") return "N";
  if (v === "Prep") return "P";
  return "";
}

// Every spelling becomes the class name that is saved in the database:
// "Grade 3", "Class 3", "3" or "three" -> "Three"; "prep" -> "Prep"; P.G and Nursery stay as they are.
export function normGrade(g: unknown): string {
  const v = String(g ?? "").trim();
  if (!v) return "";
  const num = v.match(/^(?:grade|class)?\s*(\d+)$/i);
  if (num) {
    const n = Number(num[1]);
    return n >= 1 && n <= 10 ? WORDS[n - 1] : v;
  }
  const word = v.replace(/^(?:grade|class)\s+/i, "");
  const hit = GRADES.find((x) => x.toLowerCase() === word.toLowerCase());
  return hit ?? v;
}