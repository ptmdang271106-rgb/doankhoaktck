"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ProofLinks, proofUrls } from "@/components/ProofLinks";
import { drlFormProofSource } from "@/lib/drl-proof-scores";
import { criterionCode, DRL_SECTIONS_FULL, getDrlTotalScore } from "@/lib/drl-criteria";
import { getDRLScoreSummary } from "@/lib/drl-status";
import { getFacultySubmission, saveFacultyScores } from "./branch-actions";
import CriterionNote from "@/components/CriterionNote";
import { facultyTotal, type Notes } from "@/lib/drl-feedback";
import CriterionScoreInput from "./chi-doan/CriterionScoreInput";

type Detail = NonNullable<Awaited<ReturnType<typeof getFacultySubmission>>["data"]>;
type Evidence = Detail["proofs"][number];

const criteriaCodes = new Set(DRL_SECTIONS_FULL.flatMap((section) => section.items.map((item) => criterionCode(item.id))));

function EvidenceLinks({ evidence, attached }: { evidence: Evidence[]; attached?: string }) {
  const links = proofUrls([attached, ...evidence.map((proof) => proof.image)].filter(Boolean).join("\n"));
  if (!links.length && !evidence.length) return <span className="text-slate-400">—</span>;

  return (
    <div className="space-y-1">
      {evidence.map((proof) => (
        <div key={proof.id} className="text-xs [overflow-wrap:anywhere]">
          <span className="font-semibold text-slate-700">{proof.title}</span>
          <span className="ml-1 text-slate-500">{proof.source !== drlFormProofSource && `· ${proof.points ?? 0} đ `}· {proof.status || "Chờ duyệt"}</span>
        </div>
      ))}
      <ProofLinks value={links.join("\n")} />
    </div>
  );
}

export default function FacultySubmissionDialog({ semester, branch, mssv, onClose, onSaved }: {
  semester: string; branch: string; mssv: string; onClose: () => void; onSaved: (note?: { text: string; version: number }) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [result, setResult] = useState<Awaited<ReturnType<typeof getFacultySubmission>>>();
  const [self, setSelf] = useState<Record<string, number>>({});
  const [graded, setGraded] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<Notes>({});
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [rejected, setRejected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    let active = true;
    getFacultySubmission(semester, branch, mssv).then((value) => {
      if (!active) return;
      setResult(value);
      if (value.data) {
        setNotes(value.data.facultyFeedback.notes);
        setOverrides(value.data.facultyFeedback.overrides);
        setRejected(value.data.facultyFeedback.rejected);
      }
    }).catch(() => {
      if (active) setResult({ error: "Không tải được phiếu. Vui lòng mở lại để thử lại." });
    });
    return () => { active = false; };
  }, [semester, branch, mssv]);

  const detail = result?.data;
  const editable = detail && !detail.approved && detail.submission &&
    (detail.score.submitted === false || detail.submission.status === "Đã nộp") && detail.submission.final_score == null;
  const dirty = Boolean(detail && (Object.keys(self).length || Object.keys(graded).length ||
    notes !== detail.facultyFeedback.notes || overrides !== detail.facultyFeedback.overrides || rejected !== detail.facultyFeedback.rejected));
  const selfTotal = Object.keys(self).length ? getDrlTotalScore({ ...detail?.submission?.scores_detail, ...self }) : detail?.score.selfScore;
  const branchTotal = Object.keys(graded).length ? getDrlTotalScore({ ...detail?.score.details, ...graded }) : detail?.score.score;

  const proposed = facultyTotal({ ...detail?.score.details, ...graded }, branchTotal ?? 0, overrides);

  function changeFaculty(id: string, value?: number, reject = false) {
    setOverrides((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return next;
    });
    setRejected((prev) => reject ? [...prev.filter((key) => key !== id), id] : prev.filter((key) => key !== id));
  }

  function close() {
    if (!saving && (!dirty || window.confirm("Bỏ điểm và ghi chú chưa lưu rồi đóng phiếu?"))) onClose();
  }

  async function save() {
    if (!editable || !dirty || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await saveFacultyScores(semester, branch, mssv, {
        mode: "criteria", revision: detail.submission!.submission_revision, self, graded,
        notes, overrides, rejected, version: detail.facultyFeedback.version, autoApprove: true,
      });
      if (response.error) setError(response.error);
      else onSaved("savedNote" in response ? response.savedNote : undefined);
    } catch {
      setError("Chưa xác nhận được kết quả lưu. Hãy kiểm tra kết nối và mở lại phiếu.");
    } finally {
      setSaving(false);
    }
  }
  const saved = getDRLScoreSummary(detail?.submission);
  const selfSum = getDrlTotalScore(detail?.submission?.scores_detail ?? {});
  const branchSum = getDrlTotalScore(detail?.score.details ?? {});
  const finalScore = detail?.approved ? saved.finalScore : null;
  const proofsByCode = new Map<string, Evidence[]>();
  const otherEvidence: Evidence[] = [];
  for (const proof of detail?.proofs ?? []) {
    const code = String(proof.category_code ?? "").trim().toUpperCase();
    if (criteriaCodes.has(code)) {
      const group = proofsByCode.get(code) ?? [];
      group.push(proof);
      proofsByCode.set(code, group);
    } else {
      otherEvidence.push(proof);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => { event.preventDefault(); close(); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-5xl overflow-y-auto rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl backdrop:bg-slate-950/60"
    >
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white p-4 sm:items-center">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 id={heading} className="text-base font-bold text-[#004A52]">Chi tiết phiếu điểm rèn luyện</h2>
          <p className="mt-1 text-xs text-slate-600">
            {detail && <strong className="mr-2 text-slate-800">{detail.score.name}</strong>}
            {mssv} · Chi đoàn {branch}
          </p>
        </div>
        <button type="button" disabled={saving} onClick={close} className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#007A87] max-sm:min-h-11">Đóng</button>
      </header>

      <div className="space-y-4 p-4">
        {!result && <p role="status" className="text-sm text-slate-600">Đang tải phiếu và minh chứng.</p>}
        {result?.error && <p role="alert" className="text-sm text-red-700">{result.error}</p>}
        {detail && (
          <>
            <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl bg-teal-50 p-3 text-xs text-[#004A52]">
              <span>{detail.score.submitted === false ? "Chưa nộp phiếu" : "Đã nộp phiếu"}</span>
              <span>Tự chấm <strong>{selfTotal ?? 0} đ</strong></span>
              <span>Chi đoàn chấm <strong>{branchTotal == null ? "—" : `${branchTotal} đ`}</strong></span>
              <span>Điểm BTV duyệt <strong>{finalScore === null ? "—" : `${finalScore} đ`}</strong></span>
              <span className="font-bold">{detail.approved ? "BTV đã duyệt" : "Chờ BTV duyệt"}</span>
            </div>
            {editable ? (
              <label className="block text-xs font-bold text-[#004A52]">
                Ghi chú chung của BTV
                <textarea rows={2} maxLength={500} disabled={saving} value={notes.general ?? ""}
                  onChange={(event) => {
                    const text = event.target.value;
                    setNotes((prev) => ({ ...prev, general: text }));
                  }}
                  placeholder="Ghi chú cho toàn bộ phiếu, sinh viên sẽ thấy sau khi BTV duyệt"
                  className="mt-2 block w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-800 focus:border-teal-600" />
              </label>
            ) : notes.general && (
              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                <strong>Ghi chú chung của BTV</strong>
                <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{notes.general}</p>
              </div>
            )}
            {detail.submission &&
              (selfSum !== detail.score.selfScore || branchSum !== detail.score.score) && (
              <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                <p>Tổng điểm đã lưu khác tổng theo tiêu chí.</p>
                {selfSum !== detail.score.selfScore && <p>Tự chấm theo tiêu chí {selfSum} đ · Đã lưu {detail.score.selfScore} đ</p>}
                {branchSum !== detail.score.score && <p>Chi đoàn theo tiêu chí {branchSum} đ · Đã lưu {detail.score.score} đ</p>}
                {editable && <p>Khi sửa tiêu chí, hệ thống sẽ tính lại tổng của cột vừa sửa.</p>}
              </div>
            )}
            {detail.score.submitted !== false && !detail.submission && (
              <p className="text-xs text-slate-500">Bảng gửi có điểm chi đoàn. Dữ liệu tự chấm theo tiêu chí không còn trong hồ sơ.</p>
            )}

            {editable && <p className="text-xs text-slate-600">BTV mặc định lấy điểm lớp. Sửa cột BTV để chấm riêng. Nhấn “Lưu” sẽ lưu và duyệt phiếu này.</p>}
            {DRL_SECTIONS_FULL.map((section) => (
              <section key={section.id} className="overflow-hidden rounded-xl border border-slate-200">
                <h3 className="bg-slate-100 p-3 text-xs font-bold text-[#004A52]">{section.title} · Tối đa {section.maxPoints} đ</h3>
                <div className="p-2 md:overflow-x-auto md:p-0">
                  <table className="staff-responsive-table w-full text-left text-xs md:min-w-[800px]">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="w-4/12 p-2">Tiêu chí</th>
                        <th className="w-20 p-2 text-center">Tự chấm</th>
                        <th className="w-24 p-2 text-center">Chi đoàn chấm</th>
                        <th className="w-28 p-2 text-center">BTV chấm</th>
                        <th className="p-2">Minh chứng và ghi chú</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {section.items.map((item) => {
                        const selfScore = self[item.id] ?? detail.submission?.scores_detail?.[item.id] ?? 0;
                        const branchScore = graded[item.id] ?? detail.score.details?.[item.id] ?? 0;
                        const facultyScore = overrides[item.id] ?? branchScore;
                        const denied = rejected.includes(item.id);
                        const classDenied = branchScore === 0 && (selfScore > 0 || (Array.isArray(detail.score.details?.__rejected) && detail.score.details.__rejected.includes(item.id)));
                        function cell(isSelf: boolean) {
                          const value = isSelf ? selfScore : branchScore;
                          if (!editable || item.fixedScore !== undefined) return value;
                          const change = isSelf ? setSelf : setGraded;
                          const original = isSelf ? detail?.submission?.scores_detail?.[item.id] : detail?.score.details?.[item.id];
                          return <CriterionScoreInput item={item} disabled={saving} value={Number(value) || ""}
                            placeholder="0" label={`${criterionCode(item.id)} · ${isSelf ? "Tự chấm" : "Chi đoàn chấm"}`}
                            className="w-16 max-w-full rounded-lg border border-slate-300 bg-white p-2 text-center focus:border-teal-600 max-sm:min-h-11"
                            onScore={(next) => change((prev) => {
                              const edits = { ...prev };
                              if (next === Number(original ?? 0)) delete edits[item.id];
                              else edits[item.id] = next;
                              return edits;
                            })} />;
                        }
                        return (
                          <tr key={item.id} className={`align-top ${Math.abs(Number(selfScore)) > 0 || Math.abs(Number(branchScore)) > 0 ? "bg-emerald-50 hover:bg-emerald-100/70" : "hover:bg-slate-50"}`}>
                            <td className="p-2" data-full-row="true">
                              <div className="font-semibold text-slate-800">{criterionCode(item.id)} · {item.title}</div>
                              {item.subtext && <div className="mt-1 text-[11px] text-slate-500">{item.subtext}</div>}
                            </td>
                            <td className="p-2 text-center tabular-nums" data-label="Tự chấm">{cell(true)}</td>
                            <td className={`p-2 text-center font-bold tabular-nums ${classDenied ? "bg-red-100" : ""}`} data-label="Chi đoàn chấm">{cell(false)}</td>
                            <td className={`p-2 text-center font-bold ${denied || (facultyScore === 0 && branchScore > 0) ? "bg-red-100" : ""}`} data-label="BTV chấm">
                              {editable && item.fixedScore === undefined ? <div className="space-y-1">
                                <CriterionScoreInput item={item} value={facultyScore || ""} disabled={saving || denied}
                                  placeholder="0" label={`BTV chấm · ${criterionCode(item.id)}`}
                                  className="w-16 max-w-full rounded-lg border border-slate-300 bg-white p-2 text-center max-sm:min-h-11"
                                  onScore={(next) => changeFaculty(item.id, next === branchScore ? undefined : next)} />
                                <button type="button" disabled={saving} className="block w-full py-1 text-xs font-semibold text-red-700"
                                  onClick={() => denied ? changeFaculty(item.id) : changeFaculty(item.id, 0, true)}>
                                  {denied ? "Duyệt lại" : "Không duyệt"}
                                </button>
                                {!denied && item.id in overrides && <button type="button" disabled={saving} className="text-teal-800 underline"
                                  onClick={() => changeFaculty(item.id)}>Lấy điểm lớp</button>}
                              </div> : denied ? "0 · Không duyệt" : facultyScore}
                            </td>
                            <td className="p-2" data-label="Minh chứng và ghi chú" data-full-row="true">
                              <EvidenceLinks
                                evidence={proofsByCode.get(criterionCode(item.id)) ?? []}
                                attached={detail.submission?.proofs_detail?.[item.id]}
                              />
                              {detail.branchFeedback.notes[item.id] && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-orange-50 px-2 py-1.5 text-xs text-slate-700 [overflow-wrap:anywhere]">
                                <strong>Ghi chú lớp chấm · </strong>{detail.branchFeedback.notes[item.id]}
                              </p>}
                              <div className="mt-2 text-[11px] font-bold text-teal-800">Ghi chú BTV · {criterionCode(item.id)}</div>
                              <CriterionNote label={`Ghi chú BTV · ${criterionCode(item.id)}`} value={notes[item.id] ?? ""} disabled={saving}
                                onChange={editable ? (text) => setNotes((prev) => ({ ...prev, [item.id]: text })) : undefined} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
            {otherEvidence.length > 0 && (
              <section className="rounded-xl border border-slate-200 p-3">
                <h3 className="mb-2 text-xs font-bold text-[#004A52]">Minh chứng khác</h3>
                <EvidenceLinks evidence={otherEvidence} />
              </section>
            )}
          </>
        )}
      </div>
      {editable && (
        <footer className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white p-3 text-xs">
          {error && <p role="alert" className="w-full text-red-700">{error}</p>}
          <div>Tự chấm <strong>{selfTotal} đ</strong> · Chi đoàn <strong>{branchTotal} đ</strong> · BTV <strong>{proposed} đ</strong></div>
          <button type="button" disabled={!dirty || saving} onClick={save} className="min-h-11 rounded-lg bg-[#007A87] px-4 font-bold text-white disabled:opacity-50">
            {saving ? "Đang lưu…" : "Lưu điểm và ghi chú"}
          </button>
        </footer>
      )}
    </dialog>
  );
}
