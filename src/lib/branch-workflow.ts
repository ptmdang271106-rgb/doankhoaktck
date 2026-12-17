import { getOfficerAccountType, OFFICER_SENTINELS } from "./officer-roles";

export const branchRanks = {
  secretary: "Bí thư",
  deputy: "Phó Bí thư",
  member: "Ủy viên",
};

export type BranchRank = keyof typeof branchRanks;
export const manageableBranchRanks: Record<BranchRank, BranchRank[]> = {
  secretary: ["deputy", "member"],
  deputy: ["member"],
  member: [],
};

export type BranchSubmittedScore = {
  mssv: string;
  name: string;
  selfScore: number;
  score: number;
  submitted?: boolean;
  selfDetails?: Record<string, number>;
  facultyRevision?: number;
  details: Record<string, number>;
};

export const editorialBranch = OFFICER_SENTINELS.contentEditor;
export const facultyBranch = OFFICER_SENTINELS.facultyBtv;

export function isSpecialStaffGroup(value: string) {
  return getOfficerAccountType(value) !== "branch";
}
export const branchReviewDuration = 48 * 60 * 60 * 1000;

export function semesterBoundary(value: string, end = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return Date.parse(value);
  return Date.parse(value + "T00:00:00+07:00") + (end ? 24 * 60 * 60 * 1000 : 0);
}

export function semesterCloseTime(semester: { end_date: string; closed_at?: string | null }) {
  const deadline = semesterBoundary(semester.end_date, true);
  return semester.closed_at ? Math.min(deadline, Date.parse(semester.closed_at)) : deadline;
}

export function isSemesterInDateRange(
  semester: Pick<DrlSemester, "start_date" | "end_date">,
  now = Date.now(),
) {
  const start = semesterBoundary(semester.start_date);
  const end = semesterBoundary(semester.end_date, true);
  return Number.isFinite(start) && Number.isFinite(end) && now >= start && now < end;
}

export function pickCurrentSemester<T extends Pick<DrlSemester, "id" | "start_date" | "end_date" | "is_active" | "closed_at">>(
  semesters: readonly T[],
  now = Date.now(),
): T | undefined {
  return (
    semesters.find((semester) => semester.is_active && !semester.closed_at && isSemesterInDateRange(semester, now)) ??
    semesters.find((semester) => isSemesterInDateRange(semester, now)) ??
    semesters.find((semester) => semester.is_active && !semester.closed_at && now < semesterCloseTime(semester)) ??
    semesters.find((semester) => semester.is_active) ??
    semesters[0]
  );
}

export type DrlSemester = {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  closed_at: string | null;
};

export function semesterDateInput(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "";
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(time);
  return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)?.value).join("-");
}
