import "server-only";
import { staffDatabase } from "./staff-session";
import type { Feedback } from "./drl-feedback";

export async function loadFeedback(semester: string, members: string[], stage?: "branch" | "faculty") {
  const query = staffDatabase().from("drl_review_feedback")
    .select("mssv,stage,submitted_at,notes,version,overrides,rejected,faculty_total")
    .eq("semester_id", semester).in("mssv", members);
  const { data, error } = await (stage ? query.eq("stage", stage) : query);
  if (error) {
    throw new Error(["PGRST205", "42P01"].includes(error.code)
      ? "Chưa có bảng public.drl_review_feedback. Hãy chạy supabase/drl_workflow.sql."
      : `Không đọc được ghi chú: ${error.message}`);
  }
  return (mssv: string, submittedAt: string | null, level: "branch" | "faculty"): Feedback => {
    const exact = data?.find((r) => r.mssv === mssv && r.stage === level &&
      (r.submitted_at === submittedAt || (r.submitted_at && submittedAt && Date.parse(r.submitted_at) === Date.parse(submittedAt))));
    // BTV approval replaces the submission timestamp with the review timestamp.
    // Keep the saved notes visible after that workflow transition; the table has
    // one row per semester/student/stage, so this fallback cannot mix students.
    const row = exact ?? data?.find((r) => r.mssv === mssv && r.stage === level);
    // Approval can replace submitted_at while retaining the same note. The
    // SQL writer treats that as a new feedback revision, so restart the
    // optimistic-lock version when we used the timestamp-independent fallback.
    return row ? { version: exact ? row.version : 0, notes: row.notes, overrides: row.overrides, rejected: row.rejected, faculty_total: row.faculty_total }
      : { version: 0, notes: {}, overrides: {}, rejected: [], faculty_total: null };
  };
}
