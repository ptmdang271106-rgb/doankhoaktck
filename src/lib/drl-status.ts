export type DRLStatusType = "Chưa nộp" | "Đã nộp" | "Đã duyệt";
export type DRLWorkflowStatus = Exclude<DRLStatusType, "Đã duyệt"> |
  "Chi đoàn đã chấm" | "BCH Chi đoàn đã duyệt" | "BTV Đoàn khoa đã duyệt";

type ScoreRecord = {
  status?: unknown;
  submitted_at?: unknown;
  self_score?: unknown;
  branch_score?: unknown;
  final_score?: unknown;
};

export function readDrlScore(value: unknown, allowNegative = false): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const score = Number(value);
  return Number.isFinite(score) && (allowNegative || score >= 0) ? score : null;
}

function normalizeDrlStatus(value: unknown) {
  return String(value ?? "").toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
}

export function getDRLScoreSummary(submission?: ScoreRecord | null, branchSent = false): {
  status: DRLStatusType;
  workflowStatus: DRLWorkflowStatus;
  submitted: boolean;
  selfScore: number | null;
  branchScore: number | null;
  finalScore: number | null;
} {
  const rawStatus = normalizeDrlStatus(submission?.status);
  const rawFinal = readDrlScore(submission?.final_score);
  const rawBranch = readDrlScore(submission?.branch_score);
  const rawSelf = readDrlScore(submission?.self_score);
  const branchApproved = rawStatus.includes("cho duyet") ||
    (rawStatus.includes("chi doan") && rawStatus.includes("da duyet"));
  const draft = rawStatus.includes("chua nop") || rawStatus.includes("ban nhap");
  const pending = branchApproved || rawStatus.includes("da nop") ||
    rawStatus.includes("chua duyet") || rawStatus.includes("da cham") || rawStatus.includes("chua cham");
  const approved = rawStatus.includes("da duyet") || rawStatus.includes("cong bo");
  let status: DRLStatusType;
  if (draft) status = "Chưa nộp";
  else if (pending) status = "Đã nộp";
  else if (approved) status = rawFinal === null ? "Đã nộp" : "Đã duyệt";
  else if (rawFinal !== null && (rawFinal > 0 || Boolean(submission?.submitted_at))) status = "Đã duyệt";
  else status = rawStatus || submission?.submitted_at ? "Đã nộp" : "Chưa nộp";

  // BTV also publishes a zero for roster entries that never submitted a form.
  const publishedWithoutForm = status === "Đã duyệt" && submission?.submitted_at === null &&
    rawFinal === 0 && (rawSelf ?? 0) === 0 && (rawBranch ?? 0) === 0;
  const submitted = status !== "Chưa nộp" && !publishedWithoutForm;
  const workflowStatus = status === "Đã duyệt" ? "BTV Đoàn khoa đã duyệt"
    : status === "Chưa nộp" ? "Chưa nộp"
    : branchSent || branchApproved ? "BCH Chi đoàn đã duyệt"
    : rawBranch !== null ? "Chi đoàn đã chấm" : "Đã nộp";

  return {
    status, workflowStatus, submitted,
    selfScore: submitted ? rawSelf : null,
    branchScore: status !== "Chưa nộp" ? rawBranch : null,
    finalScore: status === "Đã duyệt" ? rawFinal : null,
  };
}

export function getDRLStatus(submission?: ScoreRecord | null): DRLStatusType {
  return getDRLScoreSummary(submission).status;
}

export function getDRLWorkflowStatus(submission?: ScoreRecord | null, branchSent = false): DRLWorkflowStatus {
  return getDRLScoreSummary(submission, branchSent).workflowStatus;
}

export function matchesDRLStatus(submission: ScoreRecord | null | undefined, expected: string) {
  const normalized = normalizeDrlStatus(expected);
  const { status, workflowStatus } = getDRLScoreSummary(submission);
  return normalized === "tat ca" || normalized === normalizeDrlStatus(status) ||
    normalized === normalizeDrlStatus(workflowStatus);
}
