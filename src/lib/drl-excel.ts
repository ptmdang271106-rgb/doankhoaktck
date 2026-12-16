export type DrlExcelRow = {
  mssv: string;
  name: string;
  selfScore: number | null;
  score: number | null;
  finalScore: number | null;
};

function classTab(branch: string, used: Set<string>) {
  let name = branch.normalize("NFC").replace(/[\\/?:*\[\]]/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^'+|'+$/g, "").trim() || "Chi đoàn";
  // Excel limits a tab to 31 characters. Preserve the cohort even on duplicate names.
  if (name.length > 31) name = name.replace(/^CNKT\s+/i, "").replace(/ và /gi, " & ");
  const cohort = name.match(/\s+K\d{2,4}(?:[-. ]\w{1,5})?$/i)?.[0] ?? "";
  const subject = name.slice(0, name.length - cohort.length);
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? "" : ` (${i})`;
    const tail = cohort + suffix;
    const length = 31 - tail.length;
    const label = (subject.length > length ? subject.slice(0, length - 1).trimEnd() + "…" : subject) + tail;
    const key = label.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return label;
    }
  }
}

export async function drlWorkbook(groups: { branch: string; rows: DrlExcelRow[] }[], summary: boolean) {
  const { utils } = await import("xlsx");
  const book = utils.book_new();
  const used = new Set(["tổng hợp đrl", "history"]);
  const columns = ["MSSV", "Họ tên", "SV chấm", "Lớp chấm", "BTV Đoàn khoa chấm"];
  const values = (row: DrlExcelRow) => [String(row.mssv), row.name, row.selfScore ?? 0, row.score ?? "", row.finalScore ?? ""];
  function append(name: string, headers: string[], rows: (string | number)[][], widths: number[]) {
    const sheet = utils.aoa_to_sheet([headers, ...rows]);
    sheet["!cols"] = widths.map((wch, i) => ({
      wch: rows.reduce((width, row) => Math.max(width, String(row[i]).length + 3), wch),
    }));
    sheet["!autofilter"] = { ref: sheet["!ref"]! };
    utils.book_append_sheet(book, sheet, name);
  }
  if (summary) {
    const rows = groups.flatMap(({ branch, rows }) => rows.map((row) => {
      const [id, name, ...scores] = values(row);
      return [id, name, branch, ...scores];
    }));
    append("Tổng hợp ĐRL", ["MSSV", "Họ tên", "Chi đoàn", ...columns.slice(2)], rows, [18, 32, 44, 15, 16, 26]);
  }
  for (const { branch, rows } of groups) {
    append(classTab(branch, used), columns, rows.map(values), [18, 32, 15, 16, 26]);
  }
  return book;
}
