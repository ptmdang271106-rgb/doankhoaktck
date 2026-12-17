"use server";

import { currentStudentMssv } from "@/lib/student-session";
import { staffDatabase } from "@/lib/staff-session";
import { loadFeedback } from "@/lib/drl-feedback-server";
import { getDRLScoreSummary } from "@/lib/drl-status";

export async function studentResult(mssv: string, semester: string) {
  if (!mssv || await currentStudentMssv() !== mssv) return { error: "Hãy đăng nhập lại để xem ghi chú." };
  const { data, error } = await staffDatabase().from("drl_submissions")
    .select("status,self_score,branch_score,final_score,submitted_at,scores_detail,branch_scores_detail,proofs_detail")
    .eq("mssv", mssv).eq("semester_id", semester).maybeSingle();
  if (error) return { error: "Không tải được kết quả. Vui lòng thử lại." };
  if (!data) return { data: null };
  const summary = getDRLScoreSummary(data);
  let feedback: Awaited<ReturnType<typeof loadFeedback>>;
  try {
    feedback = await loadFeedback(semester, [mssv]);
  } catch (feedbackError) {
    return { error: feedbackError instanceof Error ? feedbackError.message : "Không đọc được ghi chú lớp chấm." };
  }
  const faculty = summary.finalScore === null ? null : feedback(mssv, data.submitted_at, "faculty");
  const branchFeedback = feedback(mssv, data.submitted_at, "branch");
  return { data: {
    ...data,
    // Keep branch notes visible as soon as they are saved, even when the
    // branch total is temporarily zero or the submission status is transitioning.
    branchNotes: branchFeedback.notes,
    facultyNotes: faculty?.notes, overrides: faculty?.overrides, facultyRejected: faculty?.rejected,
  } };
}
