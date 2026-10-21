// Special categories get a fixed concession on the total fee.
export const SPECIAL_CATEGORIES = ["Teacher Child", "Orphan Child", "Army Child"];
export const SPECIAL_DISCOUNT = 200;

export function isSpecial(category: unknown): boolean {
  return SPECIAL_CATEGORIES.includes(String(category ?? "").trim());
}

// The concession for a student. It can never be more than the total fee.
export function concessionFor(category: unknown, totalFee: number): number {
  return isSpecial(category) ? Math.min(SPECIAL_DISCOUNT, Math.max(0, totalFee)) : 0;
}