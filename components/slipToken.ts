import { supabase } from "@/components/supabaseClient";

// A token number of the day: 1, 2, 3 ... (it starts again from 1 every day, for each campus) and the time of the slip.
export type SlipToken = { no: number; time: string }; // time = full time stamp from the database

// Takes one token for each slip. The database gives the numbers one by one, so two slips never get the same number.
export async function reserveSlipTokens(
  campus: string,
  items: { challanNo: string; student: string; amount: number }[]
): Promise<SlipToken[]> {
  const { data, error } = await supabase.rpc("reserve_slip_tokens", {
    p_campus: campus,
    p_challan_nos: items.map((x) => x.challanNo),
    p_students: items.map((x) => x.student),
    p_amounts: items.map((x) => x.amount),
  });
  if (error) throw new Error(error.message);
  const list = (Array.isArray(data) ? data : []) as { token_no: number; issued_at: string }[];
  if (list.length !== items.length) throw new Error("The token numbers were not created.");
  return list.map((x) => ({ no: Number(x.token_no), time: String(x.issued_at) }));
}

// "03:45 PM"
export function tokenTimeText(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}