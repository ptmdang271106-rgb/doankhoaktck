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
