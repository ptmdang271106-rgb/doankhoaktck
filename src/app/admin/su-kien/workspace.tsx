"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { criterionCode, DRL_SECTIONS_FULL } from "@/lib/drl-criteria";
import { eventAttendanceLabels, formatEventTime, type EventAttendanceStatus } from "@/lib/event-attendance";
import { getEventQr } from "@/lib/event-qr";
import { createFacultyEvent, getFacultyEventAttendance } from "../event-actions";
import { buildEventAttendanceWorkbook, type EventAttendanceReport } from "./attendance-excel";

type ListedEvent = { id: string; title: string; category: string };
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const button = "rounded-lg border border-teal-200 px-3 py-2 text-sm font-bold text-[#004A52] hover:bg-teal-50 disabled:opacity-50";

export default function EventAttendanceWorkspace({ events, initialEvent }: { events: ListedEvent[]; initialEvent?: string }) {
  const [eventList, setEventList] = useState(events);
  const [eventId, setEventId] = useState(initialEvent && events.some((event) => event.id === initialEvent) ? initialEvent : events[0]?.id || "");
  const [report, setReport] = useState<EventAttendanceReport>();
  const [filter, setFilter] = useState<EventAttendanceStatus | "all">("all");
  const [error, setError] = useState("");
  const [loadedEvent, setLoadedEvent] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [creatingQr, setCreatingQr] = useState(false);
  const [qrUrl, setQrUrl] = useState("");
  const [creationNotice, setCreationNotice] = useState("");

  useEffect(() => {
    if (!eventId) return;
    let active = true;
    getFacultyEventAttendance(eventId).then((result) => {
      if (!active) return;
      setReport(result.data);
      setError(result.error || "");
      setLoadedEvent(eventId);
    }).catch(() => {
      if (!active) return;
      setReport(undefined);
      setError("Không tải được thống kê sự kiện.");
      setLoadedEvent(eventId);
    });
    return () => { active = false; };
  }, [eventId, reload]);

  const currentReport = report?.event.id === eventId ? report : undefined;
  const rows = currentReport?.rows ?? [];
  const visibleRows = filter === "all" ? rows : rows.filter((row) => row.status === filter);
  const count = (status: EventAttendanceStatus) => rows.filter((row) => row.status === status).length;
  const loading = loadedEvent !== eventId;

  function selectEvent(next: string) {
    setEventId(next);
    setFilter("all");
    setQrUrl("");
    setError("");
  }

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const input = (name: string) => String(values.get(name) ?? "");
    setSaving(true);
    setCreationNotice("");
    try {
      const result = await createFacultyEvent({
        title: input("title"), start: input("start"), end: input("end"),
        location: input("location"), category: input("category"), categoryCode: input("criterion"),
        points: Number(input("points")), description: input("description"), useCampusGps: values.has("gps"),
      });
      if (!result.id) {
        setCreationNotice(result.error || "Không tạo được sự kiện.");
        return;
      }
      setEventList((previous) => [{ id: result.id!, title: input("title").trim(), category: input("category") }, ...previous]);
      selectEvent(result.id);
      form.reset();
      setCreationNotice("Đã đăng sự kiện. Sinh viên có thể đăng ký trên trang Sự kiện.");
    } catch {
      setCreationNotice("Không tạo được sự kiện. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  async function exportExcel() {
    if (!eventId || exporting) return;
    setExporting(true);
    setError("");
    try {
      const latest = await getFacultyEventAttendance(eventId);
      if (!latest.data) throw new Error(latest.error || "Không tải được dữ liệu xuất Excel.");
      setReport(latest.data);
      const [book, XLSX] = await Promise.all([buildEventAttendanceWorkbook(latest.data), import("xlsx")]);
      XLSX.writeFile(book, `diem-danh-${eventId}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xuất được file Excel.");
    } finally {
      setExporting(false);
    }
  }

  async function showQr() {
    if (!eventId || creatingQr) return;
    setCreatingQr(true);
    setError("");
    try {
      const result = await getEventQr(eventId);
      if ("error" in result) throw new Error(result.error);
      setQrUrl(result.url);
    } catch {
      setError("Không tải được mã QR. Vui lòng thử lại.");
    } finally {
      setCreatingQr(false);
    }
  }

  return (
    <>
      <details className="rounded-2xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-bold text-[#004A52]">Tạo sự kiện</summary>
        <form onSubmit={createEvent} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">Tên sự kiện<input name="title" required className={field} /></label>
          <label className="text-sm font-semibold">Địa điểm<input name="location" required className={field} /></label>
          <label className="text-sm font-semibold">Bắt đầu sự kiện · Giờ Việt Nam<input type="datetime-local" name="start" required className={field} /></label>
          <label className="text-sm font-semibold">Kết thúc điểm danh · Giờ Việt Nam<input type="datetime-local" name="end" required className={field} /></label>
          <label className="text-sm font-semibold">Chuyên mục
            <select name="category" className={field}><option>Phong trào</option><option>Học thuật - NCKH</option><option>Tình nguyện</option></select>
          </label>
          <label className="text-sm font-semibold">Mục ĐRL
            <select name="criterion" defaultValue="III.8" className={field}>
              {DRL_SECTIONS_FULL.map((section) => (
                <optgroup key={section.id} label={section.title}>
                  {section.items.map((item) => <option key={item.id} value={criterionCode(item.id)}>{criterionCode(item.id)} · {item.title}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">Điểm cho sinh viên đã đăng ký<input type="number" name="points" min={1} max={10} defaultValue={4} required className={field} /></label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="gps" /> Giới hạn GPS 200 m quanh trường</label>
          <label className="text-sm font-semibold sm:col-span-2">Nội dung sự kiện<textarea name="description" rows={3} className={field} /></label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="submit" disabled={saving} className="rounded-lg bg-[#004A52] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{saving ? "Đang đăng..." : "Đăng sự kiện"}</button>
            {creationNotice && <p role="status" className="text-sm">{creationNotice}</p>}
          </div>
        </form>
      </details>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-semibold">Sự kiện
            <select value={eventId} onChange={(event) => selectEvent(event.target.value)} disabled={exporting || creatingQr} className={field}>
              {!eventList.length && <option value="">Chưa có sự kiện</option>}
              {eventList.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
            </select>
          </label>
          <button type="button" disabled={!eventId || creatingQr} onClick={showQr} className={button}>{creatingQr ? "Đang tải QR..." : "Mã QR"}</button>
          <button type="button" disabled={!eventId || exporting} onClick={() => { setLoadedEvent(""); setReload((value) => value + 1); }} className={button}>Cập nhật thống kê</button>
          <button type="button" disabled={!currentReport || exporting} onClick={exportExcel} className="rounded-lg bg-[#004A52] px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{exporting ? "Đang xuất..." : "Xuất Excel"}</button>
        </div>
        {qrUrl && (
          <figure className="flex flex-wrap items-start gap-2 rounded-lg border border-slate-200 p-3">
            <Image src={qrUrl} alt="Mã QR điểm danh sự kiện" width={192} height={192} unoptimized className="h-48 w-48 object-contain" />
            <figcaption className="min-w-0 space-y-2 text-sm">
              <p className="break-all">Mã nhập tại trang Điểm danh <code className="font-bold">{eventId}</code></p>
              <button type="button" onClick={() => setQrUrl("")} className={button}>Đóng mã QR</button>
            </figcaption>
          </figure>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {loading && <p role="status" className="text-sm text-slate-600">Đang tải thống kê...</p>}
        {currentReport && (
          <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
              <span><strong>{count("present") + count("absent")}</strong> sinh viên đã đăng ký</span>
              <span><strong>{count("present") + count("walkIn")}</strong> sinh viên đã điểm danh</span>
              <span>Kết thúc điểm danh {formatEventTime(currentReport.event.deadline) || "chưa rõ"}</span>
            </div>
            {currentReport.ambiguousLegacyCount > 0 && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
              Có {currentReport.ambiguousLegacyCount} bản ghi cũ chỉ lưu tên trùng giữa các sự kiện. Các bản ghi này cần được đối chiếu riêng.
            </p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")} className={button + " aria-pressed:bg-teal-100"}>Tất cả ({rows.length})</button>
              {(Object.keys(eventAttendanceLabels) as EventAttendanceStatus[]).map((status) => (
                <button type="button" key={status} aria-pressed={filter === status} onClick={() => setFilter(status)} className={button + " aria-pressed:bg-teal-100"}>
                  {eventAttendanceLabels[status]} ({count(status)})
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="staff-responsive-table w-full text-left text-sm md:min-w-[600px]">
                <thead className="bg-slate-100"><tr>
                  {["MSSV", "Họ và tên", "Lớp", "Trạng thái", "Giờ điểm danh"].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.map((row) => <tr key={row.mssv}>
                    <td className="p-2 font-mono" data-label="MSSV">{row.mssv}</td><td className="p-2 font-semibold" data-label="Họ và tên">{row.name}</td><td className="p-2" data-label="Lớp">{row.studentClass}</td>
                    <td className="p-2" data-label="Trạng thái">{eventAttendanceLabels[row.status]}</td><td className="p-2" data-label="Giờ điểm danh">{formatEventTime(row.checkedInAt) || "—"}</td>
                  </tr>)}
                  {!visibleRows.length && <tr><td colSpan={5} className="p-3 text-center text-slate-600">Chưa có sinh viên trong danh sách này.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}
