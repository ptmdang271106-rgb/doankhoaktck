type GradeVersion = {
  submission_revision: number;
  branch_score: number | null;
  branch_scores_detail: unknown;
  final_score: number | null;
};

export function gradeVersion(row: GradeVersion) {
  return {
    submission_revision: row.submission_revision,
    branch_score: row.branch_score,
    branch_scores_detail: row.branch_scores_detail,
    final_score: row.final_score,
  };
}

export function confirmLatestGrade(name: string, previous: number | null, next: number) {
  if (previous == null) return true;
  return window.confirm(
    `${name}\nPhiếu đã nộp còn điểm chính thức cũ: ${previous} đ.\nĐiểm chi đoàn sắp lưu: ${next} đ.\n\nDùng bản mới nhất, bỏ điểm chính thức cũ và chờ BTV duyệt lại? Hủy để giữ nguyên phiếu.`,
  );
}
