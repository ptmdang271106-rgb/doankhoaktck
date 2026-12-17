"use client";

import { useEffect, useId, useRef, useState } from "react";
import CriterionNote from "@/components/CriterionNote";
import { criterionCode, DRL_ITEMS_BY_ID, DRL_SECTIONS_FULL } from "@/lib/drl-criteria";
import { supabase } from "@/lib/supabase";
import { changeBranchReview, getBranchNotes } from "../branch-actions";
import { gradeVersion } from "./grade-sync";

type Student = { mssv: string; full_name: string; student_class?: string | null };
type Submission = {
  status: string;
  submitted_at: string | null;
  scores_detail: Record<string, unknown> | null;
  branch_scores_detail: Record<string, unknown> | null;
  branch_score: number | null;
  final_score: number | null;
  submission_revision: number;
};

export default function BranchNoteDialog({ semester, student, locked = false, onClose, onSaved }: {
  semester: string;
  student: Student;
  locked?: boolean;
  onClose: () => void;
  onSaved: (notes: Record<string, string>, version: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savedNotes, setSavedNotes] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    let active = true;
    (async () => {
      try {
        const { data, error: loadError } = await supabase.from("drl_submissions").select("*")
          .eq("mssv", student.mssv).eq("semester_id", semester).maybeSingle();
        if (!active) return;
        if (loadError) throw loadError;
        setSubmission(data);
        const loadedNotes = data
          ? await getBranchNotes(semester, student.mssv, data.submitted_at)
          : { notes: {}, version: 0 };
        if (!active) return;
        setNotes(loadedNotes.notes);
        setSavedNotes(loadedNotes.notes);
        setVersion(loadedNotes.version);
      } catch {
        if (active) setError("Không tải được phiếu và ghi chú. Hãy thử lại.");
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => { active = false; };
  }, [semester, student.mssv]);

  const dirty = JSON.stringify(notes) !== JSON.stringify(savedNotes);
  const unavailable = locked
    ? "Bảng điểm đã gửi BTV Đoàn khoa. Ghi chú chỉ được xem, không thể chỉnh sửa."
    : submission && submission.status !== "Đã nộp"
      ? "Phiếu này không còn sửa ghi chú được (chưa nộp hoặc đã duyệt)."
      : "";

  function close() {
    if (!saving && (!dirty || window.confirm("Bỏ ghi chú chưa lưu rồi đóng?"))) onClose();
  }

  async function save() {
    if (!submission || unavailable || saving) return;
    setSaving(true);
    setError("");
    try {
      const merged = { ...(submission.scores_detail ?? {}), ...(submission.branch_scores_detail ?? {}) };
      const scores = Object.fromEntries(Object.entries(merged)
        .filter(([id, value]) => DRL_ITEMS_BY_ID.has(id) && typeof value === "number")) as Record<string, number>;
      const rejectedRaw = submission.branch_scores_detail?.__rejected;
      const result = await changeBranchReview({
        action: "grade", semester, mssv: student.mssv, notes, noteVersion: version, notesOnly: true,
        scores, expected: gradeVersion(submission), submissionRevision: submission.submission_revision,
        rejected: Array.isArray(rejectedRaw) ? rejectedRaw.filter((id): id is string => typeof id === "string") : [],
      });
      if (result.error) setError(result.error);
      else onSaved(notes, "noteVersion" in result && result.noteVersion ? Number(result.noteVersion) : version);
    } catch {
      setError("Chưa lưu được ghi chú. Hãy thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => { event.preventDefault(); close(); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl backdrop:bg-slate-950/60"
    >
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white p-4 sm:items-center">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 id={heading} className="text-base font-bold text-[#004A52]">Ghi chú của cán bộ chi đoàn</h2>
          <p className="mt-1 text-xs text-slate-600">
            <strong className="mr-2 text-slate-800">{student.full_name}</strong>
            {student.mssv} · Chi đoàn {student.student_class}
          </p>
        </div>
        <button type="button" disabled={saving} onClick={close} className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#007A87]">Đóng</button>
      </header>

      <div className="space-y-4 p-4">
        {!loaded && <p role="status" className="text-sm text-slate-600">Đang tải phiếu và ghi chú…</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {loaded && !submission && <p className="text-sm text-slate-600">Đoàn viên chưa nộp phiếu ở học kỳ này nên chưa ghi chú được.</p>}
        {unavailable && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">{unavailable}</p>}
        {submission && DRL_SECTIONS_FULL.map((section) => (
          <section key={section.id} className="overflow-hidden rounded-xl border border-slate-200">
            <h3 className="bg-slate-100 p-3 text-xs font-bold text-[#004A52]">{section.title}</h3>
            <div className="divide-y divide-slate-100">
              {section.items.map((item) => (
                <div key={item.id} className="p-3">
                  <p className="text-xs font-semibold text-slate-800">{criterionCode(item.id)} · {item.title}</p>
                  <CriterionNote label={`Ghi chú lớp · ${criterionCode(item.id)}`} value={notes[item.id] ?? ""} disabled={saving || Boolean(unavailable)}
                    onChange={unavailable ? undefined : (text) => setNotes((prev) => ({ ...prev, [item.id]: text }))} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {submission && !locked && (
        <footer className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white p-3 text-xs">
          <button type="button" disabled={!dirty || saving || Boolean(unavailable)} onClick={() => void save()} className="min-h-11 rounded-lg bg-[#007A87] px-4 font-bold text-white disabled:opacity-50">
            {saving ? "Đang lưu…" : "Lưu ghi chú"}
          </button>
        </footer>
      )}
    </dialog>
  );
}
