// The source module for the register data is not available in this project, so define the
// minimal structural types locally instead of importing a missing declaration.
export type RegisterResult = {
  yearLabel: string;
  months: string[];
  registers: {
    title: string;
    students: {
      serial: number;
      admissionNo: string;
      name: string;
      cells: { amount: number; dateText: string; na?: boolean }[];
    }[];
    collected: number;
    monthTotals: number[];
  }[];
};

// Builds the printable Fee Collection Register: A4 landscape, every class-section starts on a new page.
// Each month is one box split in two: all the fees received that month (added together) on top, the date of the last payment below.

export type RegisterPrintMeta = { schoolName: string; filterText: string; printedOn: string };

function esc(v: unknown): string {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function num(n: number): string {
  return n > 0 ? Math.round(n).toLocaleString("en-US") : "";
}
function rs(n: number): string {
  return "Rs. " + Math.round(n).toLocaleString("en-US");
}

const STYLE = `
  @page{size:A4 landscape;margin:8mm}
  *{box-sizing:border-box}
  body{font-family:Arial,sans-serif;margin:0;color:#0a1f5c}
  .reg{page-break-after:always;break-after:page}
  .reg:last-child{page-break-after:auto;break-after:auto}
  h1{text-align:center;margin:0 0 4px;font-size:17px}
  .head{display:flex;justify-content:space-between;font-size:11px;font-weight:bold;margin:0 0 6px}
  .head b{color:#15803d}
  table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:8px}
  thead{display:table-header-group}
  th,td{border:1px solid #9db4e6;padding:0;text-align:center;overflow:hidden}
  th{background:#e9efff;font-weight:bold;height:6mm}
  tr{page-break-inside:avoid;break-inside:avoid}
  td.n{text-align:left;padding-left:3px;white-space:nowrap}
  td.one{height:7.5mm}
  .top{height:3.8mm;line-height:3.8mm;font-weight:bold;color:#15803d;border-bottom:1px solid #d3def5}
  .na{color:#94a3b8;font-weight:normal}
  .bot{height:3.6mm;line-height:3.6mm;font-size:6.5px;color:#0a1f5c}
  .tot td{background:#f1f5ff;font-weight:bold;height:7mm;color:#15803d}
  .tot td.l{color:#0a1f5c}
  .note{font-size:8px;margin-top:5px;color:#555}
`;

export function buildFeeRegisterPrintHTML(result: RegisterResult, meta: RegisterPrintMeta): string {
  const monthHead = result.months.map((m) => `<th>${esc(m.slice(0, 3))}</th>`).join("");
  const cols =
    `<col style="width:9mm"><col style="width:19mm"><col style="width:48mm">` + result.months.map(() => `<col>`).join("");

  const pages = result.registers
    .map((r) => {
      const rows = r.students
        .map(
          (s) =>
            `<tr><td class="one">${s.serial}</td><td class="one">${esc(s.admissionNo)}</td><td class="one n">${esc(s.name)}</td>` +
            s.cells.map((c) => `<td><div class="top">${c.amount > 0 ? num(c.amount) : c.na ? '<span class="na">N/A</span>' : ""}</div><div class="bot">${esc(c.dateText)}</div></td>`).join("") +
            `</tr>`
        )
        .join("");
      const totals = `<tr class="tot"><td colspan="3" class="l">Total collected</td>` + r.monthTotals.map((t) => `<td>${num(t)}</td>`).join("") + `</tr>`;
      return (
        `<section class="reg">` +
        `<h1>Fee Collection Register</h1>` +
        `<div class="head"><span>Year: ${esc(result.yearLabel)}</span><span>Class: ${esc(r.title)}</span>` +
        `<span>${r.students.length} student${r.students.length === 1 ? "" : "s"} | Collected: <b>${rs(r.collected)}</b></span></div>` +
        `<table><colgroup>${cols}</colgroup><thead><tr><th>S.No</th><th>Adm. No</th><th>Student Name</th>${monthHead}</tr></thead>` +
        `<tbody>${rows}${totals}</tbody></table>` +
        `<div class="note">Each month box shows all the fees received that month, added together, on top and the date of the last payment below. (${esc(meta.filterText)} | Printed on ${esc(meta.printedOn)})</div>` +
        `</section>`
      );
    })
    .join("");

  return `<html><head><title>Fee Collection Register ${esc(result.yearLabel)}</title><style>${STYLE}</style></head><body>${pages}</body></html>`;
}