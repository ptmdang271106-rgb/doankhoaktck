"use client";

import { studentResult } from "./result-actions";
import ResultDetails, { type ResultFields } from "./ResultDetails";
import SiteNotice from "@/components/SiteNotice";
import { criterionProofPoints, criterionScore, drlFormProofSource, getProofCriterionId, groupProofsByCriterion, isCriterionProof, isDrlFormAttachment, readExtraPoints, scoredProofSource } from "@/lib/drl-proof-scores";
import { pickCurrentSemester, semesterBoundary, semesterCloseTime } from "@/lib/branch-workflow";
import { siteImages } from "@/lib/site-images";
import React, { useCallback, useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ProofLinks, proofUrls } from "@/components/ProofLinks";
import { DRLStatusBadge } from "@/components/DRLStatusBadge";
import { getDRLScoreSummary } from "@/lib/drl-status";
import { criterionCode, DRL_SECTIONS_FULL, getDrlSectionScore, getDrlTotalScore, readDrlCriterionInput, type DRLCriterionItem } from "@/lib/drl-criteria";
import Footer from "@/components/Footer";
import { deleteProofFromStorage, uploadProofToGoogleDrive } from "@/lib/proof-storage";
import { isStoredProof } from "@/lib/media-urls";
import { useDrlDraftSync } from "./useDrlDraftSync";
import { notifyDrlSubmission } from "./draft-actions";
import { sameDrlSubmission } from "@/lib/drl-draft";

async function uploadProofFiles(files: File[], folder: string, mssv: string, onError?: (message: string) => void) {
  const urls: string[] = [];
  const errors: string[] = [];
  for (const file of files) {
    try {
      urls.push(await uploadProofToGoogleDrive(file, folder, mssv));
    } catch (error) {
      errors.push(`${file.name}: ${error instanceof Error ? error.message : "Tải thất bại"}`);
    }
  }
  if (errors.length) onError?.(errors.join("\n"));
  return urls.join("\n");
}

function combineProofs(...values: string[]) {
  return proofUrls(values.filter(Boolean).join("\n")).join("\n");
}

function getCriterionProofLinks(proofs: { category_code: string; source: unknown; image?: string }[]) {
  const links: Record<string, string> = {};
  for (const proof of proofs) {
    const itemId = getProofCriterionId(proof.category_code, itemIdsByCode);
    if (itemId && isCriterionProof(proof.source) && proof.image) {
      links[itemId] = combineProofs(links[itemId], proof.image);
    }
  }
  return links;
}

async function storeProofImages(value: string) {
  return proofUrls(value).join("\n");
}

const DRL_SECTIONS = DRL_SECTIONS_FULL;
const itemIdsByCode = new Map(DRL_SECTIONS.flatMap(section =>
  section.items.map(item => [criterionCode(item.id), item.id] as const)
));

type StudentSubmission = ResultFields & {
  status: string | null;
  self_score: number | string | null;
  branch_score: number | string | null;
  final_score: number | string | null;
  submitted_at: string | null;
  scores_detail: Record<string, number> | null;
  proofs_detail: Record<string, string> | null;
};

const studentSubmissionColumns = "status,self_score,branch_score,final_score,submitted_at,scores_detail,branch_scores_detail,proofs_detail";
const readStudentSubmission = (mssv: string, semesterId: string) => supabase
  .from("drl_submissions")
  .select(studentSubmissionColumns)
  .eq("mssv", mssv)
  .eq("semester_id", semesterId)
  .maybeSingle<StudentSubmission>();

function scoreCriteria(evidence: Record<string, number>, extras: Record<string, number>) {
  return Object.fromEntries(DRL_SECTIONS.flatMap((section) =>
    section.items.map((item) => [
      item.id, item.fixedScore ?? criterionScore(item, evidence[item.id] ?? 0, extras[item.id] ?? 0),
    ]),
  ));
}

const PROOF_CATEGORY_SECTIONS = DRL_SECTIONS.map((section) => ({
  id: section.id,
  label: section.title,
  items: section.items.map((item) => ({
    id: item.id,
    label: `${criterionCode(item.id)}. ${item.title.replace(/^\d+\.\s*/, "")}`,
    subtext: item.subtext,
    suggestedPoints: item.suggestedProofPoints,
    fixedScore: item.fixedScore,
  })),
}));

const proofCriteriaById = new Map(PROOF_CATEGORY_SECTIONS.flatMap((section) =>
  section.items.map((item) => [item.id, item] as const)
));


export default function CongDRLPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"proof" | "form" | "result">("proof");
  const [requestedCriterion, setRequestedCriterion] = useState<string | null>(null);

  const [semesters, setSemesters] = useState<any[]>([]);
  const [selectedSemester, setSelectedSemester] = useState("");
  const [portalStatus, setPortalStatus] = useState<{ semester: string; open: boolean; branchLocked: boolean; manualLocked?: boolean; error?: string }>();
  const selectedPortal = portalStatus?.semester === selectedSemester ? portalStatus : undefined;
  const isSemesterOpen = selectedPortal?.open === true && !selectedPortal.branchLocked;
  const branchClosedMessage = "Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa. Cổng nộp phiếu đã khóa.";
  const manualLockMessage = "Chi đoàn đã khóa cổng nộp phiếu. Sinh viên không thể nộp hoặc thêm minh chứng.";
  const closedPortalMessage = selectedPortal?.branchLocked ? (selectedPortal.manualLocked ? manualLockMessage : branchClosedMessage)
    : selectedPortal?.error || (selectedPortal ? "Cổng nộp phiếu của học kỳ đang đóng." : "Đang kiểm tra cổng nộp phiếu.");

  // portalStatus only refreshes every 15s, so re-check right before any write after the branch has sent its sheet.
  const confirmPortalOpen = async () => {
    const [lock, manualLock] = await Promise.all([
      supabase.rpc("drl_branch_portal_locked", { p_semester: selectedSemester, p_class: currentUser?.studentClass || "" }),
      supabase.from("drl_submission_locks").select("student_locked").eq("semester_id", selectedSemester).eq("branch_class", currentUser?.studentClass || "").maybeSingle(),
    ]);
    if (lock.error && manualLock.error) {
      setNotice({ type: "error", title: "Chưa kiểm tra được cổng nộp phiếu", message: "Vui lòng thử lại sau giây lát." });
      return false;
    }
    const isLocked = manualLock.error ? lock.data === true : manualLock.data?.student_locked === true;
    if (isLocked) {
      setPortalStatus({ semester: selectedSemester, open: false, branchLocked: true, manualLocked: true });
      setNotice({ type: "error", title: "Cổng nộp phiếu đã khóa", message: manualLockMessage });
      return false;
    }
    return true;
  };

  const [proofs, setProofs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [proofTitle, setProofTitle] = useState("");
  const [proofCriterionId, setProofCriterionId] = useState(PROOF_CATEGORY_SECTIONS[0].items[0].id);
  const [proofPoints, setProofPoints] = useState<number>(PROOF_CATEGORY_SECTIONS[0].items[0].suggestedPoints);
  const [proofUrl, setProofUrl] = useState("");
  const [submittingProof, setSubmittingProof] = useState(false);
  const [submittingForm, setSubmittingForm] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const selectedProofCriterion = proofCriteriaById.get(proofCriterionId) ?? PROOF_CATEGORY_SECTIONS[0].items[0];
  const uploadedProofCount = proofUrls(proofUrl).filter(isStoredProof).length;

  const [itemProofs, setItemProofs] = useState<{ [key: string]: string }>({});
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [deletingProofId, setDeletingProofId] = useState<string | number | null>(null);
  const [pendingProofToDelete, setPendingProofToDelete] = useState<string | null>(null);
  const [deletingPendingProof, setDeletingPendingProof] = useState(false);
  const [pendingSavedProof, setPendingSavedProof] = useState<any>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; title: string; message: string; criterionId?: string } | null>(null);
  const draftReadyRef = useRef<string | null>(null);
  const draftDirtyRef = useRef(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);

  // Điểm tự chấm luôn bắt đầu từ 0; chỉ khôi phục điểm đã lưu của đúng học kỳ.
  const [scoreInput, setScoreInput] = useState<{ itemId: string; value: string; changed: boolean } | null>(null);
  const [scoreError, setScoreError] = useState<{ itemId: string; message: string } | null>(null);
  const [extraPoints, setExtraPoints] = useState<{ [key: string]: number }>({});

  const [resultError, setResultError] = useState("");
  const [savedSubmission, setSavedSubmission] = useState<{ key: string; row: StudentSubmission | null }>();
  const submissionScope = useRef("");
  const submissionRequest = useRef(0);
  const dataRequest = useRef(0);
  const currentScope = `${currentUser?.mssv ?? ""}:${selectedSemester}`;
  const submission = savedSubmission?.key === currentScope ? savedSubmission.row : null;
  const submittedAt = submission?.submitted_at ?? null;
  const {
    status: drlStatus, workflowStatus: drlDisplayStatus, submitted, selfScore, branchScore, finalScore,
  } = getDRLScoreSummary(submission, selectedPortal?.branchLocked);
  const submittedScores = submission?.scores_detail ?? {};
  const submittedForm = submitted ? { total: selfScore ?? getDrlTotalScore(submittedScores), scores: submittedScores } : null;
  const [editingSubmittedForm, setEditingSubmittedForm] = useState(false);
  const canEditForm = isSemesterOpen && (!submittedForm || editingSubmittedForm);

  const refreshSubmission = useCallback(async (mssv: string, semesterId: string, isActive: () => boolean = () => true) => {
    const key = `${mssv}:${semesterId}`;
    if (submissionScope.current !== key) return;
    const request = ++submissionRequest.current;
    try {
      if (activeTab === "result") {
        const response = await studentResult(mssv, semesterId);
        if (!isActive() || submissionScope.current !== key || request !== submissionRequest.current) return;
        setResultError(response.error ?? "");
        if (!response.error) {
          setSavedSubmission({ key, row: response.data ?? null });
          return;
        }
      }
      const { data, error } = await readStudentSubmission(mssv, semesterId);
      if (!error && isActive() && submissionScope.current === key && request === submissionRequest.current) {
        setSavedSubmission({ key, row: data });
      }
    } catch {
      if (activeTab === "result" && isActive() && submissionScope.current === key && request === submissionRequest.current) {
        setResultError("Chưa cập nhật được kết quả. Hệ thống sẽ tự thử lại.");
      }
    }
  }, [activeTab]);

  const getDraftKey = (mssv: string, semesterId: string) => `drl-draft:${mssv}:${semesterId}`;

  const readDraft = (mssv: string, semesterId: string) => {
    try {
      const raw = window.localStorage.getItem(getDraftKey(mssv, semesterId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return {
        scores: parsed?.scores && typeof parsed.scores === "object" ? parsed.scores : {},
        extraPoints: parsed?.extraPoints && typeof parsed.extraPoints === "object" ? parsed.extraPoints : undefined,
        itemProofs: parsed?.itemProofs && typeof parsed.itemProofs === "object" ? parsed.itemProofs : {},
        updatedAt: typeof parsed?.updatedAt === "number" ? parsed.updatedAt : null,
      };
    } catch {
      return null;
    }
  };

  const markDraftDirty = () => {
    if (!currentUser?.mssv || !selectedSemester) return;
    draftReadyRef.current = getDraftKey(currentUser.mssv, selectedSemester);
    draftDirtyRef.current = true;
  };

  useEffect(() => {
    if (!currentUser?.mssv || !selectedSemester) return;
    const key = getDraftKey(currentUser.mssv, selectedSemester);
    if (draftReadyRef.current !== key || !draftDirtyRef.current) return;
    try {
      const updatedAt = Date.now();
      window.localStorage.setItem(key, JSON.stringify({ extraPoints, itemProofs, updatedAt }));
      setDraftSavedAt(updatedAt);
    } catch {
      // localStorage có thể bị chặn ở chế độ riêng tư; dữ liệu vẫn được giữ trong state.
    }
  }, [extraPoints, itemProofs, currentUser?.mssv, selectedSemester]);

  useEffect(() => {
    const fetchSemesters = async () => {
      const { data } = await supabase.from("drl_semesters").select("*").order("created_at", { ascending: false });
      if (data && data.length > 0) {
        setSemesters(data);
        const params = new URLSearchParams(window.location.search);
        const requested = params.get("semester");
        if (params.get("tab") === "form") setActiveTab("form");
        const active = (requested ? data.find((s) => s.id === requested) : undefined) || pickCurrentSemester(data) || data[0];
        setSelectedSemester(active.id);
      }
    };
    fetchSemesters();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    if (!selectedSemester || !currentUser?.mssv) return;
    let active = true;
    let request = 0;
    async function refreshPortal() {
      const current = ++request;
      const [semester, lock, manualLock] = await Promise.all([
        supabase.from("drl_semesters").select("is_active,start_date,end_date,closed_at").eq("id", selectedSemester).maybeSingle(),
        supabase.rpc("drl_branch_portal_locked", { p_semester: selectedSemester, p_class: currentUser.studentClass || "" }),
        supabase.from("drl_submission_locks").select("student_locked").eq("semester_id", selectedSemester).eq("branch_class", currentUser.studentClass || "").maybeSingle(),
      ]);
      if (!active || current !== request) return;

      const now = Date.now();
      const manualLocked = manualLock.data?.student_locked === true;
      // The lock table is the source of truth for the BTV open/close switch.
      // Keep the RPC only as a fallback for installations that have not run the
      // additive lock migration yet.
      const branchLocked = manualLock.error ? (!lock.error && lock.data === true) : manualLocked;
      const date = semester.data;
      const error = semester.error || (lock.error && manualLock.error) ? "Không kiểm tra được cổng nộp phiếu. Vui lòng tải lại trang." : undefined;
      const open = !error && Boolean(date?.is_active && now >= semesterBoundary(date.start_date) && now < semesterCloseTime(date));
      setPortalStatus((previous) => {
        if (error && previous?.semester === selectedSemester && previous.branchLocked) return previous;
        return { semester: selectedSemester, open, branchLocked, manualLocked, error };
      });
    }
    const timer = window.setInterval(refreshPortal, 15000);
    window.addEventListener("focus", refreshPortal);
    void refreshPortal();
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshPortal);
    };
  }, [selectedSemester, currentUser?.mssv, currentUser?.studentClass]);

  useEffect(() => {
    const saved = localStorage.getItem("ctut_current_user");
    if (!saved) {
      router.push("/dang-nhap?redirect=/tra-cuu");
      return;
    }
    const user = JSON.parse(saved);
    setCurrentUser(user);
    if (selectedSemester) {
      loadData(user.mssv, selectedSemester);
    }
  }, [selectedSemester, router]);

  useEffect(() => {
    if (!selectedSemester || !currentUser?.mssv || loading || submittingForm) return;
    let active = true;
    const refresh = () => {
      void refreshSubmission(currentUser.mssv, selectedSemester, () => active);
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 15000);
    window.addEventListener("focus", refresh);
    refresh();
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [activeTab, currentUser?.mssv, selectedSemester, loading, submittingForm, refreshSubmission]);

  const loadData = async (mssv: string, semesterId: string) => {
    const request = ++dataRequest.current;
    const resultRequest = ++submissionRequest.current;
    const key = `${mssv}:${semesterId}`;
    submissionScope.current = key;
    setLoading(true);
    const draftKey = getDraftKey(mssv, semesterId);
    const draft = readDraft(mssv, semesterId);
    draftReadyRef.current = draftKey;
    draftDirtyRef.current = false;
    setDraftSavedAt(draft?.updatedAt || null);
    setExtraPoints({});
    setScoreInput(null);
    setScoreError(null);
    setEditingSubmittedForm(false);
    setProofs([]);
    setItemProofs(draft?.itemProofs || {});
    try {
      const [proofResult, resultResponse, submissionResult] = await Promise.all([
        supabase.from("proofs").select("*").eq("mssv", mssv).eq("semester_id", semesterId)
          .order("created_at", { ascending: false }),
        activeTab === "result" ? studentResult(mssv, semesterId) : Promise.resolve(null),
        readStudentSubmission(mssv, semesterId),
      ]);
      if (request !== dataRequest.current) return;
      const proofData = proofResult.data;
      const drlData = resultResponse && !resultResponse.error
        ? (resultResponse.data ?? null)
        : submissionResult.data;
      if (resultResponse) setResultError(resultResponse.error ?? "");
      if ((resultResponse && !resultResponse.error) || !submissionResult.error) {
        if (resultRequest === submissionRequest.current) {
          setSavedSubmission({ key, row: drlData });
        }
      }

      const proofMap: Record<string, string> = {};
      if (proofData) setProofs(proofData);
      Object.entries(draft?.itemProofs || {}).forEach(([itemId, links]) => {
        if (typeof links === "string") proofMap[itemId] = links;
      });

      const previousScores = draft
        ? draft.extraPoints ? { extraPoints: draft.extraPoints } : draft.scores
        : drlData?.scores_detail;
      draftDirtyRef.current = Boolean(draft);
      // Khôi phục tổng đã nộp ngay cả khi điểm minh chứng hiện tại đã thay đổi.
      const proofPoints = criterionProofPoints(proofData || [], itemIdsByCode, {
        includeLegacyAttachmentPoints: Boolean(draft && !draft.extraPoints),
      });
      setExtraPoints(readExtraPoints(previousScores, proofPoints, { restoreSubmittedTotals: !draft }));

      if (drlData) {
        for (const [item, value] of Object.entries(drlData.proofs_detail || {})) {
          if (typeof value === "string") proofMap[item] = combineProofs(proofMap[item], value);
        }
        setItemProofs({ ...proofMap });
      }
    } catch (e) {
      console.error(e);
    } finally {
      if (request === dataRequest.current) setLoading(false);
    }
  };


  useEffect(() => {
    if (activeTab !== "form" || !requestedCriterion) return;
    const frame = window.requestAnimationFrame(() => {
      const target = [
        document.getElementById(`drl-mobile-${requestedCriterion}`),
        document.getElementById(`drl-desktop-${requestedCriterion}`),
      ].find((row) => row?.getClientRects().length);
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "center" });
      }
      setRequestedCriterion(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab, requestedCriterion]);

  const openFormCriterion = (itemId: string) => {
    setNotice(null);
    setRequestedCriterion(itemId);
    setActiveTab("form");
  };

  const renderProofCriterion = (_source: unknown, categoryCode: unknown) => {
    const itemId = getProofCriterionId(categoryCode, itemIdsByCode);
    if (!itemId) return String(categoryCode ?? "");
    const code = criterionCode(itemId);
    return (
      <button type="button" aria-label={`Xem mục ${code} trong phiếu ĐRL`} onClick={() => openFormCriterion(itemId)} className="font-semibold text-[#007A87] underline underline-offset-2">
        {code}
      </button>
    );
  };

  const proofPointsByItem = criterionProofPoints(proofs, itemIdsByCode);
  const proofsByCriterion = groupProofsByCriterion(proofs, itemIdsByCode);
  const savedProofLinks = getCriterionProofLinks(proofs);
  const readOnlySubmission = canEditForm ? null : submittedForm;
  const hasFormScores = canEditForm || readOnlySubmission !== null;
  const itemScores = readOnlySubmission?.scores ?? (canEditForm ? scoreCriteria(proofPointsByItem, extraPoints) : {});

  const renderCriterionProofSummary = (itemId: string) => {
    const entries = (proofsByCriterion[itemId] ?? []).filter((proof) => !isDrlFormAttachment(proof));
    if (!entries.length) return null;
    return (
      <div className="mb-1 space-y-1">
        {entries.map((proof, idx) => (
          <div key={proof.id || idx} className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-700">
            <span className="font-semibold leading-snug">{proof.title}</span>
            {Number(proof.points) > 0 && (
              <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-[#004A52]">
                +{proof.points} đ
              </span>
            )}
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              proof.status === "Đã duyệt" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
            }`}>
              {proof.status || "Đã ghi nhận"}
            </span>
          </div>
        ))}
      </div>
    );
  };

  const renderCriterionScore = (item: DRLCriterionItem) => {
    if (!canEditForm || item.fixedScore !== undefined) {
      return (
        <span className="inline-flex h-8 w-14 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 font-bold text-slate-700">
          {hasFormScores ? itemScores[item.id] ?? 0 : "—"}
        </span>
      );
    }
    const evidenceScore = proofPointsByItem[item.id] ?? 0;
    const additionalScore = extraPoints[item.id] ?? 0;
    const totalScore = itemScores[item.id];
    const editing = scoreInput?.itemId === item.id;
    const displayedAdditional = editing ? readDrlCriterionInput(item, scoreInput.value) : 0;
    const error = editing && !item.allowDeduction && Number(scoreInput.value) < 0
      ? "Vui lòng nhập số điểm từ 0 trở lên."
      : scoreError?.itemId === item.id ? scoreError.message : "";

    return (
      <>
        <input
          type={item.allowDeduction ? "text" : "number"}
          inputMode={item.allowDeduction ? "text" : "decimal"}
          disabled={!canEditForm || loading || submittingForm}
          min={item.allowDeduction ? undefined : 0}
          step="any"
          placeholder={editing ? undefined : String(evidenceScore)}
          value={editing ? scoreInput.value : additionalScore !== 0 ? totalScore : ""}
          aria-label={`Điểm ${item.allowDeduction ? "cộng hoặc trừ" : "nhập thêm"} cho tiêu chí ${criterionCode(item.id)}`}
          aria-invalid={Boolean(error)}
          onFocus={() => {
            setScoreError(null);
            setScoreInput({ itemId: item.id, value: "", changed: false });
          }}
          onChange={(event) => {
            setScoreError(null);
            setScoreInput({ itemId: item.id, value: event.target.value, changed: true });
            const score = readDrlCriterionInput(item, event.target.value);
            if (event.currentTarget.validity.badInput || score === null || score === additionalScore) return;
            markDraftDirty();
            setExtraPoints((previous) => ({ ...previous, [item.id]: score }));
            draftSync.record({
              id: crypto.randomUUID(), itemId: item.id, score, at: new Date().toISOString(),
              base: { extraPoints, itemProofs, evidence: draftEvidence },
            });
          }}
          onBlur={(event) => {
            setScoreInput(null);
            if (!canEditForm || !editing || !scoreInput.changed) return;
            if (event.currentTarget.validity.badInput || displayedAdditional === null) {
              setScoreError({ itemId: item.id, message: "Vui lòng nhập điểm hợp lệ." });
              return;
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          className="h-8 w-14 rounded-lg border border-slate-300 bg-white text-center font-bold text-[#EE6425] outline-none placeholder:text-slate-400 focus:border-[#EE6425] disabled:bg-slate-100"
        />
        {error && <span role="status" className="mt-1 block max-w-32 text-[10px] font-semibold text-red-700">{error}</span>}
        {editing && !error && additionalScore !== 0 && (
          <span className="mt-1 block max-w-32 text-[10px] text-slate-600">
            {additionalScore < 0 ? `Đã trừ ${-additionalScore}` : `Đã thêm ${additionalScore}`} đ. Nhập 0 để xóa.
          </span>
        )}
        {(totalScore !== 0 || additionalScore !== 0) && (
          <span className="mt-1 block text-[10px] font-semibold text-teal-700">
            {evidenceScore > 0 && `${item.allowDeduction ? "Minh chứng" : "Tối thiểu"} ${evidenceScore} đ · `}Tổng {totalScore} đ
          </span>
        )}
      </>
    );
  };

  const handleFileUploadTab1 = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    e.currentTarget.value = "";
    if (!files.length || submittingForm) return;
    if (!(await confirmPortalOpen())) return;
    setUploadingFile(true);
    try {
      const uploaded = await uploadProofFiles(files, `${selectedSemester}/${currentUser.mssv}`, currentUser.mssv, (message) => setNotice({ type: "error", title: "Có tệp tải lên thất bại", message }));
      setProofUrl(prev => combineProofs(prev, uploaded));
    } catch (error) {
      setNotice({ type: "error", title: "Tải minh chứng thất bại", message: error instanceof Error ? error.message : "Vui lòng thử lại." });
    } finally {
      setUploadingFile(false);
    }
  };

  const handleFileUploadItem = async (itemId: string, itemTitle: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    e.currentTarget.value = "";
    if (!files.length) return;

    if (!canEditForm || loading || submittingForm || submittingProof || uploadingItemId) return;
    if (!(await confirmPortalOpen())) return;
    setUploadingItemId(itemId);
    try {
      let uploadFailed = false;
      const uploadedUrl = await uploadProofFiles(files, `${selectedSemester}/${currentUser.mssv}`, currentUser.mssv, (message) => {
        uploadFailed = true;
        setNotice({ type: "error", title: "Có tệp tải lên thất bại", message });
      });
      if (!uploadedUrl) return;
      const record = {
        mssv: currentUser.mssv,
        full_name: currentUser.fullName,
        title: itemTitle,
        category_code: criterionCode(itemId),
        semester_id: selectedSemester,
        points: 0,
        image: uploadedUrl,
        source: drlFormProofSource,
        status: "Đã nạp theo phiếu",
        created_at: new Date().toISOString(),
      };
      const { data: savedRecords, error } = await supabase
        .from("proofs")
        .insert([record])
        .select("*");
      if (error) throw new Error(error.message);
      setProofs(prev => [savedRecords?.[0] || record, ...prev]);
      markDraftDirty();
      if (!uploadFailed) {
        setNotice({ type: "success", title: "Tải minh chứng thành công", message: `Đã đính kèm tệp vào mục ${criterionCode(itemId)}. Bạn có thể nhập điểm trực tiếp trong ô Điểm tiêu chí.` });
      }
    } catch (error) {
      setNotice({ type: "error", title: "Tải minh chứng thất bại", message: error instanceof Error ? error.message : "Vui lòng thử lại." });
    } finally {
      setUploadingItemId(null);
    }
  };

  const grandTotalScore = readOnlySubmission?.total ?? getDrlTotalScore(itemScores);
  const draftEvidence = Object.fromEntries(DRL_SECTIONS.flatMap((section) =>
    section.items.map((item) => [item.id, item.fixedScore ?? proofPointsByItem[item.id] ?? 0]),
  ));
  const draftSync = useDrlDraftSync({
    mssv: currentUser?.mssv, semester: selectedSemester, enabled: !loading, submittedAt,
    onSnapshot(snapshot, version) {
      if (version) {
        if (currentUser?.mssv && !sameDrlSubmission(version.submitted_at, submittedAt)) {
          void refreshSubmission(currentUser.mssv, selectedSemester);
        }
        return;
      }
      setItemProofs((previous) => ({ ...previous, ...snapshot.itemProofs }));
      setExtraPoints(snapshot.extraPoints);
    },
  });

  const handleDeleteProof = (proof: any) => setPendingSavedProof(proof);

  const confirmDeleteSavedProof = async () => {
    const proof = pendingSavedProof;
    if (!proof || !isSemesterOpen) return;
    if (!(await confirmPortalOpen())) { setPendingSavedProof(null); return; }
    const proofId = Number(proof.id);
    if (!Number.isInteger(proofId) || proofId <= 0) {
      setPendingSavedProof(null);
      setNotice({
        type: "error",
        title: "Không xóa được minh chứng",
        message: "Minh chứng này không có mã bản ghi hợp lệ. Vui lòng tải lại trang rồi thử xóa lại.",
      });
      return;
    }
    setDeletingProofId(proofId);
    try {
      for (const url of proofUrls(proof.image)) await deleteProofFromStorage(url);
      const { error } = await supabase.from("proofs").delete().eq("id", proofId);
      if (error) throw new Error(error.message);

      setProofs((prev) => prev.filter((item) => Number(item.id) !== proofId));

      const itemId = getProofCriterionId(proof.category_code, itemIdsByCode);
      const nextItemProofs = { ...itemProofs };
      if (itemId && itemProofs[itemId]) {
        const remainingUrls = proofUrls(itemProofs[itemId]).filter((u) => !proofUrls(proof.image).includes(u));
        nextItemProofs[itemId] = remainingUrls.join("\n");
        markDraftDirty();
        setItemProofs(nextItemProofs);
        const { error: syncError } = await supabase
          .from("drl_submissions")
          .update({ proofs_detail: Object.fromEntries(Object.entries(nextItemProofs).map(([id, links]) => [id, proofUrls(links).join("\n")])) })
          .eq("mssv", currentUser.mssv)
          .eq("semester_id", selectedSemester);
        if (syncError) throw new Error(syncError.message);
      }

      setPendingSavedProof(null);
      setNotice({ type: "success", title: "Đã xóa minh chứng", message: "Tệp và dữ liệu minh chứng đã được xóa thành công." });
      setEditingSubmittedForm(true);
    } catch (err: any) {
      setNotice({ type: "error", title: "Không xóa được minh chứng", message: err.message || "Vui lòng thử lại." });
    } finally {
      setDeletingProofId(null);
    }
  };

  const handleRemovePendingProof = async (url: string) => {
    setPendingProofToDelete(url);
  };

  const confirmRemovePendingProof = async () => {
    if (!pendingProofToDelete) return;
    setDeletingPendingProof(true);
    try {
      await deleteProofFromStorage(pendingProofToDelete);
      setProofUrl((current) => proofUrls(current).filter((item) => item !== pendingProofToDelete).join("\n"));
      setPendingProofToDelete(null);
    } catch (error) {
      setNotice({ type: "error", title: "Không xóa được tệp", message: error instanceof Error ? error.message : "Vui lòng thử lại." });
    } finally {
      setDeletingPendingProof(false);
    }
  };

  // Xóa minh chứng ngay tại tiêu chí trong phiếu DRL và đồng bộ với danh sách minh chứng.
  const handleRemoveItemProof = async (itemId: string, url: string) => {
    if (!canEditForm || submittingForm) return;
    if (!(await confirmPortalOpen())) return;
    const affectedProofs = proofs.filter((proof) =>
      isCriterionProof(proof.source) &&
      getProofCriterionId(proof.category_code, itemIdsByCode) === itemId &&
      proofUrls(proof.image).includes(url),
    );
    const nextUrls = proofUrls(itemProofs[itemId]).filter((item) => item !== url);

    try {
      await deleteProofFromStorage(url);

      for (const proof of affectedProofs) {
        const proofId = Number(proof.id);
        if (!Number.isInteger(proofId) || proofId <= 0) continue;
        const remaining = proofUrls(proof.image).filter((item) => item !== url);
        const result = remaining.length
          ? await supabase.from("proofs").update({ image: remaining.join("\n") }).eq("id", proofId)
          : await supabase.from("proofs").delete().eq("id", proofId);
        if (result.error) throw new Error(result.error.message);
      }

      const nextItemProofs = { ...itemProofs, [itemId]: nextUrls.join("\n") };
      markDraftDirty();
      setItemProofs(nextItemProofs);
      setProofs((previous) => previous.flatMap((proof) => {
        const proofId = Number(proof.id);
        if (!affectedProofs.some((item) => Number(item.id) === proofId)) return [proof];
        const remaining = proofUrls(proof.image).filter((item) => item !== url);
        return remaining.length ? [{ ...proof, image: remaining.join("\n") }] : [];
      }));

      if (currentUser?.mssv) {
        const { error } = await supabase
          .from("drl_submissions")
          .update({ proofs_detail: Object.fromEntries(Object.entries(nextItemProofs).map(([id, links]) => [id, proofUrls(links).join("\n")])) })
          .eq("mssv", currentUser.mssv)
          .eq("semester_id", selectedSemester);
        if (error) throw new Error(error.message);
      }

      setNotice({ type: "success", title: "Đã xóa minh chứng", message: "Minh chứng đã được xóa khỏi phiếu DRL và danh sách minh chứng." });
    } catch (error) {
      setNotice({ type: "error", title: "Không xóa được minh chứng", message: error instanceof Error ? error.message : "Vui lòng thử lại." });
    }
  };

  const handleUploadProofTab1 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSemesterOpen || loading || submittingForm || submittingProof || uploadingFile || uploadingItemId) return;
    if (!(await confirmPortalOpen())) return;

    if (!proofUrls(proofUrl).length || proofUrls(proofUrl).some(url => !/^https?:\/\//i.test(url))) {
      setNotice({ type: "error", title: "Liên kết chưa hợp lệ", message: "Vui lòng nhập một liên kết http hoặc https trên mỗi dòng." });
      return;
    }
    const evidencePoints = selectedProofCriterion.fixedScore === undefined ? proofPoints : 0;
    if (!Number.isFinite(evidencePoints) || evidencePoints < 0) {
      setNotice({ type: "error", title: "Điểm minh chứng chưa hợp lệ", message: "Vui lòng nhập số điểm từ 0 trở lên." });
      return;
    }
    setSubmittingProof(true);
    try {
      const newProof = {
        mssv: currentUser.mssv,
        full_name: currentUser.fullName,
        title: proofTitle,
        category_code: criterionCode(selectedProofCriterion.id),
        semester_id: selectedSemester,
        points: evidencePoints,
        image: await storeProofImages(proofUrl),
        source: scoredProofSource,
        status: "Đã duyệt",
        created_at: new Date().toISOString(),
      };

      const { data: savedProof, error } = await supabase.from("proofs").insert([newProof]).select("*").single();
      if (error) throw new Error(error.message);
      setProofs((previous) => [savedProof, ...previous]);
      setEditingSubmittedForm(true);
      setNotice({
        type: "success",
        title: "Nộp minh chứng thành công",
        message: evidencePoints > 0
          ? `Minh chứng đã xuất hiện ở mục ${newProof.category_code} trong phiếu ĐRL và được cộng tự động ${evidencePoints} điểm (không cần duyệt).`
          : `Minh chứng đã được đính kèm vào mục ${newProof.category_code} trong phiếu ĐRL.`,
        criterionId: selectedProofCriterion.id,
      });
      setProofTitle("");
      setProofUrl("");
    } catch (err: any) {
      setNotice({ type: "error", title: "Không nộp được minh chứng", message: err.message || "Vui lòng thử lại." });
    }
    setSubmittingProof(false);
  };

  const handleSubmitDRLForm = async () => {
    if (!canEditForm || loading || submittingForm || submittingProof || uploadingFile || uploadingItemId || deletingProofId !== null) return;
    if (Object.values(itemScores).some((score) => !Number.isFinite(score))) {
      setNotice({ type: "error", title: "Điểm tiêu chí chưa hợp lệ", message: "Vui lòng kiểm tra lại điểm minh chứng và điểm nhập thêm." });
      return;
    }

    setSubmittingForm(true);
    try {
      try {
        localStorage.setItem(getDraftKey(currentUser.mssv, selectedSemester), JSON.stringify({ extraPoints, itemProofs, updatedAt: Date.now() }));
      } catch {
        // The form remains available in memory if the browser blocks storage.
      }
      const sync = await draftSync.flush();
      if (!sync || sync.status === "blocked") {
        setNotice({
          type: "error", title: "Chưa nộp được phiếu ĐRL",
          message: sync?.message || "Đang khôi phục bản nháp. Vui lòng bấm nộp lại sau giây lát.",
        });
        return;
      }
      const journal = sync.journal;
      const staleMessage = "Phiếu vừa thay đổi trên thiết bị khác. Hãy kiểm tra bản mới trước khi nộp lại.";
      if (journal && !sameDrlSubmission(journal.submittedAt, submittedAt)) {
        setNotice({ type: "error", title: "Phiếu đã thay đổi", message: staleMessage });
        return;
      }
      const latestDraft = sync.status === "local" ? sync.snapshot
        : sync.journal.latest?.is_final ? null : sync.journal.latest?.snapshot;
      const pointsToSubmit = latestDraft?.extraPoints ?? extraPoints;
      const { data: latestProofs, error: proofError } = await supabase.from("proofs").select("*")
        .eq("mssv", currentUser.mssv).eq("semester_id", selectedSemester);
      if (proofError) throw new Error("Chưa tải được điểm minh chứng. Bản nháp vẫn được giữ, vui lòng thử lại.");
      const evidenceToSubmit = criterionProofPoints(latestProofs, itemIdsByCode);
      const scoresToSubmit = scoreCriteria(evidenceToSubmit, pointsToSubmit);
      const totalToSubmit = getDrlTotalScore(scoresToSubmit);
      const proofLinksToSubmit = getCriterionProofLinks(latestProofs);
      const linksToSubmit = { ...latestDraft?.itemProofs, ...itemProofs };
      if (Object.entries(scoresToSubmit).some(([itemId, points]) => points !== itemScores[itemId])) {
        markDraftDirty();
        setProofs(latestProofs);
        setExtraPoints(pointsToSubmit);
        setItemProofs(linksToSubmit);
        setNotice({
          type: "error", title: "Điểm tự chấm vừa thay đổi",
          message: totalToSubmit === grandTotalScore
            ? "Điểm của một số mục vừa thay đổi. Hãy xem lại phiếu và bấm nộp lần nữa."
            : `Tổng điểm vừa đổi từ ${grandTotalScore} thành ${totalToSubmit}. Hãy xem lại phiếu và bấm nộp lần nữa.`,
        });
        return;
      }
      const proofItemIds = new Set([...Object.keys(linksToSubmit), ...Object.keys(proofLinksToSubmit)]);
      const mssv = currentUser.mssv;
      const semesterId = selectedSemester;
      const [lock, manualLock] = await Promise.all([
        supabase.rpc("drl_branch_portal_locked", { p_semester: semesterId, p_class: currentUser.studentClass || "" }),
        supabase.from("drl_submission_locks").select("student_locked").eq("semester_id", semesterId).eq("branch_class", currentUser.studentClass || "").maybeSingle(),
      ]);
      if (lock.error && manualLock.error) throw new Error("Chưa kiểm tra được trạng thái gửi của chi đoàn. Vui lòng thử lại.");
      const isLocked = manualLock.error ? lock.data === true : manualLock.data?.student_locked === true;
      if (isLocked) {
        setPortalStatus({ semester: semesterId, open: false, branchLocked: true });
        setNotice({ type: "error", title: "Cổng nộp phiếu đã khóa", message: manualLockMessage });
        return;
      }
      const submission = {
        student_name: currentUser.fullName,
        student_class: currentUser.studentClass,
        self_score: totalToSubmit,
        scores_detail: {
          ...scoresToSubmit, extraPoints: pointsToSubmit,
          ...(journal ? { _draftVersion: journal.latest?.version ?? 0 } : {}),
        },
        proofs_detail: Object.fromEntries(await Promise.all(Array.from(proofItemIds,
          async (id) => [id, await storeProofImages(combineProofs(linksToSubmit[id], proofLinksToSubmit[id]))]
        ))),
        status: "Đã nộp",
        submitted_at: new Date().toISOString(),
      };

      // UPSERT runs the insert trigger even when the semester already has a phiếu.
      // Update existing forms without sending any of the protected grading fields.
      const updateSubmission = () => {
        const query = supabase.from("drl_submissions").update(submission).eq("mssv", mssv).eq("semester_id", semesterId);
        return (submittedAt ? query.eq("submitted_at", submittedAt) : query.is("submitted_at", null))
          .select(studentSubmissionColumns).maybeSingle<StudentSubmission>();
      };

      const existing = await updateSubmission();
      let savedRow = existing.data;
      let errorMessage = existing.error?.message;
      if (!existing.error && !existing.data && submittedAt) {
        errorMessage = staleMessage;
      } else if (!existing.error && !existing.data) {
        const { data, error } = await supabase.from("drl_submissions").insert({
          ...submission,
          mssv,
          semester_id: semesterId,
          final_score: null,
          branch_score: null,
          branch_scores_detail: null,
          submission_revision: 0,
        }).select(studentSubmissionColumns).single<StudentSubmission>();
        savedRow = data;
        errorMessage = error?.message;
        if (error?.code === "23505") {
          const retry = await updateSubmission();
          savedRow = retry.data;
          errorMessage = retry.error?.message ?? (retry.data ? undefined : staleMessage);
        }
      }

      if (errorMessage) {
        setNotice({ type: "error", title: "Không lưu được phiếu ĐRL", message: errorMessage });
      } else if (savedRow) {
        submissionRequest.current++;
        setSavedSubmission({
          key: `${mssv}:${semesterId}`,
          row: savedRow,
        });
        draftSync.clear();
        void notifyDrlSubmission(mssv, semesterId).catch(() => undefined);
        try {
          window.localStorage.removeItem(getDraftKey(currentUser.mssv, selectedSemester));
        } catch {
          // Không ảnh hưởng đến việc nộp phiếu nếu trình duyệt không cho phép xóa localStorage.
        }
        draftDirtyRef.current = false;
        setDraftSavedAt(null);
        setNotice({ type: "success", title: "Nộp phiếu ĐRL thành công", message: "BCH Chi đoàn sẽ sớm kiểm tra và duyệt điểm của bạn." });
        loadData(currentUser.mssv, selectedSemester);
      } else {
        setNotice({ type: "error", title: "Chưa xác nhận được phiếu ĐRL", message: "Bản nháp vẫn được giữ. Hãy kiểm tra mục Kết quả trước khi nộp lại." });
      }
    } catch (err: any) {
      setNotice({ type: "error", title: "Lỗi hệ thống", message: err.message || "Vui lòng thử lại." });
    } finally {
      setSubmittingForm(false);
    }
  };

  if (!currentUser) return null;

  const renderStudentProofsSection = (heading: string) => (
    <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200">
      <h2 className="text-sm font-black text-[#004A52] uppercase mb-3 sm:mb-4">
        {heading}
      </h2>
      {proofs.length === 0 ? (
        <div className="text-center py-8 text-xs text-slate-400">Học kỳ này chưa có minh chứng nào.</div>
      ) : (
        <>
          {/* MOBILE CARDS (KHÔNG KÉO NGANG) */}
          <div className="md:hidden space-y-2.5">
            {proofs.map((p, idx) => (
              <div key={p.id || idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 font-bold text-slate-800 leading-snug [overflow-wrap:anywhere]">{p.title}</div>
                  {!isDrlFormAttachment(p) && <span className="font-black text-[#EE6425] flex-shrink-0">+{p.points}đ</span>}
                </div>
                <div className="text-[11px] text-slate-600">{renderProofCriterion(p.source, p.category_code)}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                  <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                    p.status === "Đã duyệt" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
                  }`}>
                    {p.status || "Đã ghi nhận"}
                  </span>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <ProofLinks value={p.image} />
                    {isSemesterOpen && (
                      <button
                        type="button"
                        disabled={deletingProofId === p.id}
                        onClick={() => handleDeleteProof(p)}
                        className="text-red-500 hover:text-red-700 px-2 py-1 rounded-lg text-[11px] font-bold disabled:opacity-50"
                      >
                        {deletingProofId === p.id ? "..." : "Xóa"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* PC TABLE */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                  <th className="py-2.5">Hoạt động / Sự kiện</th>
                  <th className="py-2.5">Hạng mục</th>
                  <th className="py-2.5">Điểm</th>
                  <th className="py-2.5">Trạng thái</th>
                  <th className="py-2.5 text-center">Minh chứng</th>
                  <th className="py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {proofs.map((p, idx) => (
                  <tr key={p.id || idx} className="hover:bg-slate-50">
                    <td className="py-3 font-semibold text-slate-800">{p.title}</td>
                    <td className="py-3 text-slate-600">{renderProofCriterion(p.source, p.category_code)}</td>
                    <td className="py-3 font-bold text-[#EE6425]">{isDrlFormAttachment(p) ? "—" : `+${p.points}`}</td>
                    <td className="py-3">
                      <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] whitespace-nowrap ${
                        p.status === "Đã duyệt" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
                      }`}>
                        {p.status || "Đã ghi nhận"}
                      </span>
                    </td>
                    <td className="py-3 text-center">
                      <ProofLinks value={p.image} />
                    </td>
                    <td className="py-3 text-right">
                      {isSemesterOpen && (
                        <button
                          type="button"
                          disabled={deletingProofId === p.id}
                          onClick={() => handleDeleteProof(p)}
                          className="text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1 disabled:opacity-50"
                          title="Xóa minh chứng này"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          <span>{deletingProofId === p.id ? "..." : "Xóa"}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 py-4 sm:py-8 px-2.5 sm:px-6 lg:px-8 font-sans text-slate-800">
      <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6">

        {/* HEADER */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm border border-slate-200">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3 sm:gap-4">
            <div className="w-full md:w-auto flex items-center justify-between gap-2">
              <Link href="/" aria-label="Về trang chủ" className="inline-block shrink-0">
                <img
                  src={siteImages.logo}
                  alt="Logo Đoàn Khoa Kỹ thuật Cơ khí"
                  className="h-9 sm:h-12 w-auto max-w-[210px] sm:max-w-none object-contain object-left transition-transform hover:scale-[1.02]"
                />
              </Link>
              <Link
                href="/"
                className="md:hidden px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition whitespace-nowrap flex-shrink-0"
              >
                Về trang chủ
              </Link>
            </div>

            <div className="text-center md:text-left">
              <h1 className="text-base sm:text-xl md:text-2xl font-black text-[#004A52] tracking-tight uppercase">
                CỔNG ĐIỂM RÈN LUYỆN
              </h1>
            </div>

            <Link
              href="/"
              className="hidden md:inline-block px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition whitespace-nowrap"
            >
              Về trang chủ
            </Link>
          </div>
        </div>

        {/* HỌC KỲ */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 shadow-sm border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="text-xs font-bold text-slate-700 whitespace-nowrap">Đang xem học kỳ:</span>
            <select
              value={selectedSemester}
              disabled={loading || uploadingFile || submittingProof || submittingForm || uploadingItemId !== null || deletingProofId !== null}
              onChange={(e) => setSelectedSemester(e.target.value)}
              className="w-full sm:w-auto min-w-0 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-[#004A52] outline-none bg-slate-50"
            >
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} {s.is_active && Date.now() < semesterCloseTime(s) ? "" : "(Đã đóng)"}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-shrink-0">
            {isSemesterOpen ? (
              <span className="px-3 py-1.5 rounded-xl bg-green-50 border border-green-200 text-green-700 text-[11px] sm:text-xs font-bold flex items-center justify-center sm:justify-start gap-1.5">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse flex-shrink-0"></span>
                <span>Cổng đang mở nộp minh chứng & đánh giá</span>
              </span>
            ) : (
              <span className="px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] sm:text-xs font-bold flex items-center justify-center sm:justify-start gap-1.5">
                {closedPortalMessage}
              </span>
            )}
          </div>
        </div>

        {/* THÔNG TIN */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
          <div className="md:col-span-2 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200 space-y-2.5">
            <div className="flex justify-between items-center gap-2 border-b border-slate-100 pb-2">
              <span className="text-xs text-slate-500 font-medium flex-shrink-0">Họ và tên:</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 text-right">{currentUser.fullName}</span>
            </div>
            <div className="flex justify-between items-center gap-2 border-b border-slate-100 pb-2">
              <span className="text-xs text-slate-500 font-medium flex-shrink-0">Mã số sinh viên:</span>
              <span className="text-xs sm:text-sm font-bold text-[#EE6425] font-mono text-right">{currentUser.mssv}</span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-xs text-slate-500 font-medium flex-shrink-0">Lớp sinh hoạt:</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 text-right">{currentUser.studentClass}</span>
            </div>
          </div>

          <div className="bg-[#004A52] text-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm flex flex-col justify-center items-center text-center">
            <span className="text-xs font-semibold text-teal-100 uppercase tracking-wider">
              Điểm ĐRL chính thức
            </span>
            <span className="text-3xl sm:text-4xl font-black my-1 text-white">
              {finalScore !== null ? finalScore : "--"}
            </span>
            <div className="mt-1.5 flex flex-col items-center gap-1">
              <span className="text-[10px] text-teal-200">Trạng thái ĐRL:</span>
              <DRLStatusBadge status={drlDisplayStatus} size="sm" />
            </div>
          </div>
        </div>

        {/* TABS */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-1.5 sm:p-2 shadow-sm border border-slate-200">
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center text-[11px] sm:text-xs font-bold">
            <button
              onClick={() => setActiveTab("proof")}
              className={`py-2.5 px-1.5 sm:py-3 sm:px-2 rounded-xl sm:rounded-2xl transition flex items-center justify-center leading-tight cursor-pointer ${
                activeTab === "proof" ? "bg-[#EE6425] text-white shadow" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              1. Minh chứng
            </button>
            <button
              onClick={() => setActiveTab("form")}
              className={`py-2.5 px-1.5 sm:py-3 sm:px-2 rounded-xl sm:rounded-2xl transition flex items-center justify-center leading-tight cursor-pointer ${
                activeTab === "form" ? "bg-[#EE6425] text-white shadow" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              2. Nộp Phiếu ĐRL
            </button>
            <button
              onClick={() => setActiveTab("result")}
              className={`py-2.5 px-1.5 sm:py-3 sm:px-2 rounded-xl sm:rounded-2xl transition flex items-center justify-center leading-tight cursor-pointer ${
                activeTab === "result" ? "bg-[#EE6425] text-white shadow" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              3. Kết quả ĐRL
            </button>
          </div>
        </div>

        {isSemesterOpen && activeTab !== "result" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-xs font-black uppercase text-[#004A52]">Nơi lưu trữ minh chứng</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">Nơi lưu được Admin Tối Cao thiết lập cho toàn hệ thống.</p>
              </div>
              <span className="inline-flex rounded-xl border border-[#007A87] bg-teal-50 px-4 py-2.5 text-xs font-black text-[#00636d]">
                Media Drive
              </span>
            </div>
          </div>
        )}

        {/* TAB 1 */}
        {activeTab === "proof" && (
          <div className="space-y-4 sm:space-y-6">
            {isSemesterOpen && (
              <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200">
                <h2 className="text-sm font-black text-[#004A52] uppercase mb-3 sm:mb-4">
                  Nộp minh chứng hoạt động ngoài khoa
                </h2>
                <form onSubmit={handleUploadProofTab1} className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tên hoạt động / Sự kiện *</label>
                    <input
                      type="text"
                      required
                      value={proofTitle}
                      onChange={(e) => setProofTitle(e.target.value)}
                      placeholder="VD: Hiến máu tình nguyện..."
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:border-[#EE6425]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Thuộc hạng mục tiêu chí *</label>
                    <select
                      value={proofCriterionId}
                      onChange={(e) => {
                        const selected = proofCriteriaById.get(e.target.value);
                        if (!selected) return;
                        setProofCriterionId(selected.id);
                        setProofPoints(selected.fixedScore === undefined ? selected.suggestedPoints : 0);
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:border-[#EE6425] bg-white text-slate-700"
                    >
                      {PROOF_CATEGORY_SECTIONS.map((section) => (
                        <optgroup key={section.id} label={section.label}>
                          {section.items.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[11px] leading-5 text-amber-900">
                      <div className="font-black uppercase tracking-wide text-[#EE6425]">Hướng dẫn chấm điểm</div>
                      <p className="mt-0.5">{selectedProofCriterion.fixedScore === undefined
                        ? selectedProofCriterion.subtext
                        : `Tiêu chí này cố định ${selectedProofCriterion.fixedScore} điểm. Tệp tải lên dùng để đính kèm minh chứng.`}</p>
                    </div>
                  </div>

                  {selectedProofCriterion.fixedScore === undefined && (
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Điểm cộng đề xuất</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={proofPoints}
                        onChange={(e) => setProofPoints(Number(e.target.value))}
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 font-bold text-[#EE6425] outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Link hình ảnh hoặc Tải file *</label>
                    <div className="flex items-center gap-2">
                      {uploadedProofCount > 0 ? (
                        <div className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 max-sm:py-1.5">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] text-white">✓</span>
                          <span className="min-w-0 [overflow-wrap:anywhere] sm:truncate">Đã tải {uploadedProofCount} tệp minh chứng</span>
                        </div>
                      ) : (
                        <input
                          type="text"
                          required
                          value={proofUrl}
                          onChange={(e) => setProofUrl(e.target.value)}
                          placeholder="Dán link minh chứng hoặc tải tệp..."
                          className="min-w-0 flex-1 h-9 border border-slate-300 rounded-xl px-3 text-xs outline-none focus:border-[#EE6425]"
                        />
                      )}
                      <label className="cursor-pointer h-9 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold px-3 rounded-xl flex items-center justify-center transition flex-shrink-0 text-xs">
                        <span>{uploadingFile ? "Đang tải..." : "Tải tệp"}</span>
                        <input type="file" multiple disabled={uploadingFile || submittingProof} accept="image/*,.pdf" onChange={handleFileUploadTab1} className="hidden" />
                      </label>
                    </div>
                    <ProofLinks value={proofUrl} onRemove={handleRemovePendingProof} />
                  </div>

                  <div className="md:col-span-2 pt-1">
                    <button
                      type="submit"
                      disabled={loading || submittingProof || uploadingFile || uploadingItemId !== null}
                      className="w-full bg-[#EE6425] hover:bg-[#d85216] text-white font-bold py-3 rounded-xl transition shadow"
                    >
                      {submittingProof ? "Đang gửi..." : "Tải lên & Gửi minh chứng"}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {renderStudentProofsSection(`Danh sách minh chứng (${proofs.length})`)}
          </div>
        )}

        {/* TAB 2: PHIẾU ĐRL (CHO PHÉP NHẬP TRỰC TIẾP SỐ ĐIỂM) */}
        {activeTab === "form" && (
          <div className="space-y-4 sm:space-y-6">
          <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-sm border border-slate-200 space-y-3 sm:space-y-4">
            <div className="border-b border-slate-100 pb-2.5 sm:pb-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-black text-[#004A52] uppercase">
                  PHIẾU ĐÁNH GIÁ ĐIỂM RÈN LUYỆN
                </h2>
                {canEditForm && (
                  <>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Nhập trực tiếp số điểm cho từng mục và đính kèm minh chứng nếu có.
                    </p>
                  </>
                )}
              </div>
              <div className="flex-shrink-0">
                <DRLStatusBadge status={drlDisplayStatus} size="sm" />
              </div>
            </div>

            {(canEditForm || draftSync.journal?.latest || draftSync.state.pending || draftSync.state.error) ? (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <p role="status">
                  {draftSync.state.localError ? "Trình duyệt không lưu được bản sao ngoại tuyến. Hãy giữ trang này mở." :
                    draftSync.state.pending ? `${draftSync.state.pending} thay đổi đang chờ đồng bộ.` :
                      draftSync.journal?.latest ? `Đã đồng bộ lần ${draftSync.journal.latest.version}.` : "Điểm được lưu tự động khi bạn nhập."}
                </p>
                {draftSync.state.error && <p className="text-amber-800">{draftSync.state.error}</p>}
                {draftSync.state.sessionRequired && (
                  <Link href={`/dang-nhap?redirect=${encodeURIComponent(`/tra-cuu?tab=form&semester=${encodeURIComponent(selectedSemester)}`)}`}
                    className="inline-flex rounded-lg border border-teal-200 bg-white px-3 py-2 font-bold text-[#004A52]">
                    Đăng nhập lại và mở phiếu
                  </Link>
                )}
                {draftSync.state.conflict && (
                  <div className="space-y-1 text-amber-900">
                    <p>Phiếu đã được nộp trên thiết bị khác. Các thay đổi chưa gửi vẫn còn trên thiết bị này.</p>
                    {isSemesterOpen && <button type="button" className="font-bold underline" onClick={() => {
                      if (confirm("Áp dụng các thay đổi chưa gửi vào bản nháp mới?")) {
                        setEditingSubmittedForm(true);
                        draftSync.replaceBase();
                        void refreshSubmission(currentUser.mssv, selectedSemester);
                      }
                    }}>Áp dụng vào bản nháp mới</button>}
                  </div>
                )}
              </div>
            ) : null}

            {submittedForm && isSemesterOpen && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold">
                  {editingSubmittedForm
                    ? `Bạn đang chỉnh sửa. Phiếu đã nộp có ${submittedForm.total} điểm tự chấm.${branchScore !== null || finalScore !== null || selectedPortal?.branchLocked ? " Khi nộp lại, phiếu sẽ được gửi lại cho Chi đoàn chấm." : ""}`
                    : "Bạn đang xem phiếu đã nộp."}
                </span>
                <button
                  type="button"
                  disabled={loading || submittingProof || submittingForm || uploadingItemId !== null}
                  onClick={() => setEditingSubmittedForm(!editingSubmittedForm)}
                  className="rounded-lg bg-white px-3 py-2 font-bold text-[#004A52] shadow-sm hover:bg-slate-100 disabled:opacity-50"
                >
                  {editingSubmittedForm ? "Xem phiếu đã nộp" : draftSavedAt ? "Tiếp tục chỉnh sửa" : "Chỉnh sửa phiếu"}
                </button>
              </div>
            )}

            {finalScore !== null && (
              <div className="p-2.5 sm:p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <svg className="w-4 h-4 flex-shrink-0 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>BTV Đoàn khoa đã công bố <strong>{finalScore} điểm</strong>{submitted ? " cho phiếu này." : " cho học kỳ này."}</span>
              </div>
            )}

            <div className="space-y-3 sm:space-y-4">
              {DRL_SECTIONS.map((section) => {
                const sectionScore = getDrlSectionScore(section, itemScores);
                return (
                  <div key={section.id} className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                    <div className="bg-slate-100 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-black text-[#004A52] sm:flex-nowrap">
                      <span className="leading-snug">{section.title}</span>
                      <span className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 text-[#EE6425] whitespace-nowrap flex-shrink-0 text-[11px]">
                        {hasFormScores ? `${sectionScore} / ${section.maxPoints} đ` : "—"}
                      </span>
                    </div>

                    {/* MOBILE: GỌN GÀNG, KHÔNG KHOẢNG TRỐNG THỪA */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {section.items.map((item) => {
                        return (
                          <div key={item.id} id={`drl-mobile-${item.id}`} tabIndex={-1} className="p-2.5 space-y-1.5 text-xs focus:bg-teal-50">
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="min-w-0 flex-1">
                                <span className="font-bold block text-slate-800 leading-snug">{criterionCode(item.id)} · {item.title.replace(/^\d+\.\s*/, "")}</span>
                                <span className="block text-[11px] text-slate-500 mt-0.5 leading-snug">{item.fixedScore === undefined ? item.subtext : isSemesterOpen ? "Điểm cố định" : ""}</span>
                              </div>
                              <div className="flex flex-col items-end flex-shrink-0">
                                <span className="text-[10px] text-slate-600">Điểm tiêu chí</span>
                                {renderCriterionScore(item)}
                              </div>
                            </div>

                            {(canEditForm || itemProofs[item.id] || savedProofLinks[item.id] || (proofsByCriterion[item.id]?.some((proof) => !isDrlFormAttachment(proof)) ?? false)) && (
                              <div className="space-y-1">
                                {canEditForm && (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={itemProofs[item.id] || ""}
                                      disabled={submittingForm}
                                      onChange={(e) => {
                                        markDraftDirty();
                                        setItemProofs((prev) => ({ ...prev, [item.id]: e.target.value }));
                                      }}
                                      placeholder="Link minh chứng..."
                                      className="flex-1 min-w-0 h-8 max-sm:min-h-8! border border-slate-200 rounded-lg px-2.5 text-[11px] outline-none focus:border-[#EE6425] bg-slate-50/70"
                                    />
                                    <label className="cursor-pointer h-8 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 px-2.5 rounded-lg flex items-center justify-center text-[11px] font-bold transition flex-shrink-0 whitespace-nowrap">
                                      <span>{uploadingItemId === item.id ? "..." : "Tải tệp"}</span>
                                      <input
                                        type="file"
                                        multiple
                                        accept="image/*,.pdf"
                                        disabled={loading || submittingForm || submittingProof || uploadingItemId !== null}
                                        onChange={(e) => handleFileUploadItem(item.id, item.title, e)}
                                        className="hidden"
                                      />
                                    </label>
                                  </div>
                                )}
                                {renderCriterionProofSummary(item.id)}
                                <ProofLinks value={combineProofs(itemProofs[item.id], savedProofLinks[item.id])} onRemove={canEditForm && !submittingForm ? (url) => handleRemoveItemProof(item.id, url) : undefined} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* PC TABLE */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-[11px]">
                            <th className="py-2 px-3 w-6/12">Nội dung đánh giá</th>
                            <th className="py-2 px-2 text-center w-28">Điểm tiêu chí</th>
                            <th className="py-2 px-3 text-center w-6/12">Minh chứng đính kèm</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {section.items.map((item) => {
                            return (
                              <tr key={item.id} id={`drl-desktop-${item.id}`} tabIndex={-1} className="hover:bg-slate-50/80 focus:bg-teal-50">
                                <td className="py-2.5 px-3 text-slate-700">
                                  <span className="font-bold block text-slate-800 leading-snug">{criterionCode(item.id)} · {item.title.replace(/^\d+\.\s*/, "")}</span>
                                  <span className="block text-[11px] italic text-slate-500 mt-0.5 leading-snug">{item.fixedScore === undefined ? item.subtext : isSemesterOpen ? "Điểm cố định" : ""}</span>
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  {renderCriterionScore(item)}
                                </td>
                                <td className="py-2.5 px-3">
                                  {canEditForm ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        value={itemProofs[item.id] || ""}
                                        disabled={submittingForm}
                                        onChange={(e) => {
                                          markDraftDirty();
                                          setItemProofs((prev) => ({ ...prev, [item.id]: e.target.value }));
                                        }}
                                        placeholder="Link minh chứng..."
                                        className="flex-1 min-w-0 h-8 border border-slate-300 rounded-lg px-2 text-[11px] outline-none focus:border-[#EE6425]"
                                      />
                                      <label className="cursor-pointer h-8 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 rounded-lg flex items-center justify-center text-[11px] font-bold transition flex-shrink-0 whitespace-nowrap">
                                        <span>{uploadingItemId === item.id ? "..." : "Tải tệp"}</span>
                                        <input
                                          type="file"
                                          multiple
                                          accept="image/*,.pdf"
                                          disabled={loading || submittingForm || submittingProof || uploadingItemId !== null}
                                          onChange={(e) => handleFileUploadItem(item.id, item.title, e)}
                                          className="hidden"
                                        />
                                      </label>
                                    </div>
                                  ) : null}
                                  {renderCriterionProofSummary(item.id)}
                                  <ProofLinks value={combineProofs(itemProofs[item.id], savedProofLinks[item.id])} onRemove={canEditForm && !submittingForm ? (url) => handleRemoveItemProof(item.id, url) : undefined} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 bg-orange-50/50 p-3.5 rounded-2xl text-center sm:text-left">
              <div>
                <span className="text-xs text-slate-500 block">
                  {readOnlySubmission ? "TỔNG ĐIỂM TỰ CHẤM ĐÃ NỘP" : submittedForm ? "TỔNG ĐIỂM BẢN ĐANG CHỈNH SỬA" : "TỔNG ĐIỂM TỰ CHẤM"}
                </span>
                <span className="text-2xl font-black text-[#EE6425]">{hasFormScores ? `${grandTotalScore} / 100 điểm` : "—"}</span>
              </div>

              {canEditForm ? (
                <button
                  disabled={loading || submittingProof || submittingForm || uploadingFile || uploadingItemId !== null || deletingProofId !== null}
                  onClick={handleSubmitDRLForm}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#004A52] hover:bg-[#00343a] text-white font-bold text-xs shadow-md transition uppercase tracking-wider"
                >
                  {submittingForm ? "Đang đồng bộ và nộp phiếu..." : "NỘP PHIẾU ĐIỂM RÈN LUYỆN VỀ BCH CHI ĐOÀN"}
                </button>
              ) : !isSemesterOpen && (
                <span className="text-xs font-bold text-slate-500">{closedPortalMessage}</span>
              )}
            </div>
          </div>
          </div>
        )}

        {/* TAB 3 */}
        {activeTab === "result" && (
          <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 shadow-sm border border-slate-200 text-center space-y-4">
            <h2 className="text-base font-black text-[#004A52] uppercase">
              KẾT QUẢ ĐIỂM RÈN LUYỆN ({semesters.find((row) => row.id === selectedSemester)?.title || selectedSemester})
            </h2>

            <dl className="grid gap-2 py-3 sm:grid-cols-3">
              {[
                { label: "Điểm tự chấm đã nộp", value: submittedForm?.total ?? null },
                { label: "Điểm chi đoàn chấm", value: branchScore },
                { label: "Điểm BTV duyệt chính thức", value: finalScore },
              ].map(({ label, value }) => (
                <div key={label} className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-xs font-bold text-slate-600">{label}</dt>
                  <dd className="text-3xl font-black text-[#004A52]">{loading ? "—" : value ?? "—"}</dd>
                </div>
              ))}
            </dl>
            {!loading && finalScore !== null && (
              <p className="text-xs font-bold text-slate-600">
                Xếp loại chính thức: {finalScore >= 90 ? "Xuất sắc" : finalScore >= 80 ? "Tốt" : finalScore >= 65 ? "Khá" : finalScore >= 50 ? "Trung bình" : "Yếu"}
              </p>
            )}

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 max-w-md mx-auto text-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-slate-600 font-bold">Trạng thái hồ sơ:</span>
                <DRLStatusBadge status={drlDisplayStatus} size="sm" />
              </div>
              <div className="text-[11px] text-slate-600 leading-relaxed text-left">
                {drlDisplayStatus === "Chưa nộp" && "Bạn chưa gửi phiếu tự chấm điểm rèn luyện cho học kỳ này."}
                {drlDisplayStatus === "Đã nộp" && "Phiếu đã được nộp và đang chờ chi đoàn chấm."}
                {drlDisplayStatus === "Chi đoàn đã chấm" && "Chi đoàn đã lưu điểm chấm. Phiếu đang chờ Bí thư gửi lên BTV Đoàn khoa."}
                {drlDisplayStatus === "BCH Chi đoàn đã duyệt" && "Bí thư đã gửi bảng điểm. Phiếu đang chờ BTV Đoàn khoa duyệt."}
                {drlDisplayStatus === "BTV Đoàn khoa đã duyệt" && (!submitted
                  ? `Bạn chưa nộp phiếu. BTV Đoàn khoa đã công bố ${finalScore} điểm cho học kỳ này.`
                  : `BTV Đoàn khoa đã công bố ${finalScore} điểm chính thức.`)}
              </div>
            </div>
            {resultError && <p role="alert" className="text-xs text-red-700">{resultError}</p>}
            {!loading && <ResultDetails submission={submission} />}
          </div>
        )}

      </div>

      {notice && (
        <SiteNotice notice={notice} onClose={() => setNotice(null)}>
          {notice.criterionId && (
            <button type="button" onClick={() => notice.criterionId && openFormCriterion(notice.criterionId)} className="mt-2 text-xs font-bold text-[#007A87] hover:underline">
              Xem mục {criterionCode(notice.criterionId)} trong phiếu ĐRL
            </button>
          )}
        </SiteNotice>
      )}

      {(pendingProofToDelete || pendingSavedProof) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-proof-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingPendingProof && !deletingProofId) {
              setPendingProofToDelete(null);
              setPendingSavedProof(null);
            }
          }}
        >
          <div className="w-full max-w-[40rem] overflow-hidden rounded-2xl border-2 border-[#007A87]/20 bg-white shadow-2xl">
            <div className="grid sm:min-h-[20rem] sm:grid-cols-[12rem_1fr]">
              <div className="flex flex-col items-center justify-center bg-[#007A87] px-6 py-7 text-center text-white">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F9C846] text-[#004A52] shadow-lg shadow-[#004A52]/20">
                  <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16m-10 4v6m4-6v6m1-10V4H9v3m-2 0 1 14h8l1-14" />
                  </svg>
                </div>
                <span className="mt-4 text-xs font-black uppercase tracking-[0.18em] text-[#F9C846]">Xác nhận thao tác</span>
              </div>

              <div className="flex flex-col justify-center p-6 sm:p-8">
                <h2 id="delete-proof-title" className="text-xl font-black text-[#004A52]">Xóa tệp minh chứng?</h2>
                <p className="mt-3 text-sm leading-6 text-slate-600">{pendingSavedProof ? `Minh chứng “${pendingSavedProof.title}” và tệp lưu trữ sẽ bị xóa.` : "Tệp sẽ bị xóa khỏi kho lưu trữ. Sau đó bạn có thể tải lên một tệp khác."}</p>

                <div className="mt-7 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={deletingPendingProof || Boolean(deletingProofId)}
                  onClick={() => { setPendingProofToDelete(null); setPendingSavedProof(null); }}
                  className="rounded-xl border border-[#007A87]/25 bg-white px-4 py-2.5 text-sm font-bold text-[#00636D] transition hover:bg-teal-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={deletingPendingProof || Boolean(deletingProofId)}
                  onClick={pendingSavedProof ? confirmDeleteSavedProof : confirmRemovePendingProof}
                  className="rounded-xl bg-[#F9C846] px-4 py-2.5 text-sm font-black text-[#004A52] shadow-sm transition hover:bg-[#EAB52D] disabled:cursor-wait disabled:opacity-60"
                >
                  {(deletingPendingProof || deletingProofId) ? "Đang xóa..." : "Xóa tệp"}
                </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
