import { supabase } from "@/components/supabaseClient";
import { challanNumbers } from "@/components/feeVoucherData";

// Takes `count` voucher numbers in a row from the database counter (see challan_counter.sql).
// Every call gets new numbers, so no two vouchers ever have the same number.
// If the counter is not set up yet, this throws, and the caller shows the message.
export async function reserveChallanNumbers(count: number): Promise<string[]> {
  const { data, error } = await supabase.rpc("reserve_challan_numbers", { how_many: count });
  if (error) throw new Error(error.message);
  const first = Number(data);
  if (!Number.isFinite(first) || first < 1) throw new Error("The voucher counter returned a wrong number.");
  return challanNumbers(first, count);
}