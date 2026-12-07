export const OFFICER_SENTINELS = {
  contentEditor: "__BAN_BIEN_TAP__",
  facultyBtv: "__BTV_DOAN_KHOA__",
  // Legacy value kept so existing Bí thư Đoàn khoa records continue to work.
  facultySecretary: "__DOAN_KHOA_BI_THU__",
  facultyBoard: "__DOAN_KHOA_BCH__",
} as const;

export type OfficerAccountType = "branch" | "faculty_secretary" | "faculty_board" | "editor";
export type OfficerRole = "branch_admin" | "faculty_secretary" | "faculty_board" | "content_editor";

export function getOfficerAccountType(branchClass?: string | null): OfficerAccountType {
  if (branchClass === OFFICER_SENTINELS.contentEditor) return "editor";
  if (branchClass === OFFICER_SENTINELS.facultyBtv || branchClass === OFFICER_SENTINELS.facultySecretary) return "faculty_secretary";
  if (branchClass === OFFICER_SENTINELS.facultyBoard) return "faculty_board";
  return "branch";
}

export function getOfficerRole(branchClass?: string | null): OfficerRole {
  const type = getOfficerAccountType(branchClass);
  if (type === "editor") return "content_editor";
  if (type === "faculty_secretary") return "faculty_secretary";
  if (type === "faculty_board") return "faculty_board";
  return "branch_admin";
}

export function getOfficerScopeLabel(branchClass?: string | null) {
  const type = getOfficerAccountType(branchClass);
  if (type === "editor") return "Ban biên tập";
  if (type === "faculty_secretary") return "BTV Đoàn khoa";
  // This sentinel is kept only so that an old account can be identified and
  // revoked by the BTV account. New BCH Đoàn khoa accounts must not be created.
  if (type === "faculty_board") return "BCH Đoàn khoa (đã hủy)";
  return branchClass || "Chi đoàn";
}

export function isFacultyOfficerRole(role?: string | null) {
  // The only faculty-level account that can access the final DRL workflow is BTV.
  return role === "faculty_secretary";
}

export function canApproveFacultyDrl(role?: string | null) {
  return role === "faculty_secretary" || role === "super_admin" || role === "admin";
}

/** Only BTV (or the system administrator) can revoke the legacy BCH Đoàn khoa account. */
export function canRevokeFacultyBoard(actorRole?: string | null, targetBranchClass?: string | null) {
  const targetType = getOfficerAccountType(targetBranchClass);
  return targetType === "faculty_board" && (actorRole === "faculty_secretary" || actorRole === "super_admin" || actorRole === "admin");
}
