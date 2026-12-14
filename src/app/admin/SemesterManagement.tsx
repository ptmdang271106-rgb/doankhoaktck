"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { semesterBoundary, semesterCloseTime, semesterDateInput, type DrlSemester } from "@/lib/branch-workflow";
import { closeDrlSemester, deleteDrlSemester, saveDrlSemester, updateDrlSemester } from "./branch-actions";

const emptyForm = { id: "", title: "", start_date: "", end_date: "" };
const inputClass = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
const outlineButton = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#007A87] hover:bg-teal-50 disabled:opacity-50";

export default function SemesterManagement({ semesters, onSave, onRemove }: {
  semesters: DrlSemester[];
  onSave: (row: DrlSemester) => void;
  onRemove: (id: string) => void;
}) {
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<DrlSemester>();
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const [now, setNow] = useState(Date.now);
  const titleInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  function edit(row: DrlSemester) {
    setEditing(row);
    setForm({
      id: row.id, title: row.title,
      start_date: semesterDateInput(row.start_date), end_date: semesterDateInput(row.end_date),
    });
    setNotice(undefined);
    titleInput.current?.focus();
  }

  function resetForm() {
    setEditing(undefined);
    setForm(emptyForm);
  }

  async function run(action: string, operation: () => Promise<string>) {
    if (busy) return;
    setBusy(action);
    setNotice(undefined);
    try {
      setNotice({ error: false, text: await operation() });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Không thể cập nhật học kỳ. Vui lòng thử lại." });
    } finally {
      setBusy("");
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run("save", async () => {
      const result = editing
        ? await updateDrlSemester(editing.id, {
          title: form.title,
          start_date: form.start_date === semesterDateInput(editing.start_date) ? undefined : form.start_date,
          end_date: form.end_date === semesterDateInput(editing.end_date) ? undefined : form.end_date,
        })
        : await saveDrlSemester(form);
      if (!result.data) throw new Error(result.error || "Không lưu được học kỳ.");
      onSave(result.data);
      resetForm();
      return editing ? `Đã lưu thay đổi cho “${result.data.title}”.` : `Đã tạo “${result.data.title}”.`;
    });
  }

  function close(row: DrlSemester) {
    if (!window.confirm(`Khóa cổng của “${row.title}”? Chi đoàn còn 48 giờ để chấm các phiếu đã nộp.`)) return;
    void run(`close:${row.id}`, async () => {
      const result = await closeDrlSemester(row.id);
      if (result.error || !result.data) throw new Error(result.error || "Không xác nhận được cổng đã khóa.");
      onSave({ ...row, ...result.data });
      return `Đã khóa cổng nộp phiếu của “${row.title}”.`;
    });
  }

  function remove(row: DrlSemester) {
    if (!window.confirm(`Xóa vĩnh viễn học kỳ “${row.title}”? Thao tác chỉ thực hiện với học kỳ chưa có dữ liệu.`)) return;
    void run(`delete:${row.id}`, async () => {
      const result = await deleteDrlSemester(row.id);
      if (result.error) throw new Error(result.error);
      onRemove(row.id);
      if (editing?.id === row.id) resetForm();
      return `Đã xóa học kỳ “${row.title}”.`;
    });
  }

  return (
    <div className="space-y-4">
      {notice && <p role={notice.error ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm font-semibold ${notice.error ? "border-red-200 bg-red-50 text-red-800" : "border-teal-200 bg-teal-50 text-teal-800"}`}>{notice.text}</p>}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
        <section className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-bold text-[#004A52]">{editing ? "Sửa học kỳ" : "Tạo học kỳ mới"}</h2>
          <form onSubmit={save} className="space-y-3">
            <fieldset disabled={Boolean(busy)} className="space-y-3">
              <label className="block text-sm font-semibold">Mã học kỳ
                <input value={form.id} onChange={(event) => setForm({ ...form, id: event.target.value })} required readOnly={Boolean(editing)}
                  placeholder="VD: hk1_2026_2027" className={inputClass} />
              </label>
              <label className="block text-sm font-semibold">Tên học kỳ
                <input ref={titleInput} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required className={inputClass} />
              </label>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                <label className="block text-sm font-semibold">Ngày bắt đầu
                  <input type="date" value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} required className={inputClass} />
                </label>
                <label className="block text-sm font-semibold">Ngày kết thúc
                  <input type="date" value={form.end_date} min={form.start_date || undefined} onChange={(event) => setForm({ ...form, end_date: event.target.value })} required className={inputClass} />
                </label>
              </div>
              {editing?.closed_at && <p className="text-xs text-slate-600">Học kỳ đã được khóa thủ công. Sửa ngày sẽ giữ trạng thái khóa.</p>}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="rounded-xl bg-[#007A87] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#00606B] disabled:opacity-50">
                  {busy === "save" ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Tạo học kỳ"}
                </button>
                {editing && <button type="button" onClick={resetForm} className={outlineButton}>Hủy sửa</button>}
              </div>
            </fieldset>
          </form>
        </section>
        <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-[#004A52]">Danh sách học kỳ ({semesters.length})</h2>
            {editing && <button type="button" disabled={Boolean(busy)} onClick={resetForm} className={outlineButton}>Tạo học kỳ mới</button>}
          </div>
          {semesters.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Chưa có học kỳ nào.</p>}
          <ul className="space-y-2">
            {semesters.map((row) => {
              const locked = !row.is_active || Boolean(row.closed_at) || now >= semesterCloseTime(row);
              const scheduled = !locked && now < semesterBoundary(row.start_date);
              return (
                <li key={row.id} className={`space-y-3 rounded-xl border p-3 ${editing?.id === row.id ? "border-teal-300 bg-teal-50" : "border-slate-200 bg-slate-50"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{row.title}</h3>
                      <p className="mt-1 font-mono text-xs text-slate-600">{row.id}</p>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-xs font-bold ${locked ? "bg-red-100 text-red-800" : scheduled ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>
                      {locked ? "Đã khóa" : scheduled ? "Chưa mở" : "Đang mở"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{semesterDateInput(row.start_date)} → {semesterDateInput(row.end_date)}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={Boolean(busy)} onClick={() => edit(row)} className={outlineButton}>Sửa tên và ngày</button>
                    <button type="button" disabled={locked || Boolean(busy)} onClick={() => close(row)} className={outlineButton}>
                      {busy === `close:${row.id}` ? "Đang khóa..." : "Khóa cổng"}
                    </button>
                    <button type="button" disabled={Boolean(busy)} onClick={() => remove(row)} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-800 hover:bg-red-50 disabled:opacity-50">
                      {busy === `delete:${row.id}` ? "Đang xóa..." : "Xóa học kỳ"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
