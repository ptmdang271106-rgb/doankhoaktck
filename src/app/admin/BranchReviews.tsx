"use client";

import { drlWorkbook } from "@/lib/drl-excel";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { endImageSession } from "@/app/dang-nhap/actions";
import {
  changeBranchReview, getBranchScoresForExport, getBranchReviews, listSubmissionGates, saveFacultyScores, setSubmissionLock,
} from "./branch-actions";
import SiteNotice, { type Notice } from "@/components/SiteNotice";
import FacultyMembers from "./FacultyMembers";
import FacultySubmissionDialog from "./FacultySubmissionDialog";
import StaffWorkspace, { WorkspaceStats } from "./StaffWorkspace";
import { facultyNavigation, type FacultySection } from "./faculty-navigation";
import type { BranchSubmittedScore as Score } from "@/lib/branch-workflow";
type GeneralNote = { text: string; version: number };
type Review = NonNullable<Awaited<ReturnType<typeof getBranchReviews>>["data"]>[number];
function publishedScoreFor(review: Review, mssv: string) {
  return "published_scores" in review ? review.published_scores[mssv] ?? null : null;
}

export async function exportBranchScores(semester: string) {
  const { data: review, error } = await getBranchScoresForExport(semester);
  if (!review) throw new Error(error);
  if (!review.rows.length) throw new Error("Chi đoàn chưa có đoàn viên để xuất điểm.");
  const xlsx = await import("xlsx");
  const workbook = await drlWorkbook([review], false);
  const filename = [semester, review.branch, ...(review.approved ? [] : ["tam-tinh"])].join("-").replace(/[<>:"/\\|?*]/g, "-");
  xlsx.writeFile(workbook, "diem-ren-luyen-" + filename + ".xlsx");
}

async function exportFacultyScores(reviews: Review[], semester: string) {
  const xlsx = await import("xlsx");
  const groups = reviews.map((review) => {
    const approved = new Set<string>(review.approved_mssvs);
    const roster = [...review.scores as Score[]].sort((a, b) => {
      const aName = a.name?.trim().split(/\s+/).at(-1) ?? "";
      const bName = b.name?.trim().split(/\s+/).at(-1) ?? "";
      return aName.localeCompare(bName, "vi", { sensitivity: "base" }) || a.name.localeCompare(b.name, "vi");
    });
    return {
      branch: review.branch_class,
      rows: roster.map((score) => ({
        mssv: score.mssv, name: score.name, selfScore: score.selfScore, score: score.score,
        finalScore: review.approved_at || approved.has(score.mssv) ? publishedScoreFor(review, score.mssv) : null,
      })),
    };
  });
  const workbook = await drlWorkbook(groups, true);
  const filename = semester.replace(/[<>:"/\\|?*]/g, "-");
  xlsx.writeFile(workbook, `diem-drl-${filename}-toan-khoa.xlsx`);
}

export function useBranchReviews(semester: string, refresh = 0) {
  const [result, setResult] = useState<{ semester: string; data?: Review[]; error?: string }>();
  const request = useRef(0);
  useEffect(() => {
    if (!semester) return;
    let active = true;
    const load = async () => {
      const id = ++request.current;
      try {
        const value = await getBranchReviews(semester);
        if (!active || request.current !== id) return;
        if (value.error) throw new Error(value.error);
        setResult({ semester, ...value });
      } catch (err) {
        if (active && request.current === id) setResult((previous) => ({
          semester, data: previous?.semester === semester ? previous.data : undefined,
          error: err instanceof Error ? err.message : "Không tải được bảng điểm.",
        }));
      }
    };
    void load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [semester, refresh]);
  function replaceReview(updated: Omit<Extract<Review, { published_scores: unknown }>, "faculty_notes" | "student_locked" | "officer_locked">) {
    ++request.current;
    setResult((previous) => previous?.semester === semester && previous.data ? {
      ...previous, error: undefined,
      data: previous.data.map((row) => row.branch_class === updated.branch_class && "faculty_notes" in row ? { ...row, ...updated } : row),
    } : previous);
  }
  function updateRow(branch: string, mssv: string, note?: GeneralNote, totals?: { selfScore: number; score: number }) {
    ++request.current;
    setResult((previous) => previous?.semester === semester && previous.data ? {
      ...previous,
      data: previous.data.map((review) => review.branch_class !== branch || !("published_scores" in review) || !review.scores ? review : {
        ...review,
        faculty_notes: note ? { ...review.faculty_notes, [mssv]: note } : review.faculty_notes,
        scores: totals ? (review.scores as Score[]).map((entry) => entry.mssv === mssv
          ? { ...entry, ...totals } : entry) : review.scores,
      }),
    } : previous);
  }
  return result?.semester === semester ? { ...result, updateRow, replaceReview } : undefined;
}

export function FacultyReviews({ semester, onApproved }: {
  semester: string; onApproved?: () => void;
}) {
  const [refresh, setRefresh] = useState(0);
  const result = useBranchReviews(semester, refresh);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<{ branch: string; mssv: string } | null>(null);
  const [savedMember, setSavedMember] = useState("");
  const [edit, setEdit] = useState<{ branch: string; expected: Score; self: string; graded: string; general: string; originalNote: GeneralNote }>();
  const [editError, setEditError] = useState("");
  const [approval, setApproval] = useState<{ branch: string; mssv?: string; undo: boolean }>();
  const [lockBusy, setLockBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>();

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function cancelEdit() {
    setEdit(undefined);
    setEditError("");
  }

  async function saveTotals() {
    if (!edit || pending) return;
    const { branch, expected, self, graded, general, originalNote } = edit;
    const [selfTotal, branchTotal] = [self, graded].map((text) =>
      /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text.trim()) ? Number(text.replace(",", ".")) : NaN);
    if (![selfTotal, branchTotal].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) {
      setEditError("Nhập đủ hai điểm từ 0 đến 100.");
      return;
    }
    if (selfTotal === expected.selfScore && branchTotal === expected.score && general.trim() === originalNote.text) return cancelEdit();
    setPending(true);
    setEditError("");
    try {
      const response = await saveFacultyScores(semester, branch, expected.mssv, {
        mode: "totals", expected, selfTotal, branchTotal, general, version: originalNote.version, autoApprove: true,
      });
      if (response.error) setEditError(response.error);
      else {
        result?.updateRow(branch, expected.mssv, "savedNote" in response ? response.savedNote : undefined,
          { selfScore: selfTotal, score: branchTotal });
        cancelEdit();
        setSavedMember(expected.mssv);
      }
      setRefresh((value) => value + 1);
    } catch {
      setEditError("Chưa xác nhận được kết quả lưu. Hãy kiểm tra kết nối và thử lại.");
    } finally {
      setPending(false);
    }
  }

  async function approve(branch: string, member?: Score, undo = false) {
    if (pending || edit || !result) return;
    const target = member ? `${member.name} (${member.mssv})` : `Chi đoàn ${branch}`;
    const action = undo ? "hủy duyệt" : "duyệt";
    setApproval({ branch, mssv: member?.mssv, undo });
    setNotice(undefined);
    setSavedMember("");
    setPending(true);
    setError("");
    try {
      const response = await changeBranchReview({
        semester, branch, mssv: member?.mssv,
        action: undo ? (member ? "unapprove_student" : "unapprove") : (member ? "approve_student" : "approve"),
      });
      if ("review" in response && response.review) result.replaceReview(response.review);
      if (response.error || !("review" in response) || !response.review) {
        setNotice({ type: "error", title: `Chưa thể ${action} điểm`,
          message: response.error || "Chưa xác minh được kết quả. Hãy tải lại bảng điểm." });
      } else {
        setNotice({ type: "success", title: undo ? "Hủy duyệt thành công" : "Duyệt điểm thành công", message: target });
        onApproved?.();
      }
    } catch {
      setNotice({ type: "error", title: `Chưa xác nhận được kết quả ${action}`,
        message: "Mất kết nối hoặc máy chủ chưa phản hồi. Đang tải lại bảng điểm để kiểm tra." });
      setRefresh((value) => value + 1);
    } finally {
      setApproval(undefined);
      setPending(false);
    }
  }

  async function toggleLock(branch: string, kind: "student" | "officer", current: boolean) {
    if (lockBusy || pending) return;
    setLockBusy(branch + kind);
    setError("");
    try {
      const response = await setSubmissionLock({
        semester, branch,
        ...(kind === "student" ? { studentLocked: !current } : { officerLocked: !current }),
      });
      if (response.error) {
        setError(response.error);
      } else {
        setNotice({
          type: "success",
          title: kind === "student"
            ? (!current ? "Đã khóa nộp của sinh viên" : "Đã mở nộp cho sinh viên")
            : (!current ? "Đã khóa chấm của chi đoàn" : "Đã mở chấm cho chi đoàn"),
          message: branch,
        });
        setRefresh((value) => value + 1);
      }
    } catch {
      setError("Chưa xác nhận được kết quả khóa/mở nộp. Hãy tải lại bảng điểm.");
      setRefresh((value) => value + 1);
    } finally {
      setLockBusy(null);
    }
  }

  async function exportAll() {
    if (!result?.data?.length) return;
    setExporting(true);
    setError("");
    try {
      await exportFacultyScores(result.data, semester);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xuất được bảng điểm toàn khoa.");
    } finally {
      setExporting(false);
    }
  }

  const reviews = result?.data ?? [];
  const totals = reviews.reduce((sum, review) => {
    const count = (review.scores as Score[]).length;
    const approved = review.approved_at ? count : review.approved_mssvs?.length || 0;
    return { approved: sum.approved + approved, pending: sum.pending + Math.max(0, count - approved) };
  }, { approved: 0, pending: 0 });
  return (
    <>
    {notice && <SiteNotice notice={notice} onClose={() => setNotice(undefined)} />}
    {result?.data && (
      <WorkspaceStats items={[
        { label: "Chi đoàn đã gửi", value: reviews.length, icon: "users" },
        { label: "Phiếu chờ duyệt", value: totals.pending, icon: "file", tone: "amber" },
        { label: "Phiếu đã duyệt", value: totals.approved, icon: "check", tone: "neutral" },
      ]} />
    )}
    <section className="mb-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#004A52]">Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa</h2>
        <button type="button" disabled={pending || !!edit || exporting || !result?.data?.length} onClick={exportAll} className="rounded-lg border border-teal-200 px-3 py-2 text-xs font-bold text-teal-800 disabled:opacity-50">
          {exporting ? "Đang xuất..." : "Xuất ĐRL toàn khoa"}
        </button>
      </div>
      <p className="text-xs text-slate-600">Sửa tổng điểm hoặc ghi chú chung rồi nhấn “Lưu”. Lưu thành công sẽ tự duyệt phiếu đó; nút bên ngoài đổi thành “Hủy duyệt”. Để sửa từng mục, chọn “Xem / sửa điểm”.</p>
      <p className="text-xs text-slate-600"><span className="mr-1 inline-flex rounded-full border border-red-200 bg-red-100 px-2 py-0.5 font-black text-red-700">Cần duyệt lại</span> là đoàn viên có điểm thay đổi sau lần BTV duyệt trước.</p>
      {(error || result?.error) && <p role="alert" className="text-xs text-red-700">{error || result?.error}</p>}
      {edit && <div className="flex flex-wrap items-center gap-3 text-xs text-amber-900">
        Đang sửa {edit.expected.name} ({edit.expected.mssv})
        <button type="button" disabled={pending} onClick={cancelEdit} className="font-bold underline">Hủy sửa</button>
      </div>}
      {savedMember && <p role="status" className="text-xs text-teal-800">Đã lưu và duyệt thay đổi cho {savedMember}. Nút bên ngoài đã đổi sang “Hủy duyệt”.</p>}
      {!result && <p role="status" className="text-sm text-slate-600">Đang tải bảng điểm các chi đoàn...</p>}
      {result?.data?.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Học kỳ này chưa có chi đoàn gửi bảng điểm.</p>}
      {result?.data?.map((review) => {
        const scores = review.scores as Score[];
        const approved = new Set<string>(review.approved_mssvs);
        const approvedCount = review.approved_at ? scores.length : approved.size;
        const busy = approval?.branch === review.branch_class ? approval : null;
        return (
          <details key={review.branch_class} className="staff-disclosure rounded-xl border border-slate-200 p-3 text-xs">
            <summary className="cursor-pointer font-bold text-[#004A52]">
              <span>{review.branch_class}</span>
              <span className="staff-review-count">Đã duyệt {approvedCount}/{scores.length}</span>
              {review.needs_reapproval_mssvs?.length ? <span className="staff-review-count border border-red-200 bg-red-50 text-red-700">Cần duyệt lại {review.needs_reapproval_mssvs.length}</span> : null}
            </summary>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span>Sinh viên: <strong className={review.student_locked ? "text-red-700" : "text-teal-800"}>{review.student_locked ? "đã khóa nộp" : "đang mở nộp"}</strong></span>
              <button type="button" disabled={lockBusy !== null || pending} onClick={() => void toggleLock(review.branch_class, "student", Boolean(review.student_locked))}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-[#004A52] transition hover:bg-teal-50 disabled:opacity-50">
                {lockBusy === review.branch_class + "student" ? "Đang lưu…" : review.student_locked ? "Mở nộp" : "Khóa nộp"}
              </button>
              <span>Chi đoàn chấm/gửi: <strong className={review.officer_locked ? "text-red-700" : "text-teal-800"}>{review.officer_locked ? "đã khóa" : "đang mở"}</strong></span>
              <button type="button" disabled={lockBusy !== null || pending} onClick={() => void toggleLock(review.branch_class, "officer", Boolean(review.officer_locked))}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-[#004A52] transition hover:bg-teal-50 disabled:opacity-50">
                {lockBusy === review.branch_class + "officer" ? "Đang lưu…" : review.officer_locked ? "Mở chấm" : "Khóa chấm"}
              </button>
            </div>
            <div className="mt-2 sm:max-h-[28rem] overflow-auto">
              <table className="staff-responsive-table w-full text-left">
                <thead className="bg-slate-50 text-slate-700"><tr><th className="p-2">MSSV</th><th className="p-2">Họ tên</th><th className="p-2">Phiếu ĐRL</th><th className="p-2">Tự chấm đã nộp</th><th className="p-2">Chi đoàn chấm</th><th className="p-2">Ghi chú BTV</th><th className="p-2">BTV duyệt</th><th className="p-2">Chi tiết</th></tr></thead>
                <tbody>{scores.map((score) => {
                  const publishedScore = publishedScoreFor(review, score.mssv);
                  const proposed = "proposed_scores" in review ? review.proposed_scores[score.mssv] : null;
                  const changedAfterResend = review.needs_reapproval_mssvs?.includes(score.mssv) ?? false;
                  const changing = busy && (!busy.mssv || busy.mssv === score.mssv);
                  const showUndo = changing ? !busy.undo : Boolean(review.approved_at || approved.has(score.mssv));
                  const active = edit?.branch === review.branch_class && edit?.expected.mssv === score.mssv;
                  const editable = !review.approved_at && !approved.has(score.mssv);
                  const originalNote = ("faculty_notes" in review && review.faculty_notes[score.mssv]) || { text: "", version: 0 };
                  function changeField(field: "self" | "graded" | "general", value: string) {
                    setSavedMember("");
                    setError("");
                    setEditError("");
                    setEdit((prev) => ({ ...(prev ?? {
                      branch: review.branch_class, expected: score, originalNote, general: originalNote.text,
                      self: String(score.selfScore ?? 0), graded: String(score.score ?? 0),
                    }), [field]: value }));
                  }
                  function totalInput(field: "self" | "graded") {
                    const original = field === "self" ? score.selfScore : score.score;
                    if (!editable) return original ?? 0;
                    return <input type="text" inputMode="decimal" disabled={pending || (!!edit && !active)}
                      aria-label={`${field === "self" ? "Tự chấm" : "Chi đoàn chấm"} · ${score.name} (${score.mssv})`}
                      className="w-20 max-w-full rounded-lg border border-teal-200 bg-white px-2 py-1.5 text-center tabular-nums focus:border-teal-700 max-sm:min-h-11"
                      value={active && edit ? edit[field] : original ?? 0}
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={(event) => changeField(field, event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") cancelEdit();
                        if (event.key === "Enter" && active) void saveTotals();
                      }} />;
                  }
                  return (
                    <tr key={score.mssv} title={changedAfterResend ? "Điểm đã thay đổi sau lần duyệt trước — cần BTV duyệt lại" : undefined}
                      className={`border-t border-slate-100 ${changedAfterResend
                        ? "bg-red-50 ring-1 ring-inset ring-red-200 hover:bg-red-100/70"
                        : score.selfScore > 0 || score.score > 0 ? "bg-emerald-50 hover:bg-emerald-100/70" : "hover:bg-slate-50"}`}>
                      <td className="p-2" data-label="MSSV">{score.mssv}</td>
                      <td className="p-2 font-bold" data-label="Họ tên">
                        <span>{score.name}</span>
                        {changedAfterResend && <span className="ml-2 inline-flex rounded-full border border-red-200 bg-red-100 px-2 py-0.5 text-[10px] font-black text-red-700">Cần duyệt lại</span>}
                      </td>
                      <td className="p-2" data-label="Phiếu ĐRL">{score.submitted === false ? "Chưa nộp" : "Đã nộp"}</td>
                      <td className="p-2" data-label="Tự chấm đã nộp">{totalInput("self")}</td>
                      <td className="p-2" data-label="Chi đoàn chấm">{totalInput("graded")}</td>
                      <td className="p-2 md:w-1/5" data-label="Ghi chú BTV" data-full-row="true">
                        {editable ? (
                          <textarea rows={1} maxLength={500} placeholder="Ghi chú"
                            aria-label={`Ghi chú BTV · ${score.name} (${score.mssv})`}
                            disabled={pending || (!!edit && !active)}
                            value={active && edit ? edit.general : originalNote.text}
                            onChange={(event) => changeField("general", event.target.value)}
                            onKeyDown={(event) => {
                              if (event.nativeEvent.isComposing) return;
                              if (event.key === "Escape") cancelEdit();
                              if (event.key === "Enter" && !event.shiftKey && active) {
                                event.preventDefault();
                                void saveTotals();
                              }
                            }}
                            className="block min-h-9 w-full resize-y rounded-lg border border-teal-200 bg-white px-2 py-1.5 leading-5 focus:border-teal-700 max-sm:min-h-11 md:min-w-36" />
                        ) : <span className="block whitespace-pre-wrap [overflow-wrap:anywhere]">{originalNote.text}</span>}
                      </td>
                      <td className="p-2" data-label="BTV duyệt">
                        {active ? <div className="space-y-1">
                          <button type="button" disabled={pending} onClick={saveTotals} className="rounded-lg bg-[#007A87] px-3 py-2 font-bold text-white">{pending ? "Đang lưu…" : "Lưu"}</button>
                          {editError && <p role="alert" className="max-w-48 text-red-700">{editError}</p>}
                        </div> : <div className="flex flex-wrap items-center gap-2">
                          <button type="button" disabled={pending || !!edit} aria-busy={!!changing}
                            onClick={() => approve(review.branch_class, score, showUndo)}
                            aria-label={`${showUndo ? "Hủy duyệt" : "Duyệt"} điểm cho ${score.name} (${score.mssv})`}
                            className={`min-w-24 whitespace-nowrap rounded-lg border px-2 py-1 font-bold max-sm:min-h-11 disabled:opacity-60 ${showUndo
                              ? "border-red-200 bg-red-50 text-red-700" : "border-teal-200 bg-white text-teal-800"}`}>
                            {showUndo ? "Hủy duyệt" : "Duyệt"}
                          </button>
                          {!showUndo && !changing && proposed != null && proposed !== score.score && (
                            <span className="font-semibold text-teal-800">BTV đề xuất {proposed} đ</span>
                          )}
                          {showUndo && !changing && <span className="font-semibold text-teal-700">
                            {publishedScore === null ? "Chưa có điểm công bố" : `${publishedScore} đ`}
                          </span>}
                        </div>}
                      </td>
                      <td className="p-2">
                        {active ? <button type="button" disabled={pending} onClick={cancelEdit} className="rounded-lg border border-slate-300 px-3 py-2 font-bold">Hủy</button> :
                        <button type="button" disabled={pending || !!edit} onClick={() => { setSavedMember(""); setSelected({ branch: review.branch_class, mssv: score.mssv }); }} className="rounded-lg border border-slate-200 px-2 py-1 font-bold text-[#007A87] hover:bg-teal-50 disabled:opacity-50">
                          {editable ? "Xem / sửa điểm" : "Xem phiếu"}
                          <span className="sr-only"> của {score.name} ({score.mssv})</span>
                        </button>}
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <button type="button" disabled={pending || !!edit} onClick={() => approve(review.branch_class, undefined, !!review.approved_at)}
              className="mt-3 rounded-lg bg-[#007A87] px-3 py-2 font-bold text-white disabled:opacity-50">
              {(busy && !busy.mssv ? !busy.undo : review.approved_at) ? "Hủy duyệt cả lớp" : "Duyệt cả lớp"}
            </button>
          </details>
        );
      })}
      {selected && <FacultySubmissionDialog semester={semester} branch={selected.branch} mssv={selected.mssv} onClose={() => setSelected(null)}
        onSaved={(note) => {
          if (note) result?.updateRow(selected.branch, selected.mssv, note);
          setSavedMember(selected.mssv);
          setSelected(null);
          setError("");
          setRefresh((value) => value + 1);
        }} />}
    </section>
    </>
  );
}

function SubmissionManagement({ semesters, initialSemester }: { semesters: { id: string; title: string }[]; initialSemester: string }) {
  const [semester, setSemester] = useState(initialSemester);
  const [gates, setGates] = useState<Awaited<ReturnType<typeof listSubmissionGates>>["data"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listSubmissionGates(semester).then((result) => {
      if (active) {
        setGates(result.data);
        setError(result.error || "");
      }
    }).catch(() => { if (active) setError("Không tải được trạng thái cổng nộp ĐRL."); });
    return () => { active = false; };
  }, [semester]);

  async function toggle(branch: string, kind: "student" | "officer", current: boolean) {
    if (!semester || busy) return;
    setBusy(branch + kind);
    setError("");
    try {
      const result = await setSubmissionLock({ semester, branch, ...(kind === "student" ? { studentLocked: !current } : { officerLocked: !current }) });
      if (result.error) setError(result.error);
      else setGates((values) => values?.map((gate) => gate.branch === branch
        ? { ...gate, ...(kind === "student" ? { studentLocked: !current } : { officerLocked: !current }) } : gate));
    } catch {
      setError("Không cập nhật được trạng thái cổng nộp.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
      <div>
        <h2 className="font-bold text-[#004A52]">Quản lý nộp DRL</h2>
        <p className="mt-1 text-xs text-slate-600">Khóa/mở riêng cổng nộp phiếu của sinh viên và cổng cán bộ chi đoàn gửi bảng điểm lên BTV.</p>
      </div>
      <label className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#004A52]">
        Học kỳ
        <select value={semester} onChange={(event) => setSemester(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
          {semesters.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!gates?.length && !error && <p className="text-slate-600">Chưa có chi đoàn trong học kỳ này.</p>}
      <ul className="divide-y divide-slate-100">
        {gates?.map((gate) => (
          <li key={gate.branch} className="space-y-3 py-3">
            <p className="font-bold text-[#004A52]">{gate.branch}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={Boolean(busy)} onClick={() => void toggle(gate.branch, "student", gate.studentLocked)} className={`rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50 ${gate.studentLocked ? "border-red-200 bg-red-50 text-red-700" : "border-teal-200 bg-teal-50 text-teal-800"}`}>
                {busy === gate.branch + "student" ? "Đang lưu…" : gate.studentLocked ? "Mở cổng sinh viên" : "Khóa cổng sinh viên"}
              </button>
              <button type="button" disabled={Boolean(busy)} onClick={() => void toggle(gate.branch, "officer", gate.officerLocked)} className={`rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50 ${gate.officerLocked ? "border-red-200 bg-red-50 text-red-700" : "border-teal-200 bg-teal-50 text-teal-800"}`}>
                {busy === gate.branch + "officer" ? "Đang lưu…" : gate.officerLocked ? "Mở cổng cán bộ gửi BTV" : "Khóa cổng cán bộ gửi BTV"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FacultyReviewWorkspace({ semesters, initialSemester, loadError, account, administrator, initialSection }: {
  semesters: { id: string; title: string }[]; initialSemester?: string; loadError?: string; account: string; administrator: boolean;
  initialSection: Exclude<FacultySection, "events">;
}) {
  const router = useRouter();
  const [section, setSection] = useState<FacultySection>(initialSection);
  const [semester, setSemester] = useState(initialSemester || semesters[0]?.id || "");
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      await endImageSession();
      localStorage.removeItem("ctut_current_user");
      sessionStorage.removeItem("ctut_current_user");
      router.replace("/dang-nhap");
    } catch {
      setLogoutError("Không thể đăng xuất. Vui lòng thử lại.");
      setLoggingOut(false);
    }
  }

  return (
    <StaffWorkspace role="BTV Đoàn khoa" account={account} active={section} groups={facultyNavigation} onSelect={setSection}
      onLogout={logout} logoutPending={loggingOut} returnHref={administrator ? "/admin" : "/"} returnLabel={administrator ? "Quản trị" : "Trang chủ"}>
      {logoutError && <p role="alert" className="mb-3 text-sm text-red-700">{logoutError}</p>}
      {section === "members" && <FacultyMembers />}
      {section === "submission" && <SubmissionManagement semesters={semesters} initialSemester={semester} />}
      {section === "review" && (
        <>
          <label className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-[#004A52]">
            Học kỳ
            <select value={semester} onChange={(event) => setSemester(event.target.value)} disabled={!semesters.length} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2">
              {semesters.length ? semesters.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)
                : <option value="">Chưa có học kỳ</option>}
            </select>
          </label>
          {loadError && <p role="alert" className="mb-3 text-sm text-red-700">{loadError}</p>}
          {semester && <FacultyReviews key={semester} semester={semester} />}
        </>
      )}
    </StaffWorkspace>
  );
}
