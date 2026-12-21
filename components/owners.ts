// The two owners of the school and the campuses that belong to each of them.
// Change the names or the campuses here, in this one place; the Ledger and Owner Withdrawals pages follow it.
export const OWNERS = [
  { key: "owner1", name: "Owner 1", campuses: ["Badar Colony", "Mega Road"] },
  { key: "owner2", name: "Owner 2", campuses: ["Abbas Park"] },
];

// one key for a campus, whatever the spelling or the word "Campus" in the database
export const campusKey = (c: unknown) =>
  String(c ?? "").replace(/bader/gi, "Badar").replace(/\s*campus\s*$/i, "").trim().toLowerCase();

// the owner a campus belongs to (undefined if the campus is not listed above)
export function ownerOfCampus(campus: unknown) {
  const k = campusKey(campus);
  return OWNERS.find((o) => o.campuses.some((c) => campusKey(c) === k));
}