// Special categories get a fixed concession on the total fee.
export const SPECIAL_CATEGORIES = ["Teacher Child", "Orphan Child", "Army Child" , "Kingship" ];
export const SPECIAL_DISCOUNT = 200;

export function isSpecial(category: unknown): boolean {
  return SPECIAL_CATEGORIES.includes(String(category ?? "").trim());
}

// The concession for a student. It can never be more than the total fee.
export function concessionFor(category: unknown, totalFee: number): number {
  return isSpecial(category) ? Math.min(SPECIAL_DISCOUNT, Math.max(0, totalFee)) : 0;
}

// Name shown for the kind of a fee: Registration Fee, Monthly Fee or Annual Charges.
// Any other fee keeps its own name.
export function paymentTypeLabel(feeType: unknown): string {
  const t = String(feeType ?? "").trim();
  if (!t) return "-";
  if (/registration/i.test(t)) return "Registration Fee";
  if (/monthly|tuition/i.test(t)) return "Monthly Fee";
  // "Examination Fee" is the old name of Annual Charges
  if (/annual|examination/i.test(t)) return "Annual Charges";
  return t;
}