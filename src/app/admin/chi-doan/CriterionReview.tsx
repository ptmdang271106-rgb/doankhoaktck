"use client";

import { useEffect, useState } from "react";
import { getDRLStatus } from "@/components/DRLStatusBadge";
import { ProofLinks } from "@/components/ProofLinks";
import { criterionCode, DRL_SECTIONS_FULL, getDrlBranchScores, getDrlTotalScore } from "@/lib/drl-criteria";
import { readDrlScore } from "@/lib/drl-status";
import { getProofCriterionId } from "@/lib/drl-proof-scores";
import { changeBranchReview, getBranchCriterionReview } from "../branch-actions";
import CriterionNote from "@/components/CriterionNote";
import CriterionScoreInput from "./CriterionScoreInput";
import { confirmLatestGrade, gradeVersion } from "./grade-sync";

type Review = NonNullable<Awaited<ReturnType<typeof getBranchCriterionReview>>["data"]>;
type ScoreEdits = Record<string, Record<string, number>>;

const itemIdsByCode = new Map(DRL_SECTIONS_FULL.flatMap((section) =>
  section.items.map((item) => [criterionCode(item.id), item.id]),
));

export default function CriterionReview({ semester, canGrade, onSaving, onDirty, onSaved }: {
  semester: string;
  canGrade: boolean;
  onSaving: (saving: boolean) => void;
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}) {
  const [review, setReview] = useState<Review>();
  const [reload, setReload] = useState(0);
  const [openItem, setOpenItem] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [edits, setEdits] = useState<ScoreEdits>({});
  const [notes, setNotes] = useState<Record<string, Record<string, string>>>({});
  const [decisions, setDecisions] = useState<Record<string, { approved: boolean; previousScore: number }>>({});
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveFeedback, setSaveFeedback] = useState<{ saved: number; errors: string[] }>();

  useEffect(() => {
    let active = true;
    getBranchCriterionReview(semester).then((result) => {
      if (!active) return;
      if (result.data) setReview(result.data);
      else setLoadError(result.error || "Không tải được bảng điểm.");
    }).catch(() => {
      if (active) setLoadError("Không tải được bảng điểm và minh chứng.");
    });
    return () => { active = false; };
  }, [semester, reload]);

  const submissions = new Map(review?.submissions.map((row) => [row.mssv, row]));
  const evidence = new Map<string, Review["proofs"]>();
  for (const proof of review?.proofs ?? []) {
    const itemId = getProofCriterionId(proof.category_code, itemIdsByCode);
    if (!itemId) continue;
    const key = JSON.stringify([proof.mssv, itemId]);
    const group = evidence.get(key) ?? [];
    group.push(proof);
    evidence.set(key, group);
  }
  const toSave = review?.students.filter((student) => {
    const submission = submissions.get(student.mssv);
    return getDRLStatus(submission) === "Đã nộp" &&
      (submission?.branch_score == null || submission.final_score != null || edits[student.mssv]);
  }) ?? [];

  function editScore(mssv: string, itemId: string, score: number) {
    setEdits((previous) => ({
      ...previous,
      [mssv]: { ...previous[mssv], [itemId]: score },
    }));
    onDirty(true);
    setSaveFeedback(undefined);
  }

  async function saveScores() {
    if (!review || !canGrade || saving || !toSave.length) return;
    if (!window.confirm(`Lưu điểm cho ${toSave.length} phiếu? Các mục chưa chỉnh sẽ giữ điểm chi đoàn đã lưu hoặc dùng điểm đoàn viên tự chấm.`)) return;

    setSaveFeedback(undefined);
    setSaving(true);
    onSaving(true);
    try {
      const latest = await getBranchCriterionReview(semester);
      if (!latest.data) throw new Error(latest.error || "Không kiểm tra được phiên bản phiếu hiện tại.");
      const currentSubmissions = new Map(latest.data.submissions.map((row) => [row.mssv, row]));
      const nextEdits = { ...edits };
      const errors: string[] = [];
      const refreshed = new Set<string>();
      const savedSubmissions = new Map<string, Review["submissions"][number]>();
      for (let offset = 0; offset < toSave.length; offset += 4) {
        const results = await Promise.all(toSave.slice(offset, offset + 4).map(async (student) => {
          const { mssv } = student;
          const original = submissions.get(mssv);
          const current = currentSubmissions.get(mssv);
          if (!current || !original) {
            return { student, error: "Phiếu đã thay đổi. Vui lòng tải lại và kiểm tra điểm." };
          }
          const name = `${student.full_name} (${mssv})`;
          if (current.feedback.version !== original.feedback.version || current.status !== original.status || JSON.stringify(gradeVersion(current)) !== JSON.stringify(gradeVersion(original))) {
            if (window.confirm(`${name}\nPhiếu trên máy chủ vừa thay đổi. Dùng bản mới nhất và bỏ các chỉnh sửa chưa lưu của riêng phiếu này để kiểm tra lại?`)) {
              refreshed.add(mssv);
              delete nextEdits[mssv];
              return { student, error: "Đã tải bản mới nhất. Hãy kiểm tra lại điểm trước khi lưu." };
            }
            return { student, error: "Đã giữ bản đang chỉnh, chưa lưu." };
          }
          const currentScores = current.branch_scores_detail ?? current.scores_detail;
          const changes = edits[mssv] ?? {};
          try {
            const scores = getDrlBranchScores({ ...currentScores, ...changes }, current.scores_detail);
            const storedRejected = (currentScores as { __rejected?: unknown } | null | undefined)?.__rejected;
            const rejected = Array.isArray(storedRejected)
              ? storedRejected.filter((itemId): itemId is string =>
                typeof itemId === "string" && (changes[itemId] === undefined || changes[itemId] === 0))
              : [];
            const rejectedSet = new Set(rejected);
            for (const id of Object.keys(changes)) {
              const decision = decisions[JSON.stringify([mssv, id])];
              if (decision?.approved === false) rejectedSet.add(id);
              else rejectedSet.delete(id);
            }
            const rejectedIds = [...rejectedSet];
            for (const id of rejectedIds) scores[id] = 0;
            if (!confirmLatestGrade(name, current.final_score, getDrlTotalScore(scores))) {
              return { student, error: "Đã giữ điểm cũ, chưa lưu." };
            }
            const savedNotes = { ...current.feedback.notes, ...notes[mssv] };
            const result = await changeBranchReview({
              notes: savedNotes, noteVersion: current.feedback.version,
              action: "grade", semester, mssv, submissionRevision: current.submission_revision, scores, rejected: rejectedIds, expected: gradeVersion(current),
            });
            const savedDetail = rejectedIds.length ? { ...scores, __rejected: rejectedIds } : scores;
            const feedback = { ...current.feedback, notes: savedNotes, version: ("noteVersion" in result && result.noteVersion) || 0 };
            return { student, error: result.error, submission: { ...current, feedback, final_score: null, branch_score: getDrlTotalScore(scores), branch_scores_detail: savedDetail } };
          } catch {
            return { student, error: "Không lưu được phiếu. Vui lòng thử lại." };
          }
        }));
        for (const { student, error, submission } of results) {
          if (error) errors.push(`${student.full_name} (${student.mssv}) · ${error}`);
          else if (submission) {
            savedSubmissions.set(student.mssv, submission);
            delete nextEdits[student.mssv];
          }
        }
      }
      setNotes((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => nextEdits[id])));
      setEdits(nextEdits);
      onDirty(Object.keys(nextEdits).length > 0);
      setSaveFeedback({ saved: savedSubmissions.size, errors });
      if (refreshed.size) {
        setDecisions((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => !refreshed.has(JSON.parse(key)[0]))));
      }
      if (savedSubmissions.size || refreshed.size) {
        setReview({
          ...review,
          proofs: [...review.proofs.filter((row) => !refreshed.has(row.mssv)), ...latest.data.proofs.filter((row) => refreshed.has(row.mssv))],
          submissions: review.submissions.map((row) => refreshed.has(row.mssv) ? currentSubmissions.get(row.mssv)! : savedSubmissions.get(row.mssv) ?? row),
        });
        onSaved();
      }
    } catch (error) {
      setSaveFeedback({ saved: 0, errors: [error instanceof Error ? error.message : "Không lưu được bảng điểm."] });
    } finally {
      setSaving(false);
      onSaving(false);
    }
  }

  function reloadReview() {
    if (Object.keys(edits).length && !window.confirm("Bỏ các điểm chưa lưu và tải lại bảng điểm?")) return;
    setEdits({});
    setNotes({});
    setDecisions({});
    onDirty(false);
    setReview(undefined);
    setLoadError("");
    setSaveFeedback(undefined);
    setReload((value) => value + 1);
  }

  if (loadError) return (
    <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
      <p role="alert" className="text-sm text-red-700">{loadError}</p>
      <button type="button" onClick={reloadReview} className="text-sm font-bold text-[#007A87]">Tải lại bảng điểm</button>
    </div>
  );
  if (!review) return <p role="status" className="p-4 text-sm text-slate-600">Đang tải điểm và minh chứng của chi đoàn...</p>;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-[#004A52]">Chấm theo tiêu chí · {review.students.length} đoàn viên</h2>
        <button type="button" disabled={saving} onClick={reloadReview} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#007A87] disabled:opacity-50">Tải lại bảng điểm</button>
      </div>
      {DRL_SECTIONS_FULL.map((section) => (
        <section key={section.id} className="space-y-2">
          <h3 className="rounded-xl bg-slate-100 p-3 text-sm font-bold text-[#004A52]">
            {section.title} <span className="text-xs text-slate-600">· Tối đa {section.maxPoints} đ</span>
          </h3>
          {section.items.map((item) => {
            const rows = review.students.map((student) => {
              const submission = submissions.get(student.mssv);
              const status = getDRLStatus(submission);
              const selfScore = status === "Chưa nộp" ? 0 : Number(submission?.scores_detail?.[item.id]) || 0;
              const editedScore = edits[student.mssv]?.[item.id];
              const storedGrade = readDrlScore(submission?.branch_scores_detail?.[item.id], item.allowDeduction);
              const editable = canGrade && status === "Đã nộp";
              const grade = status === "Chưa nộp" ? 0 : editable ? editedScore ?? storedGrade ?? selfScore : storedGrade;
              const rowKey = JSON.stringify([student.mssv, item.id]);
              const rejectedIds = submission?.branch_scores_detail?.__rejected;
              const savedRejected = Array.isArray(rejectedIds) && rejectedIds.includes(item.id);
              const decision = decisions[rowKey] ?? (savedRejected && editedScore === undefined ? { approved: false, previousScore: selfScore } : undefined);
              const note = notes[student.mssv]?.[item.id] ?? submission?.feedback.notes[item.id] ?? "";
              const proofs = evidence.get(rowKey) ?? [];
              const links = [submission?.proofs_detail?.[item.id], ...proofs.map((proof) => proof.image)].filter(Boolean).join("\n");
              return { student, status, selfScore, grade, editedScore, proofs, links, rowKey, decision, note };
            });
            const scoredCount = rows.filter((row) => row.selfScore !== 0).length;
            const visibleRows = showAll ? rows : rows.filter((row) =>
              row.selfScore !== 0 || (row.grade ?? 0) !== 0 || row.editedScore !== undefined || row.decision || row.note || row.links || row.proofs.length,
            );
            return (
              <details key={item.id} open={openItem === item.id} className="staff-disclosure rounded-xl border border-slate-200">
                <summary
                  onClick={(event) => {
                    event.preventDefault();
                    setShowAll(false);
                    setOpenItem(openItem === item.id ? "" : item.id);
                  }}
                  className="cursor-pointer rounded-xl bg-slate-50 p-3 text-sm font-semibold text-[#004A52] hover:bg-teal-50"
                >
                  {criterionCode(item.id)} · {item.title}
                  <span className="ml-2 inline-block rounded-full bg-teal-100 px-2 py-0.5 text-xs text-teal-900">
                    {scoredCount}/{review.students.length} có điểm tự chấm
                  </span>
                </summary>
                {openItem === item.id && (
                  <div className="space-y-2 p-3">
                    {item.subtext && <p className="text-xs text-slate-600">{item.subtext}</p>}
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} />
                      Hiện cả đoàn viên chưa có điểm hoặc minh chứng
                    </label>
                    {!visibleRows.length && <p className="py-2 text-sm text-slate-600">Chưa có điểm hoặc minh chứng ở mục này.</p>}
                    <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg">
                      {visibleRows.map(({ student, status, selfScore, grade, proofs, links, rowKey, decision, note }) => (
                        <li key={student.mssv} className={`grid gap-2 px-3 py-2 sm:grid-cols-[minmax(8rem,1fr)_minmax(8rem,1fr)_auto] sm:items-start ${selfScore !== 0 || (grade ?? 0) !== 0 ? "bg-emerald-50" : "bg-slate-50"}`}>
                          <div>
                            <p className="text-sm font-bold text-slate-800">{student.full_name}</p>
                            <p className="text-xs text-slate-600">{student.mssv}{status === "Chưa nộp" && " · Chưa nộp phiếu"}</p>
                          </div>
                          <div className="min-w-0 text-xs text-slate-600">
                            {proofs.map((proof) => <p key={proof.id} className="break-words">{proof.title}{proof.status && proof.status !== "Đã duyệt" ? ` · ${proof.status}` : ""}</p>)}
                            {links ? <ProofLinks value={links} /> : !proofs.length && <span>Chưa có minh chứng</span>}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                            <span>Tự chấm <strong>{selfScore} đ</strong></span>
                            {item.fixedScore !== undefined || status !== "Đã nộp" || !canGrade
                              ? <span>Chi đoàn <strong>{grade === null ? "—" : `${grade} đ`}</strong></span>
                              : <div className="flex flex-wrap items-center gap-1.5">
                                <label className="flex items-center gap-1 font-semibold">
                                  Chi đoàn
                                  <CriterionScoreInput
                                  item={item}
                                  label={`Điểm ${criterionCode(item.id)} của ${student.full_name} (${student.mssv})`}
                                  disabled={saving} value={grade ?? 0}
                                  onScore={(number) => {
                                    if (decision) {
                                      setDecisions((previous) => {
                                        const next = { ...previous };
                                        delete next[rowKey];
                                        return next;
                                      });
                                    }
                                    editScore(student.mssv, item.id, number);
                                  }}
                                  className="w-16 rounded-lg border border-slate-300 bg-white p-1.5 text-center font-bold text-[#004A52] sm:w-20"
                                  />
                                </label>
                                <button
                                  type="button" disabled={saving} aria-pressed={decision?.approved === true}
                                  onClick={() => {
                                    const score = decision?.approved === false ? decision.previousScore : grade ?? 0;
                                    setDecisions((previous) => ({ ...previous, [rowKey]: { approved: true, previousScore: score } }));
                                    editScore(student.mssv, item.id, score);
                                  }}
                                  className="min-h-9 rounded-lg border border-teal-300 bg-white px-2 font-bold text-teal-800 hover:bg-teal-50 aria-pressed:bg-teal-800 aria-pressed:text-white disabled:opacity-50"
                                >Duyệt</button>
                                <button
                                  type="button" disabled={saving} aria-pressed={decision?.approved === false}
                                  onClick={() => {
                                    const previousScore = decision?.approved === false ? decision.previousScore : grade ?? 0;
                                    setDecisions((previous) => ({ ...previous, [rowKey]: { approved: false, previousScore } }));
                                    editScore(student.mssv, item.id, 0);
                                  }}
                                  className="min-h-9 rounded-lg border border-red-300 bg-white px-2 font-bold text-red-800 hover:bg-red-50 aria-pressed:bg-red-800 aria-pressed:text-white disabled:opacity-50"
                                >Không duyệt</button>
                              </div>}
                          </div>
                          {(note || (canGrade && status === "Đã nộp")) && <div className="min-w-0 sm:col-span-3">
                            <CriterionNote label={`Ghi chú ${criterionCode(item.id)} · ${student.full_name}`} value={note} disabled={saving}
                              onChange={!canGrade || status !== "Đã nộp" ? undefined : (text) => {
                                setNotes((prev) => ({ ...prev, [student.mssv]: { ...prev[student.mssv], [item.id]: text } }));
                                setEdits((prev) => ({ ...prev, [student.mssv]: prev[student.mssv] ?? {} }));
                                onDirty(true);
                                setSaveFeedback(undefined);
                              }} />
                          </div>}
                        </li>
                      ))}
                    </ul>
                    <div className="flex justify-end border-t border-slate-200 pt-2">
                      <button
                        type="button"
                        onClick={(event) => {
                          const summary = event.currentTarget.closest("details")?.querySelector("summary");
                          setOpenItem("");
                          setShowAll(false);
                          window.requestAnimationFrame(() => {
                            summary?.focus({ preventScroll: true });
                            summary?.scrollIntoView({ block: "nearest" });
                          });
                        }}
                        className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-[#004A52] hover:bg-slate-100"
                      >Thu gọn mục ↑</button>
                    </div>
                  </div>
                )}
              </details>
            );
          })}
        </section>
      ))}
      {canGrade && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-100 bg-teal-50 p-3 shadow-sm">
          <span className="text-xs font-semibold text-slate-700">{toSave.length} phiếu cần lưu</span>
          <button type="button" disabled={!toSave.length || saving} onClick={saveScores} className="rounded-xl bg-[#004A52] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
            {saving ? "Đang lưu bảng điểm..." : "Lưu bảng điểm chi đoàn"}
          </button>
        </div>
      )}
      {saveFeedback && (
        <div role="status" className="space-y-1 rounded-xl border border-slate-200 p-3 text-sm">
          {saveFeedback.saved > 0 && <p className="font-semibold text-teal-800">Đã lưu {saveFeedback.saved} phiếu.</p>}
          {saveFeedback.errors.map((error) => <p className="text-red-700" key={error}>{error}</p>)}
        </div>
      )}
    </section>
  );
}
