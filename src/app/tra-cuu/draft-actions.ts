"use server";

import { staffDatabase } from "@/lib/staff-session";
import { currentStudentMssv, studentDraftTopic } from "@/lib/student-session";
import { DRL_SECTIONS_FULL } from "@/lib/drl-criteria";
import type { DrlDraftEdit, DrlDraftJournal } from "@/lib/drl-draft";

const editableItems = new Set(DRL_SECTIONS_FULL.flatMap((section) =>
  section.items.filter((item) => item.fixedScore === undefined).map((item) => item.id),
));

async function readJournal(mssv: string, semester: string): Promise<DrlDraftJournal> {
  const db = staffDatabase();
  const rows = db.from("drl_draft_versions").select("version,item_id,changed_at,submitted_at,is_final,snapshot")
    .eq("mssv", mssv).eq("semester_id", semester).order("version", { ascending: false });
  const { data, error } = await rows.limit(30);
  if (error) throw new Error("Chưa đọc được lịch sử bản nháp.");
  let submittedAt = data[0]?.submitted_at ?? null;
  if (!data.length) {
    const submission = await db.from("drl_submissions").select("submitted_at")
      .eq("mssv", mssv).eq("semester_id", semester).maybeSingle();
    if (submission.error) throw new Error("Chưa đọc được phiên bản phiếu đã nộp.");
    submittedAt = submission.data?.submitted_at ?? null;
  }
  return {
    topic: studentDraftTopic(mssv, semester),
    submittedAt,
    latest: data[0] ?? null,
    history: data.map(({ version, item_id, changed_at, submitted_at, is_final }) => ({
      version, item_id, changed_at, submitted_at, is_final,
    })),
  };
}

async function signalDraftChange(mssv: string, semester: string) {
  // The WebSocket only signals a refresh. Every snapshot is read using the student session.
  await staffDatabase().channel(studentDraftTopic(mssv, semester))
    .httpSend("changed", {}, { timeout: 2000 }).catch(() => undefined);
}

export async function syncDrlDraft(input: {
  mssv: string; semester: string; submittedAt?: string | null; edits?: DrlDraftEdit[];
}): Promise<{ data?: DrlDraftJournal; conflict?: boolean; error?: string }> {
  const student = await currentStudentMssv();
  if (!student || student !== input.mssv) return { error: "Đăng nhập lại để đồng bộ bản nháp giữa các thiết bị." };
  if (typeof input.semester !== "string" || !input.semester || input.semester.length > 128) {
    return { error: "Học kỳ chưa hợp lệ." };
  }
  try {
    const edits = input.edits;
    if (edits?.length) {
      if (!Array.isArray(edits) || edits.length > 30 || edits.some((edit) =>
        !editableItems.has(edit.itemId) || !Number.isFinite(edit.score) || edit.score < 0 ||
        !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(edit.id) ||
        !Number.isFinite(Date.parse(edit.at)) || !edit.base?.extraPoints || !edit.base.itemProofs || !edit.base.evidence,
      )) return { error: "Thay đổi điểm không hợp lệ." };
      const { data, error } = await staffDatabase().rpc("save_drl_draft_versions", {
        p_mssv: student, p_semester: input.semester, p_submitted_at: input.submittedAt ?? null, p_edits: edits,
      });
      if (error) return { error: error.message };
      if (!data) return { conflict: true, data: await readJournal(student, input.semester) };
      await signalDraftChange(student, input.semester);
    }
    return { data: await readJournal(student, input.semester) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Chưa đồng bộ được bản nháp." };
  }
}

export async function notifyDrlSubmission(mssv: string, semester: string) {
  if (await currentStudentMssv() === mssv) await signalDraftChange(mssv, semester);
}
