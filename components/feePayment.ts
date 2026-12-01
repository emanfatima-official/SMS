// Splitting a payment over the pending fees of one student (full or part payment).

const rs = (n: number) => "Rs. " + Math.round(n).toLocaleString("en-US");

export type PaymentSplit =
  | { ok: true; pays: number[]; remaining: number; partial: boolean }
  | { ok: false; error: string };

// pendings = the pending amount of each unpaid fee, in the order they are shown.
// received = the amount the parent pays now.
// The money goes to the first fee first, then to the next one, and so on.
export function splitPayment(pendings: number[], received: number): PaymentSplit {
  const totalPending = pendings.reduce((t, p) => t + Math.max(0, p), 0);
  if (totalPending <= 0) return { ok: false, error: "Nothing is pending." };
  if (!Number.isFinite(received)) return { ok: false, error: "Enter the amount received." };
  if (!Number.isInteger(received)) return { ok: false, error: "Enter a whole number of rupees." };
  if (received <= 0) return { ok: false, error: "The amount must be more than zero." };
  if (received > totalPending) return { ok: false, error: `The amount cannot be more than the pending ${rs(totalPending)}.` };

  let left = received;
  const pays = pendings.map((p) => {
    const pay = Math.min(Math.max(0, p), left);
    left -= pay;
    return pay;
  });
  const remaining = totalPending - received;
  return { ok: true, pays, remaining, partial: remaining > 0 };
}

// "Paid" once the whole fee is covered, otherwise "Partial".
export function statusAfter(amount: number, paidAfter: number): "Paid" | "Partial" {
  return paidAfter >= amount ? "Paid" : "Partial";
}