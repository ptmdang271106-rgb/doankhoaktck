import { eventAttendanceLabels, formatEventTime, type EventAttendanceStatus } from "@/lib/event-attendance";
import type { getFacultyEventAttendance } from "../event-actions";

export type EventAttendanceReport = NonNullable<Awaited<ReturnType<typeof getFacultyEventAttendance>>["data"]>;

export async function buildEventAttendanceWorkbook(report: EventAttendanceReport) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  const { event, rows, ambiguousLegacyCount } = report;
  const statuses = Object.keys(eventAttendanceLabels) as EventAttendanceStatus[];
  const counts = statuses.map((status) => [eventAttendanceLabels[status], rows.filter((row) => row.status === status).length]);
  const summary = XLSX.utils.aoa_to_sheet([
    [], [null, "Đối chiếu đăng ký và điểm danh"], [null, "Tổng hợp"], [],
    [null, "Sự kiện", event.title],
    [null, "Mã sự kiện", String(event.id)],
    [null, "Bắt đầu (giờ Việt Nam)", formatEventTime(event.time)],
    [null, "Kết thúc điểm danh (giờ Việt Nam)", formatEventTime(event.deadline)],
    [null, "Địa điểm", event.location],
    [],
    [null, "Nhóm", "Số sinh viên"],
    ...counts.map((row) => [null, ...row]),
    [null, "Tổng số sinh viên", rows.length],
    ...(ambiguousLegacyCount ? [[null, "Bản ghi cũ trùng tên sự kiện cần đối chiếu thêm", ambiguousLegacyCount]] : []),
  ]);
  summary["!cols"] = [{ wch: 2 }, { wch: 51 }, { wch: 52 }];
  XLSX.utils.book_append_sheet(book, summary, "Tổng hợp");

  const columns = ["STT", "MSSV", "Họ và tên", "Lớp", "Trạng thái", "Giờ điểm danh (VN)"];
  function appendRows(name: string, entries: typeof rows) {
    const sheet = XLSX.utils.aoa_to_sheet([
      [], [null, event.title], [null, name], [],
      [null, ...columns],
      ...entries.map((row, index) => {
        const time = Date.parse(row.checkedInAt || "");
        const excelTime = Number.isFinite(time) ? time / 86400000 + 25569 + 7 / 24 : null;
        return [null, index + 1, row.mssv, row.name, row.studentClass, eventAttendanceLabels[row.status], excelTime];
      }),
    ]);
    sheet["!cols"] = [{ wch: 2 }, { wch: 6 }, { wch: 16 }, { wch: 28 }, { wch: 35 }, { wch: 34 }, { wch: 24 }];
    sheet["!autofilter"] = { ref: `B5:G${Math.max(5, entries.length + 5)}` };
    entries.forEach((_, index) => {
      const date = sheet[`G${index + 6}`];
      if (date) date.z = "dd/mm/yyyy hh:mm:ss";
    });
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  appendRows("Tất cả sinh viên", rows);
  appendRows("Đăng ký chưa điểm danh", rows.filter((row) => row.status === "absent"));
  appendRows("Điểm danh chưa đăng ký", rows.filter((row) => row.status === "walkIn"));
  return book;
}
