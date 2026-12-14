"use server";

import { staffDatabase } from "@/lib/staff-session";
import { currentStudentMssv, studentDraftTopic } from "@/lib/student-session";
import { DRL_ITEMS_BY_ID } from "@/lib/drl-criteria";
import { readDrlScore } from "@/lib/drl-status";
import type { DrlDraftEdit, DrlDraftJournal } from "@/lib/drl-draft";

const missingJournalMessage = "Máy chủ chưa bật lịch sử bản nháp. Phiếu vẫn có thể nộp từ dữ liệu trên thiết bị này.";

function isMissingJournal(error: { code?: string }) {
  return error.code === "PGRST205" || error.code === "42P01";
}

class MissingJournal extends Error {}

async function readJournal(mssv: string, semester: string): Promise<DrlDraftJournal> {
  const db = staffDatabase();
  const rows = db.from("drl_draft_versions").select("version,item_id,changed_at,submitted_at,is_final,snapshot")
    .eq("mssv", mssv).eq("semester_id", semester).order("version", { ascending: false });
  const { data, error } = await rows.limit(30);
  if (error && isMissingJournal(error)) throw new MissingJournal(missingJournalMessage);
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
}): Promise<{ data?: DrlDraftJournal; conflict?: boolean; error?: string; reason?: "unavailable" | "session" | "write_unavailable" }> {
  if (typeof input.semester !== "string" || !input.semester || input.semester.length > 128) {
    return { error: "Học kỳ chưa hợp lệ." };
  }
  try {
    const student = await currentStudentMssv();
    if (!student || student !== input.mssv) {
      // Check availability without reading any student's draft on an expired session.
      if (!student && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
        const { error } = await staffDatabase().from("drl_draft_versions").select("version", { head: true }).limit(1);
        if (error && isMissingJournal(error)) return { reason: "unavailable", error: missingJournalMessage };
      }
      return { reason: "session", error: "Phiên đồng bộ đã hết hạn. Hãy đăng nhập lại trên thiết bị này để tiếp tục nộp phiếu." };
    }
    const edits = input.edits;
    if (edits?.length) {
      if (!Array.isArray(edits) || edits.length > 30 || edits.some((edit) => {
        const item = DRL_ITEMS_BY_ID.get(edit.itemId);
        return !item || item.fixedScore !== undefined || typeof edit.score !== "number" || readDrlScore(edit.score, item.allowDeduction) === null ||
          !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(edit.id) ||
          !Number.isFinite(Date.parse(edit.at)) || !edit.base?.extraPoints || !edit.base.itemProofs || !edit.base.evidence;
      })) return { error: "Thay đổi điểm không hợp lệ." };
      const { data, error } = await staffDatabase().rpc("save_drl_draft_versions", {
        p_mssv: student, p_semester: input.semester, p_submitted_at: input.submittedAt ?? null, p_edits: edits,
      });
      if (error) {
        if (error.code === "PGRST202" || error.code === "42883" || isMissingJournal(error)) {
          const journal = await readJournal(student, input.semester);
          return {
            reason: "write_unavailable", data: journal,
            error: "Máy chủ chưa lưu được từng lần thay đổi. Phiếu vẫn có thể nộp với các điểm đang nhập.",
          };
        }
        return { error: error.message };
      }
      if (!data) return { conflict: true, data: await readJournal(student, input.semester) };
      await signalDraftChange(student, input.semester).catch(() => undefined);
    }
    return { data: await readJournal(student, input.semester) };
  } catch (error) {
    if (error instanceof MissingJournal) return { reason: "unavailable", error: error.message };
    return { error: error instanceof Error ? error.message : "Chưa đồng bộ được bản nháp." };
  }
}

export async function notifyDrlSubmission(mssv: string, semester: string) {
  if (await currentStudentMssv() === mssv) await signalDraftChange(mssv, semester);
}
