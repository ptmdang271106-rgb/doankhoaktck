"use server";

import { loadFeedback } from "@/lib/drl-feedback-server";
import { cleanNotes, facultyTotal, type Notes } from "@/lib/drl-feedback";
import { isDeepStrictEqual } from "node:util";
import { gradeVersion } from "./chi-doan/grade-sync";

import { currentStaff, staffDatabase } from "@/lib/staff-session";
import { branchRanks, isSpecialStaffGroup, manageableBranchRanks, semesterBoundary, type BranchRank, type BranchSubmittedScore, type DrlSemester } from "@/lib/branch-workflow";
import { DRL_ITEMS_BY_ID, DRL_SECTIONS_FULL, getDrlBranchScores, getDrlTotalScore } from "@/lib/drl-criteria";
import { getDRLScoreSummary, readDrlScore } from "@/lib/drl-status";
import { generateCtuetEmail } from "@/lib/student-email";
import { canApproveFacultyDrl, canRevokeFacultyBoard, isFacultyOfficerRole, OFFICER_SENTINELS } from "@/lib/officer-roles";

const missingDatabase = {
  data: undefined,
  user: undefined,
  error: "Cần cấu hình SUPABASE_SERVICE_ROLE_KEY phía máy chủ để sử dụng chức năng quản lý chi đoàn.",
};

export async function getStaffIdentity() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  return { user: await currentStaff(), error: undefined };
}

export async function listBranchOfficers() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin" && user?.role !== "branch_admin") {
    return { error: "Bạn không có quyền xem danh sách tài khoản cán bộ." };
  }
  let query = staffDatabase().from("branch_officers")
    .select("id,username,full_name,branch_class,branch_rank").order("id");
  if (user.role === "branch_admin") query = query.eq("branch_class", user.studentClass);
  const { data, error } = await query;
  return error ? { error: error.message } : { data };
}

export async function saveBranchOfficer(input: {
  id?: number; username: string; fullName: string; branch: string; rank: BranchRank; password: string;
}) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (!input.id && user?.role !== "super_admin") {
    return { error: "Chỉ quản trị viên cao nhất được tạo tài khoản cán bộ." };
  }
  const branch = input.branch.trim();
  if (!user || (user.role !== "super_admin" &&
    (user.role !== "branch_admin" || user.studentClass !== branch || !manageableBranchRanks[user.branchRank].includes(input.rank)))) {
    return { error: "Bạn không có quyền quản lý tài khoản này." };
  }
  if (branch === OFFICER_SENTINELS.facultyBoard) return { error: "Không thể tạo hoặc sửa tài khoản BCH Đoàn khoa đã vô hiệu hóa." };
  if (!branch || !input.username.trim() || !input.fullName.trim() || !Object.prototype.hasOwnProperty.call(branchRanks, input.rank) ||
    ((!input.id || input.password) && input.password.trim().length < 4)) {
    return { error: "Vui lòng nhập đủ thông tin. Mật khẩu cần ít nhất 4 ký tự." };
  }
  const values = {
    username: input.username.trim().toLowerCase(),
    full_name: input.fullName.trim(),
    branch_class: branch,
    branch_rank: isSpecialStaffGroup(branch) ? "member" : input.rank,
    ...(input.password.trim() ? { password: input.password.trim() } : {}),
  };
  if (values.username === process.env.ADMIN_USERNAME?.toLowerCase()) return { error: "Tên tài khoản đã được sử dụng." };
  const db = staffDatabase();
  let result;
  if (input.id) {
    let query = db.from("branch_officers").update(values).eq("id", input.id).eq("branch_class", branch);
    if (user.role === "branch_admin") query = query.in("branch_rank", manageableBranchRanks[user.branchRank]);
    result = await query.select("id").single();
  } else {
    result = await db.from("branch_officers").insert(values).select("id").single();
  }
  return result.error ? { error: result.error.code === "23505" ? "Tên tài khoản bị trùng hoặc chi đoàn đã có Bí thư." : result.error.message } : { error: undefined };
}

export async function deleteBranchOfficer(id: number, branch: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (!user || (user.role !== "super_admin" &&
    (user.role !== "branch_admin" || user.studentClass !== branch || !manageableBranchRanks[user.branchRank].length))) {
    return { error: "Bạn không có quyền xóa tài khoản này." };
  }
  let query = staffDatabase().from("branch_officers").delete().eq("id", id).eq("branch_class", branch);
  if (user.role === "branch_admin") query = query.in("branch_rank", manageableBranchRanks[user.branchRank]);
  const { error } = await query.select("id").single();
  return error ? { error: error.message } : { error: undefined };
}

export async function listLegacyFacultyBoardAccounts() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (!canApproveFacultyDrl(user?.role)) return { error: "Bạn không có quyền xem tài khoản BCH Đoàn khoa." };
  const { data, error } = await staffDatabase().from("branch_officers").select("id,username,full_name")
    .eq("branch_class", OFFICER_SENTINELS.facultyBoard).order("username");
  return error ? { error: error.message } : { data };
}

export async function revokeLegacyFacultyBoardAccount(id: number) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (!canRevokeFacultyBoard(user?.role, OFFICER_SENTINELS.facultyBoard)) {
    return { error: "Bạn không có quyền thu hồi tài khoản BCH Đoàn khoa." };
  }
  const { error } = await staffDatabase().from("branch_officers").delete()
    .eq("id", id).eq("branch_class", OFFICER_SENTINELS.facultyBoard);
  return { error: error?.message };
}

export async function saveDrlSemester(input: { id: string; title: string; start_date: string; end_date: string }) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin") return { error: "Vui lòng đăng nhập lại bằng tài khoản quản trị." };
  const id = input.id.trim();
  const title = input.title.trim();
  if (!id || !title) return { error: "Vui lòng nhập mã và tên học kỳ." };
  if (!validSemesterDate(input.start_date) || !validSemesterDate(input.end_date) ||
      !(semesterBoundary(input.start_date) < semesterBoundary(input.end_date, true))) {
    return { error: "Chọn ngày hợp lệ. Ngày kết thúc phải từ ngày bắt đầu trở đi." };
  }
  const { data, error } = await staffDatabase().from("drl_semesters")
    .insert({ id, title, start_date: input.start_date, end_date: input.end_date, is_active: true })
    .select(semesterColumns).single<DrlSemester>();
  return error ? { error: error.code === "23505" ? "Mã học kỳ đã tồn tại." : error.message } : { data };
}

const semesterColumns = "id,title,start_date,end_date,is_active,closed_at";

function validSemesterDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const utc = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(utc) && new Date(utc).toISOString().slice(0, 10) === value;
}

export async function updateDrlSemester(id: string, changes: { title: string; start_date?: string; end_date?: string }) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  if ((await currentStaff())?.role !== "super_admin") return { error: "Chỉ quản trị viên cao nhất được sửa học kỳ." };
  const title = changes.title.trim();
  if (!id || !title) return { error: "Vui lòng nhập tên học kỳ." };
  if ((changes.start_date !== undefined && !validSemesterDate(changes.start_date)) ||
      (changes.end_date !== undefined && !validSemesterDate(changes.end_date))) {
    return { error: "Ngày học kỳ chưa hợp lệ." };
  }

  const db = staffDatabase();
  if (changes.start_date === undefined && changes.end_date === undefined) {
    const { data, error } = await db.from("drl_semesters").update({ title })
      .eq("id", id).select(semesterColumns).maybeSingle<DrlSemester>();
    return data ? { data } : { error: error?.message || "Không tìm thấy học kỳ cần sửa." };
  }
  const current = await db.from("drl_semesters").select(semesterColumns).eq("id", id).maybeSingle<DrlSemester>();
  if (!current.data) return { error: current.error?.message || "Không tìm thấy học kỳ cần sửa." };
  const start = changes.start_date ?? current.data.start_date;
  const end = changes.end_date ?? current.data.end_date;
  if (!(semesterBoundary(start) < semesterBoundary(end, true))) {
    return { error: "Ngày kết thúc phải từ ngày bắt đầu trở đi." };
  }
  const { data, error } = await db.from("drl_semesters").update({ title, start_date: start, end_date: end })
    .eq("id", id).eq("start_date", current.data.start_date).eq("end_date", current.data.end_date)
    .select(semesterColumns).maybeSingle<DrlSemester>();
  return data ? { data } : { error: error?.message || "Ngày học kỳ vừa thay đổi. Tải lại trang trước khi sửa tiếp." };
}

export async function deleteDrlSemester(id: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  if ((await currentStaff())?.role !== "super_admin") return { error: "Chỉ quản trị viên cao nhất được xóa học kỳ." };
  if (!id.trim()) return { error: "Mã học kỳ chưa hợp lệ." };
  const { error } = await staffDatabase().rpc("delete_empty_drl_semester", { p_semester: id });
  if (error?.code === "PGRST202") return { error: "Máy chủ chưa bật chức năng xóa học kỳ. Cần chạy migration drl_semester_management.sql." };
  if (error?.code === "23503") return { error: "Học kỳ đang có dữ liệu liên kết nên chưa thể xóa." };
  return { error: error?.message };
}

export async function closeDrlSemester(id: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin") return { error: "Hãy đăng nhập lại bằng tài khoản quản trị viên cao nhất để khóa cổng." };

  const db = staffDatabase();
  const columns = "id,is_active,closed_at";
  const { data, error } = await db.from("drl_semesters")
    .update({ is_active: false, closed_at: new Date().toISOString() })
    .eq("id", id).eq("is_active", true).select(columns).maybeSingle();
  if (error) return { error: "Không khóa được cổng: " + error.message };
  if (data && data.is_active === false) return { data };

  const current = await db.from("drl_semesters").select(columns).eq("id", id).maybeSingle();
  if (current.error) return { error: "Không kiểm tra được trạng thái cổng: " + current.error.message };
  if (current.data?.is_active === false) return { data: current.data };
  if (!current.data) return { error: "Không tìm thấy học kỳ cần khóa." };
  return { error: "Cổng vẫn đang mở. Vui lòng thử khóa lại." };
}

type SubmissionLock = {
  studentLocked: boolean;
  officerLocked: boolean;
  studentLockedByFaculty: boolean;
  officerLockedByFaculty: boolean;
};
const emptySubmissionLock: SubmissionLock = {
  studentLocked: false, officerLocked: false,
  studentLockedByFaculty: false, officerLockedByFaculty: false,
};
const missingLocksTable = (code?: string) => ["PGRST205", "42P01", "42501"].includes(code ?? "");
const missingLockColumns = (code?: string) => ["42703", "PGRST204"].includes(code ?? "");

async function readLegacySubmissionLocks(db: ReturnType<typeof staffDatabase>, semester: string) {
  const result = await db.from("drl_submission_locks")
    .select("branch_class,student_locked,officer_locked,updated_by")
    .eq("semester_id", semester);
  if (result.error) {
    if (missingLocksTable(result.error.code)) return new Map<string, SubmissionLock>();
    throw new Error(result.error.message);
  }

  // Before the lock-owner columns were installed, updated_by is the only
  // available way to distinguish a branch lock from a BTV lock. A branch
  // officer can never lock the officer gate, so that gate is always faculty
  // owned in the legacy format.
  const officers = await db.from("branch_officers").select("username,branch_class");
  const branchUsers = new Map<string, Set<string>>();
  for (const officer of officers.data ?? []) {
    const branch = String(officer.branch_class ?? "").trim();
    const username = String(officer.username ?? "").trim();
    if (!branch || !username) continue;
    const users = branchUsers.get(branch) ?? new Set<string>();
    users.add(username);
    branchUsers.set(branch, users);
  }

  const locks = new Map<string, SubmissionLock>();
  for (const row of result.data ?? []) {
    const branch = String(row.branch_class ?? "").trim();
    const updatedBy = String(row.updated_by ?? "").trim();
    const branchOwned = Boolean(updatedBy && branchUsers.get(branch)?.has(updatedBy));
    locks.set(branch, {
      studentLocked: Boolean(row.student_locked),
      officerLocked: Boolean(row.officer_locked),
      studentLockedByFaculty: Boolean(row.student_locked) && !branchOwned,
      officerLockedByFaculty: Boolean(row.officer_locked),
    });
  }
  return locks;
}

async function readSubmissionLocks(db: ReturnType<typeof staffDatabase>, semester: string) {
  const locks = new Map<string, SubmissionLock>();
  const { data, error } = await db.from("drl_submission_locks")
    .select("branch_class,student_locked,officer_locked,student_locked_by_role,officer_locked_by_role").eq("semester_id", semester);
  if (error) {
    if (missingLocksTable(error.code)) return locks;
    if (missingLockColumns(error.code)) return readLegacySubmissionLocks(db, semester);
    throw new Error(error.message);
  }
  // Rows created before the owner columns existed keep the new columns empty.
  // Resolve those rows from updated_by as well, otherwise a previous BTV lock
  // would look like an ordinary open gate to the branch account.
  const needsLegacyOwner = (data ?? []).some((row) =>
    (Boolean(row.student_locked) && !row.student_locked_by_role) ||
    (Boolean(row.officer_locked) && !row.officer_locked_by_role),
  );
  const legacy = needsLegacyOwner ? await readLegacySubmissionLocks(db, semester) : new Map<string, SubmissionLock>();
  for (const row of data ?? []) {
    const legacyRow = legacy.get(String(row.branch_class ?? "").trim());
    locks.set(row.branch_class, {
      studentLocked: Boolean(row.student_locked),
      officerLocked: Boolean(row.officer_locked),
      studentLockedByFaculty: row.student_locked_by_role
        ? row.student_locked_by_role !== "branch_admin"
        : Boolean(legacyRow?.studentLockedByFaculty),
      officerLockedByFaculty: row.officer_locked_by_role
        ? row.officer_locked_by_role !== "branch_admin"
        : Boolean(legacyRow?.officerLockedByFaculty),
    });
  }
  return locks;
}

async function isOfficerLocked(db: ReturnType<typeof staffDatabase>, semester: string, branch: string) {
  const { data, error } = await db.from("drl_submission_locks").select("officer_locked")
    .eq("semester_id", semester).eq("branch_class", branch).maybeSingle();
  if (error) return false;
  return Boolean(data?.officer_locked);
}

export async function getOwnSubmissionLock(semester: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "branch_admin" || !user.studentClass) return { error: "Vui lòng đăng nhập lại bằng tài khoản chi đoàn." };
  try {
    const locks = await readSubmissionLocks(staffDatabase(), semester);
    return { data: locks.get(user.studentClass) ?? emptySubmissionLock };
  } catch {
    return { data: emptySubmissionLock };
  }
}

export async function setSubmissionLock(input: { semester: string; branch: string; studentLocked?: boolean; officerLocked?: boolean }) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (!user) return { error: "Vui lòng đăng nhập lại bằng tài khoản cán bộ." };
  const role: string = user.role;
  const branch = input.branch?.trim();
  if (!input.semester || !branch) return { error: "Thiếu học kỳ hoặc chi đoàn." };
  const isBranchOfficer = role === "branch_admin" && branch === user.studentClass;
  const isFacultySide = isFacultyOfficerRole(role) || role === "faculty_board" || canApproveFacultyDrl(role) || role === "super_admin" || role === "admin";
  if (!isBranchOfficer && !isFacultySide) return { error: "Không có quyền khóa/mở nộp phiếu." };
  if (isBranchOfficer && input.officerLocked !== undefined) {
    return { error: "Chỉ BTV Đoàn khoa hoặc quản trị viên mới khóa/mở được chức năng chấm của chi đoàn." };
  }
  const db = staffDatabase();
  const locks = await readSubmissionLocks(db, input.semester).catch(() => new Map<string, SubmissionLock>());
  const current = locks.get(branch) ?? emptySubmissionLock;
  const facultyLock = isFacultySide;
  const next = {
    student_locked: input.studentLocked ?? current.studentLocked,
    officer_locked: input.officerLocked ?? current.officerLocked,
    student_locked_by_role: input.studentLocked === undefined
      ? (current.studentLockedByFaculty ? "faculty" : current.studentLocked ? "branch_admin" : "")
      : input.studentLocked ? (facultyLock ? role : "branch_admin") : "",
    officer_locked_by_role: input.officerLocked === undefined
      ? (current.officerLockedByFaculty ? "faculty" : current.officerLocked ? "branch_admin" : "")
      : input.officerLocked ? (facultyLock ? role : "branch_admin") : "",
  };
  let { error } = await db.from("drl_submission_locks").upsert({
    semester_id: input.semester, branch_class: branch, ...next,
    updated_by: user.username, updated_at: new Date().toISOString(),
  }, { onConflict: "semester_id,branch_class" });
  // Keep the feature working for installations that still have the original
  // lock table. The owner columns are additive; once the migration is run,
  // the first upsert is used and the owner is persisted explicitly.
  if (error && missingLockColumns(error.code)) {
    ({ error } = await db.from("drl_submission_locks").upsert({
      semester_id: input.semester, branch_class: branch,
      student_locked: next.student_locked, officer_locked: next.officer_locked,
      updated_by: user.username, updated_at: new Date().toISOString(),
    }, { onConflict: "semester_id,branch_class" }));
  }
  if (error) {
    return { error: missingLocksTable(error.code) ? "Cần cài đặt supabase/drl_submission_locks.sql trên Supabase." : error.message };
  }
  return {
    data: {
      studentLocked: next.student_locked,
      officerLocked: next.officer_locked,
      studentLockedByFaculty: Boolean(next.student_locked_by_role && next.student_locked_by_role !== "branch_admin"),
      officerLockedByFaculty: Boolean(next.officer_locked_by_role && next.officer_locked_by_role !== "branch_admin"),
    },
  };
}

export async function listSubmissionGates(semester: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  const role: string | undefined = user?.role;
  if (!user || !(isFacultyOfficerRole(role) || role === "faculty_board" || canApproveFacultyDrl(role) || role === "super_admin" || role === "admin")) {
    return { error: "Bạn không có quyền quản lý cổng nộp ĐRL." };
  }
  if (!semester) return { data: [] as Array<{ branch: string; studentLocked: boolean; officerLocked: boolean }> };
  const db = staffDatabase();
  const [students, locks, reviews] = await Promise.all([
    db.from("students").select("student_class").not("student_class", "is", null).order("student_class"),
    readSubmissionLocks(db, semester),
    db.from("drl_branch_reviews").select("branch_class,sent_at").not("sent_at", "is", null),
  ]);
  if (students.error) return { error: students.error.message };
  const sentBranches = new Set((reviews.data ?? []).filter((row) => row.sent_at).map((row) => row.branch_class?.trim()).filter(Boolean));
  const branches = [...new Set((students.data ?? []).map((row) => row.student_class?.trim()).filter((value): value is string => Boolean(value)))];
  return { data: branches.map((branch) => {
    const lock = locks.get(branch);
    return { branch, studentLocked: lock?.studentLocked ?? sentBranches.has(branch), officerLocked: lock?.officerLocked ?? false };
  }) };
}

export async function getBranchReviews(semester: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (!user) return { error: "Vui lòng đăng nhập lại bằng tài khoản cán bộ." };
  const db = staffDatabase();
  const reviews = db.from("drl_branch_reviews");
  if (user.role === "branch_admin") {
    const { data, error } = await reviews.select("branch_class,sent_at,sent_by,approved_at,approved_mssvs,needs_reapproval_mssvs")
      .eq("semester_id", semester).eq("branch_class", user.studentClass).not("sent_at", "is", null);
    if (error) return { error: error.message };
    const ownLocks = await readSubmissionLocks(db, semester).catch(() => new Map<string, SubmissionLock>());
    const ownLock = ownLocks.get(user.studentClass) ?? emptySubmissionLock;
    return { data: data.map((row) => ({ ...row, scores: null, student_locked: ownLock.studentLocked, officer_locked: ownLock.officerLocked })) };
  }
  const { data, error } = await reviews.select("branch_class,sent_at,sent_by,approved_at,approved_mssvs,needs_reapproval_mssvs,scores")
    .eq("semester_id", semester).not("sent_at", "is", null).order("branch_class");
  if (error) return { error: error.message };
  try {
    const proposals = new Map<string, number>();
    const facultyNotes = new Map<string, { text: string; version: number }>();
    for (let start = 0; ; start += 500) {
      const page = await db.from("drl_review_feedback").select("mssv,faculty_total,version,general:notes->>general")
        .eq("semester_id", semester).eq("stage", "faculty")
        .order("mssv").range(start, start + 499);
      if (page.error && ["PGRST205", "42P01"].includes(page.error.code)) break;
      if (page.error) throw new Error(page.error.message);
      for (const row of page.data) {
        if (row.faculty_total != null) proposals.set(row.mssv, row.faculty_total);
        if (canApproveFacultyDrl(user.role)) facultyNotes.set(row.mssv, { text: row.general ?? "", version: row.version });
      }
      if (page.data.length < 500) break;
    }
    const official = await publishedScores(db, semester, data.flatMap((row) =>
      row.approved_at ? (row.scores as BranchSubmittedScore[]).map((entry) => entry.mssv) : row.approved_mssvs ?? [],
    ));
    const locks = await readSubmissionLocks(db, semester).catch(() => new Map<string, SubmissionLock>());
    return {
      data: data.map((row) => ({
        ...row,
        student_locked: locks.get(row.branch_class)?.studentLocked ?? false,
        officer_locked: locks.get(row.branch_class)?.officerLocked ?? false,
        faculty_notes: Object.fromEntries((row.scores as BranchSubmittedScore[]).flatMap(({ mssv }) =>
          facultyNotes.has(mssv) ? [[mssv, facultyNotes.get(mssv)!]] : [],
        )),
        proposed_scores: Object.fromEntries((row.scores as BranchSubmittedScore[]).flatMap(({ mssv }) =>
          proposals.has(mssv) ? [[mssv, proposals.get(mssv)!]] : [],
        )),
        published_scores: Object.fromEntries((row.scores as BranchSubmittedScore[]).flatMap(({ mssv }) =>
          official.has(mssv) ? [[mssv, official.get(mssv)!]] : [],
        )),
      })),
    };
  } catch {
    return { error: "Không tải được điểm chính thức từ bảng điểm ĐRL." };
  }
}

async function reviewScoreRows(db: ReturnType<typeof staffDatabase>, semester: string, mssvs: string[]) {
  const unique = [...new Set(mssvs)];
  const groups = [];
  for (let offset = 0; offset < unique.length; offset += 60) groups.push(unique.slice(offset, offset + 60));
  const results = await Promise.all(groups.map((group) => db.from("drl_submissions")
    .select("mssv,status,submitted_at,self_score,branch_score,final_score").eq("semester_id", semester).in("mssv", group)));
  return results.flatMap(({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  });
}

async function publishedScores(db: ReturnType<typeof staffDatabase>, semester: string, mssvs: string[]) {
  return new Map((await reviewScoreRows(db, semester, mssvs)).flatMap((row) => {
    const score = getDRLScoreSummary(row).finalScore;
    return score !== null ? [[row.mssv, score] as const] : [];
  }));
}

export async function getFacultySubmission(semester: string, branch: string, mssv: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin" && user?.role !== "faculty_reviewer") {
    return { error: "Bạn không có quyền xem chi tiết phiếu BTV." };
  }

  const db = staffDatabase();
  const { data: review, error: reviewError } = await db.from("drl_branch_reviews")
    .select("scores,approved_mssvs,approved_at,sent_at")
    .eq("semester_id", semester).eq("branch_class", branch).maybeSingle();
  if (reviewError) return { error: "Không tải được bảng điểm của chi đoàn." };

  const score = (review?.scores as BranchSubmittedScore[] | undefined)?.find((entry) => entry.mssv === mssv);
  if (!review || !score) return { error: "Đoàn viên không có trong bảng điểm đã gửi của chi đoàn này." };
  const approved = Boolean(review.approved_at || review.approved_mssvs?.includes(mssv));
  const feedback = await loadFeedback(semester, [mssv]);
  const feedbackFor = (date: string | null) => ({
    branchFeedback: feedback(mssv, date, "branch"), facultyFeedback: feedback(mssv, date, "faculty"),
  });
  const loadSubmission = () => db.from("drl_submissions").select("scores_detail,proofs_detail,status,self_score,branch_score,final_score,submitted_at,submission_revision")
    .eq("semester_id", semester).eq("mssv", mssv).maybeSingle();
  if (score.submitted === false) {
    const submission = await loadSubmission();
    if (submission.error) return { error: "Không tải được điểm chính thức của đoàn viên." };
    const unsubmitted = {
      status: approved ? "Đã duyệt" : "Chưa nộp", submitted_at: null,
      self_score: score.selfScore ?? 0, branch_score: score.score ?? 0,
      final_score: submission.data?.final_score ?? null,
      scores_detail: score.selfDetails ?? {}, proofs_detail: {} as Record<string, string>,
      submission_revision: score.facultyRevision ?? 0,
    };
    return { data: { score, approved, ...feedbackFor(null), submission: unsubmitted, proofs: [] } };
  }

  const [submission, proofs] = await Promise.all([
    loadSubmission(),
    db.from("proofs").select("id,title,category_code,points,status,image,source")
      .eq("semester_id", semester).eq("mssv", mssv)
      .lte("created_at", review.sent_at).order("created_at", { ascending: false }),
  ]);
  if (submission.error || proofs.error) return { error: "Không tải được chi tiết phiếu hoặc minh chứng. Vui lòng thử lại." };

  return { data: { score, approved, ...feedbackFor(submission.data?.submitted_at ?? null), submission: submission.data, proofs: proofs.data ?? [] } };
}

type FacultyEdit =
  | { mode: "criteria"; revision: number; self: Record<string, number>; graded: Record<string, number>; notes: Notes; version: number; overrides: Record<string, number>; rejected: string[]; autoApprove?: boolean }
  | { mode: "totals"; expected: BranchSubmittedScore; selfTotal: number; branchTotal: number; general: string; version: number; autoApprove?: boolean };

export async function saveFacultyScores(semester: string, branch: string, mssv: string, edit: FacultyEdit) {
  const user = await currentStaff();
  if (!user || !canApproveFacultyDrl(user.role)) return { error: "Bạn không có quyền sửa điểm BTV." };
  if (!edit || (edit.mode !== "criteria" && edit.mode !== "totals")) return { error: "Thiếu dữ liệu sửa điểm." };
  if (edit.mode === "totals" && ![edit.selfTotal, edit.branchTotal].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) {
    return { error: "Tổng điểm phải từ 0 đến 100." };
  }
  const self: Record<string, number> = edit.mode === "criteria" ? edit.self : {};
  const graded: Record<string, number> = edit.mode === "criteria" ? edit.graded : {};
  for (const changes of [self, graded, edit.mode === "criteria" ? edit.overrides : {}]) {
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) return { error: "Thiếu dữ liệu điểm." };
    for (const [id, value] of Object.entries(changes)) {
      const item = DRL_ITEMS_BY_ID.get(id);
      if (!item || item.fixedScore !== undefined || typeof value !== "number" || readDrlScore(value, item.allowDeduction) === null) {
        return { error: "Điểm hoặc tiêu chí không hợp lệ." };
      }
    }
  }
  const current = await getFacultySubmission(semester, branch, mssv);
  const row = current.data?.submission;
  if (!current.data || !row || current.data.approved ||
      (current.data.score.submitted !== false && row.status !== "Đã nộp") || row.final_score != null ||
      (edit.mode === "criteria" ? row.submission_revision !== edit.revision : !isDeepStrictEqual(current.data.score, edit.expected))) {
    return { error: current.error || "Phiếu đã thay đổi hoặc không thể sửa. Hãy mở lại phiếu." };
  }
  const { score } = current.data;
  const student = { ...row.scores_detail, ...self };
  const officer = { ...score.details, ...graded };
  if (student.extraPoints && Object.keys(self).length) {
    student.extraPoints = { ...student.extraPoints };
    for (const id of Object.keys(self)) delete student.extraPoints[id];
  }
  const rejected = (score.details as { __rejected?: unknown })?.__rejected;
  const branchDetails = Array.isArray(rejected)
    ? { ...officer, __rejected: rejected.filter((id) => !graded[id]) } : officer;
  const selfTotal = edit.mode === "totals" ? edit.selfTotal : Object.keys(self).length ? getDrlTotalScore(student) : score.selfScore;
  const branchTotal = edit.mode === "totals" ? edit.branchTotal : Object.keys(graded).length ? getDrlTotalScore(officer) : score.score;
  if (![selfTotal, branchTotal].every(Number.isFinite)) return { error: "Tổng điểm không hợp lệ." };
  const previous = current.data.facultyFeedback;
  const feedback = edit.mode === "criteria" ? edit : {
    ...previous, version: edit.version, notes: { ...previous.notes, general: edit.general },
  };
  const notes = cleanNotes(feedback.notes, true);
  if (!notes || !Array.isArray(feedback.rejected) ||
      feedback.rejected.some((id) => !DRL_ITEMS_BY_ID.has(id) || feedback.overrides[id] !== 0)) {
    return { error: "Ghi chú hoặc quyết định duyệt không hợp lệ." };
  }
  if (feedback.version !== previous.version) return { error: "Ghi chú hoặc điểm BTV đã thay đổi. Hãy mở lại phiếu." };
  const editScores = edit.mode === "totals"
    ? selfTotal !== score.selfScore || branchTotal !== score.score
    : !!Object.keys(self).length || !!Object.keys(graded).length;
  if (!editScores && !previous.version && !Object.keys(notes).length && !Object.keys(feedback.overrides).length) {
    return { error: null };
  }
  const approveAfterSave = async (savedNote?: { text: string; version: number }) => {
    if (!edit.autoApprove) return { error: undefined, savedNote };
    const approval = await changeBranchReview({
      semester, branch, mssv, action: "approve_student",
    });
    return approval.error
      ? { error: `Đã lưu điểm và ghi chú nhưng chưa duyệt: ${approval.error}`, savedNote }
      : { error: undefined, savedNote };
  };
  if (previous.version || Object.keys(notes).length || Object.keys(feedback.overrides).length) {
    const { data: version, error } = await staffDatabase().rpc("drl_save_review_feedback", {
      p_semester: semester, p_class: branch, p_mssv: mssv, p_actor: user.username,
      p_stage: "faculty", p_version: feedback.version, p_notes: notes,
      p_grade: {
        expected: score, revision: row.submission_revision,
        editScores,
        self: student, selfTotal, details: branchDetails, total: branchTotal,
        overrides: feedback.overrides, rejected: feedback.rejected,
        facultyTotal: Object.keys(feedback.overrides).length ? facultyTotal(officer, branchTotal, feedback.overrides) : null,
      },
    });
    if (error) return { error: error.code === "PGRST202" ? "Cần cài đặt supabase/drl_review_feedback.sql." : error.message };
    return approveAfterSave({ text: notes.general ?? "", version: Number(version) });
  }
  const { error } = await staffDatabase().rpc("drl_edit_faculty_scores", {
    p_semester: semester, p_class: branch, p_mssv: mssv, p_actor: user.username,
    p_revision: row.submission_revision, p_expected: score, p_self: student, p_self_total: selfTotal,
    p_branch: branchDetails, p_branch_total: branchTotal,
  });
  if (error) return { error: error.code === "PGRST202" ? "Cần cài đặt drl_faculty_scores.sql trên Supabase."
    : error.code === "P0001" ? error.message : "Không lưu được điểm. Vui lòng mở lại phiếu để kiểm tra." };
  return approveAfterSave();
}

export async function getBranchScoresForExport(semester: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "branch_admin" || !user.studentClass) return { error: "Vui lòng đăng nhập lại bằng tài khoản chi đoàn." };
  const db = staffDatabase();
  const { data, error } = await db.from("drl_branch_reviews")
    .select("approved_at,approved_mssvs,scores").eq("semester_id", semester)
    .eq("branch_class", user.studentClass).maybeSingle();
  if (error) return { error: error.message };
  if (data) {
    const scores = data.scores as BranchSubmittedScore[];
    const approved = data.approved_at ? scores.map((row) => row.mssv) : data.approved_mssvs ?? [];
    const official = await publishedScores(db, semester, approved);
    const rows = scores.map((row) => ({
      ...row,
      finalScore: official.get(row.mssv) ?? null,
    }));
    return { data: { branch: user.studentClass, approved: Boolean(data.approved_at), rows } };
  }

  const roster = await db.from("students").select("mssv,full_name")
    .eq("student_class", user.studentClass).order("full_name").order("mssv");
  if (roster.error) return { error: roster.error.message };
  const rows = [];
  for (let offset = 0; offset < roster.data.length; offset += 60) {
    const members = roster.data.slice(offset, offset + 60);
    const submissions = await db.from("drl_submissions")
      .select("mssv,status,submitted_at,self_score,branch_score,branch_scores_detail,final_score")
      .eq("semester_id", semester).in("mssv", members.map((member) => member.mssv));
    if (submissions.error) return { error: submissions.error.message };
    const byStudent = new Map(submissions.data.map((row) => [row.mssv, row]));
    for (const member of members) {
      const submission = byStudent.get(member.mssv);
      const summary = getDRLScoreSummary(submission);
      rows.push({
        mssv: member.mssv, name: member.full_name, submitted: summary.submitted,
        selfScore: summary.selfScore, score: summary.branchScore, finalScore: summary.finalScore,
        details: summary.branchScore === null ? {} : submission?.branch_scores_detail ?? {},
      });
    }
  }
  return { data: { branch: user.studentClass, approved: false, rows } };
}

export async function getBranchNotes(semester: string, mssv: string, submittedAt: string | null) {
  const user = await currentStaff();
  if (user?.role !== "branch_admin" || !user.studentClass) throw new Error("Không có quyền đọc ghi chú.");
  const { data } = await staffDatabase().from("students").select("student_class").eq("mssv", mssv).maybeSingle();
  if (data?.student_class?.trim() !== user.studentClass) throw new Error("Đoàn viên không thuộc chi đoàn.");
  return (await loadFeedback(semester, [mssv], "branch"))(mssv, submittedAt, "branch");
}

export async function getBranchCriterionReview(semester: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "branch_admin" || !user.studentClass) {
    return { error: "Vui lòng đăng nhập bằng tài khoản cán bộ chi đoàn." };
  }
  const db = staffDatabase();
  const { data: students, error } = await db.from("students").select("mssv,full_name")
    .eq("student_class", user.studentClass).order("full_name").order("mssv");
  if (error) return { error: error.message };

  // Keep each MSSV filter short and fetch every page of evidence.
  const groups = [];
  for (let index = 0; index < students.length; index += 60) {
    groups.push(students.slice(index, index + 60).map((student) => student.mssv));
  }
  const results = await Promise.all(groups.map(async (members) => {
    const [feedback, submissions, firstPage] = await Promise.all([
      loadFeedback(semester, members, "branch"),
      db.from("drl_submissions")
        .select("mssv,semester_id,status,submitted_at,self_score,final_score,branch_score,scores_detail,branch_scores_detail,proofs_detail,submission_revision")
        .eq("semester_id", semester).in("mssv", members),
      db.from("proofs").select("id,mssv,category_code,title,status,image,source,points")
        .eq("semester_id", semester).in("mssv", members).order("id").range(0, 499),
    ]);
    if (submissions.error || firstPage.error) return { error: submissions.error?.message ?? firstPage.error?.message };
    const proofs = firstPage.data;
    for (let offset = 500; proofs.length === offset; offset += 500) {
      const page = await db.from("proofs").select("id,mssv,category_code,title,status,image,source,points")
        .eq("semester_id", semester).in("mssv", members).order("id").range(offset, offset + 499);
      if (page.error) return { error: page.error.message };
      proofs.push(...page.data);
    }
    return { submissions: submissions.data.map((row) => ({
      ...row, feedback: feedback(row.mssv, row.submitted_at, "branch"),
    })), proofs };
  }));
  const failure = results.find((result) => result.error);
  if (failure) return { error: failure.error };
  return {
    data: {
      students,
      submissions: results.flatMap((result) => result.submissions ?? []),
      proofs: results.flatMap((result) => result.proofs ?? []),
    },
  };
}

export async function changeBranchReview(input: {
  semester: string; action: "grade" | "send" | "resend" | "approve" | "approve_student" | "unapprove" | "unapprove_student"; branch?: string;
  mssv?: string; scores?: Record<string, number>; submissionRevision?: number; rejected?: string[];
  expected?: ReturnType<typeof gradeVersion>; notes?: Notes; noteVersion?: number; notesOnly?: boolean;
}) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  const undo = input.action === "unapprove" || input.action === "unapprove_student";
  const facultyApproval = undo || input.action === "approve" || input.action === "approve_student";
  if (!user || (!facultyApproval && input.action !== "grade" && input.action !== "send" && input.action !== "resend") ||
      (facultyApproval && (!canApproveFacultyDrl(user.role) || !input.branch)) ||
      ((input.action === "approve_student" || input.action === "unapprove_student") && !input.mssv) ||
      ((input.action === "send" || input.action === "resend") && (user.role !== "branch_admin" || user.branchRank !== "secretary" || !user.studentClass)) ||
      (input.action === "grade" && (user.role !== "branch_admin" || !input.mssv || !input.scores))) {
    return { error: "Bạn không có quyền thực hiện thao tác này." };
  }
  const details: Record<string, number | string[]> = input.action === "send" ? Object.fromEntries(
    DRL_SECTIONS_FULL.flatMap((section) => section.items.map((item) => [item.id, 0]))
  ) : {};
  let score = 0;
  const db = staffDatabase();
  if ((input.action === "grade" || input.action === "send" || input.action === "resend")
    && user.role === "branch_admin" && user.studentClass
    && await isOfficerLocked(db, input.semester, user.studentClass)) {
    return { error: "BTV Đoàn khoa đã khóa chức năng chấm và gửi bảng điểm của chi đoàn." };
  }
  if (input.action === "resend") {
    const { error } = await db.rpc("drl_resend_branch_review", {
      p_semester: input.semester, p_class: user.studentClass, p_actor: user.username,
    });
    return { error: error?.code === "PGRST202"
      ? "Cần cài đặt supabase/drl_resend_review.sql trên Supabase."
      : error?.message };
  }
  if (input.action === "grade") {
    if (input.submissionRevision === undefined || !Number.isSafeInteger(input.submissionRevision)) {
      return { error: "Không xác định được phiên bản phiếu. Hãy mở lại phiếu trước khi lưu." };
    }
    const { data: student, error: studentError } = await db.from("students").select("student_class")
      .eq("mssv", input.mssv!).maybeSingle();
    if (studentError || student?.student_class?.trim() !== user.studentClass) {
      return { error: "Không tải được đoàn viên trong chi đoàn bạn phụ trách." };
    }
    const { data: submission, error } = await db.from("drl_submissions").select("scores_detail,status,final_score,branch_score,branch_scores_detail,submission_revision")
      .eq("mssv", input.mssv!).eq("semester_id", input.semester).eq("submission_revision", input.submissionRevision).maybeSingle();
    if (error || !submission) return { error: "Phiếu đã thay đổi hoặc không tải được. Hãy mở lại phiếu trước khi chấm." };
    if (submission.status !== "Đã nộp" || !isDeepStrictEqual(input.expected, gradeVersion(submission))) {
      return { error: "Phiếu vừa thay đổi. Hãy kiểm tra lại bản mới nhất trước khi lưu." };
    }
    for (const section of DRL_SECTIONS_FULL) {
      for (const item of section.items) {
        if (item.fixedScore !== undefined) continue;
        const value = input.scores?.[item.id] ?? 0;
        if (typeof value !== "number" || readDrlScore(value, item.allowDeduction) === null) return { error: "Điểm tiêu chí không hợp lệ." };
      }
    }
    Object.assign(details, getDrlBranchScores(input.scores, submission.scores_detail));
    const rejected = new Set((input.rejected ?? []).filter((itemId) => DRL_ITEMS_BY_ID.has(itemId)));
    for (const itemId of rejected) details[itemId] = 0;
    score = getDrlTotalScore(details as Record<string, number>);
    if (rejected.size) details.__rejected = [...rejected];
    details._submission_revision = input.submissionRevision;
    const sentReview = await db.from("drl_branch_reviews").select("sent_at")
      .eq("semester_id", input.semester).eq("branch_class", user.studentClass).maybeSingle();
    // The caller is already restricted to the branch officer and the gate is
    // checked again here before any service-role update.
    if (sentReview.data?.sent_at && await isOfficerLocked(db, input.semester, user.studentClass!)) {
      return { error: "BTV Đoàn khoa đã khóa cổng chấm và gửi lại bảng điểm." };
    }
    if (sentReview.data?.sent_at && !input.notesOnly) {
      const notes = cleanNotes(input.notes ?? {});
      if (!notes) return { error: "Ghi chú không hợp lệ hoặc quá 500 ký tự." };
      let noteVersion: number | undefined;
      if (Object.keys(notes).length || input.noteVersion) {
        const saved = await db.rpc("drl_save_review_feedback", {
          p_semester: input.semester, p_class: user.studentClass, p_actor: user.username,
          p_mssv: input.mssv, p_stage: "branch", p_notes: notes, p_version: input.noteVersion ?? 0,
          p_grade: { notesOnly: true, total: score, details, expected: input.expected },
        });
        if (saved.error) return { error: saved.error.code === "PGRST202" ? "Cần cài đặt supabase/drl_review_feedback.sql." : saved.error.message };
        noteVersion = Number(saved.data);
      }
      const savedDetails = { ...details };
      delete savedDetails._submission_revision;
      const updated = await db.from("drl_submissions").update({
        branch_score: score, branch_scores_detail: savedDetails, final_score: null,
      }).eq("semester_id", input.semester).eq("mssv", input.mssv!)
        .eq("submission_revision", input.submissionRevision).select("mssv").maybeSingle();
      if (updated.error || !updated.data) return { error: updated.error?.message || "Phiếu vừa thay đổi. Hãy tải lại trước khi lưu." };
      return { noteVersion, error: undefined };
    }
    if (input.notesOnly) {
      const notes = cleanNotes(input.notes ?? {});
      if (!notes) return { error: "Ghi chú không hợp lệ hoặc quá 500 ký tự." };
      const { data: noteVersion, error } = await db.rpc("drl_save_review_feedback", {
        p_semester: input.semester, p_class: user.studentClass, p_actor: user.username,
        p_mssv: input.mssv, p_stage: "branch", p_notes: notes, p_version: input.noteVersion ?? 0,
        p_grade: { notesOnly: true, total: score, details, expected: input.expected },
      });
      return { noteVersion: Number(noteVersion), error: error?.code === "PGRST202" ? "Cần cài đặt supabase/drl_review_feedback.sql." : error?.message };
    }
    if (input.noteVersion || (input.notes && Object.keys(input.notes).length)) {
      const notes = cleanNotes(input.notes ?? {});
      if (!notes) return { error: "Ghi chú không hợp lệ hoặc quá 500 ký tự." };
      const { data: noteVersion, error } = await db.rpc("drl_save_review_feedback", {
        p_semester: input.semester, p_class: user.studentClass, p_actor: user.username,
        p_mssv: input.mssv, p_stage: "branch", p_notes: notes, p_version: input.noteVersion ?? 0,
        p_grade: { total: score, details, expected: input.expected },
      });
      return { noteVersion: Number(noteVersion), error: error?.code === "PGRST202" ? "Cần cài đặt supabase/drl_review_feedback.sql." : error?.message };
    }
    const checked = await db.rpc("drl_save_checked_grade", {
      p_semester: input.semester, p_class: user.studentClass, p_actor: user.username,
      p_mssv: input.mssv, p_score: score, p_details: details, p_expected: input.expected,
    });
    if (checked.error?.code !== "PGRST202") return { error: checked.error?.message };
    if (submission.final_score !== null) {
      return { error: "Cần cài đặt supabase/drl_grade_sync.sql để đồng bộ điểm chính thức cũ." };
    }
  } else if (!undo) {
    try {
      const mismatch = input.action === "send" && user.role === "branch_admin"
        ? await findSendScoreMismatch(db, input.semester, user.studentClass)
        : await findApprovalScoreMismatch(db, input.semester, input.branch!, input.action === "approve_student" ? input.mssv : undefined);
      if (mismatch) {
        return { error: `Điểm của đoàn viên ${mismatch} chưa khớp giữa các bước. Cần đối chiếu phiếu trước khi gửi hoặc công bố.` };
      }
    } catch {
      return { error: "Không đối chiếu được điểm hiện tại. Vui lòng thử lại trước khi gửi hoặc duyệt." };
    }
  }
  if (facultyApproval) {
    const args = {
      p_semester: input.semester, p_class: input.branch, p_actor: user.username,
      p_action: input.action, p_mssv: input.mssv ?? null,
    };
    const approval = await db.rpc("drl_approve_with_feedback", args);
    const { error } = approval.error?.code === "PGRST202" ? await db.rpc("drl_faculty_approval", args) : approval;
    if (error) return { error: error.code === "PGRST202"
      ? "Supabase chưa có hàm drl_faculty_approval. Hãy chạy lại supabase/drl_faculty_scores.sql."
      : error.message || "Không cập nhật được trạng thái duyệt." };
    // Verify the committed roster and published grades before enabling the opposite action.
    const { data: review, error: readError } = await db.from("drl_branch_reviews")
      .select("branch_class,sent_at,sent_by,approved_at,approved_mssvs,needs_reapproval_mssvs,scores")
      .eq("semester_id", input.semester).eq("branch_class", input.branch!).maybeSingle();
    if (readError || !review) return { error: "Đã gửi yêu cầu nhưng chưa đọc được bảng điểm. Hãy tải lại để kiểm tra." };
    const scores = review.scores as BranchSubmittedScore[];
    const approved = new Set<string>(review.approved_at ? scores.map((s) => s.mssv) : review.approved_mssvs);
    const targets = scores.filter((s) => !input.mssv || s.mssv === input.mssv);
    try {
      const rows = await reviewScoreRows(db, input.semester, [...approved, ...targets.map((s) => s.mssv)]);
      const byStudent = new Map(rows.map((row) => [row.mssv, row]));
      const published = new Map<string, number>();
      for (const row of rows) {
        const { finalScore } = getDRLScoreSummary(row);
        if (finalScore !== null) published.set(row.mssv, finalScore);
      }
      const verified = targets.length > 0 && targets.every((s) => undo
        ? !approved.has(s.mssv) && byStudent.get(s.mssv)?.final_score === null &&
          byStudent.get(s.mssv)?.status === (s.submitted === false ? "Chưa nộp" : "Đã nộp")
        : approved.has(s.mssv) && published.get(s.mssv) === Number(approval.data?.[s.mssv] ?? s.score));
      return {
        review: { ...review, published_scores: Object.fromEntries(published), proposed_scores: approval.data ?? {} },
        error: verified ? undefined : "Trạng thái duyệt và điểm công bố chưa khớp yêu cầu. Hãy kiểm tra lại bảng điểm.",
      };
    } catch {
      return { error: "Đã gửi yêu cầu nhưng chưa xác minh được điểm công bố. Hãy tải lại để kiểm tra." };
    }
  }
  const { error } = await db.rpc("drl_branch_transition", {
    p_semester: input.semester, p_class: user.role === "branch_admin" ? user.studentClass : "",
    p_actor: user.username, p_action: input.action, p_mssv: input.mssv,
    p_score: score, p_details: details,
  });
  return error ? { error: error.message } : { error: undefined };
}

async function findSendScoreMismatch(db: ReturnType<typeof staffDatabase>, semester: string, branch: string) {
  const result = await db.from("students").select("mssv").eq("student_class", branch);
  if (result.error) throw new Error(result.error.message);
  return (await reviewScoreRows(db, semester, result.data.map((student) => student.mssv))).find((row) =>
    row.status === "Đã nộp" && row.final_score !== null && readDrlScore(row.final_score) !== readDrlScore(row.branch_score),
  )?.mssv;
}

async function findApprovalScoreMismatch(db: ReturnType<typeof staffDatabase>, semester: string, branch: string, mssv?: string) {
  const { data, error } = await db.from("drl_branch_reviews").select("scores,approved_at,approved_mssvs")
    .eq("semester_id", semester).eq("branch_class", branch).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.approved_at) return;
  const approved = new Set<string>(data.approved_mssvs ?? []);
  const candidates = (data.scores as BranchSubmittedScore[]).filter((entry) =>
    !approved.has(entry.mssv) && (!mssv || entry.mssv === mssv),
  );
  const rows = new Map((await reviewScoreRows(db, semester, candidates.map((entry) => entry.mssv)))
    .map((row) => [row.mssv, row]));
  return candidates.find((entry) => {
    const sent = readDrlScore(entry.score);
    if (sent === null) return true;
    const row = rows.get(entry.mssv);
    if (!row) return false;
    if (entry.submitted === false) return row.status !== "Chưa nộp" || row.final_score != null || row.submitted_at != null;
    const { branchScore, finalScore } = getDRLScoreSummary(row);
    return (branchScore !== null && sent !== branchScore) ||
      (finalScore !== null && sent !== finalScore) ||
      (row.status === "Đã nộp" && row.final_score !== null && branchScore === null);
  })?.mssv;
}

export async function deleteStudentProof(id: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  const role: string = user?.role ?? "";
  if (!user || !(canApproveFacultyDrl(role) || role === "super_admin" || role === "admin")) {
    return { error: "Không có quyền xóa minh chứng." };
  }
  const { error } = await staffDatabase().from("proofs").delete().eq("id", id);
  return error ? { error: error.message } : { error: undefined };
}

export async function updateBranchProof(input: { id: string; semester: string; mssv: string; approved: boolean | null }) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "branch_admin") return { error: "Vui lòng đăng nhập lại bằng tài khoản chi đoàn." };
  const { error } = await staffDatabase().rpc("drl_branch_review_proof", {
    p_id: String(input.id), p_semester: input.semester, p_mssv: input.mssv,
    p_class: user.studentClass, p_actor: user.username, p_approved: input.approved,
  });
  return error ? { error: error.message } : { error: undefined };
}

export async function createBranch(name: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  if ((await currentStaff())?.role !== "super_admin") return { error: "Chỉ quản trị viên cao nhất được thêm chi đoàn." };
  const branch = name.trim().replace(/\s+/g, " ").normalize("NFC");
  if (!branch || isSpecialStaffGroup(branch)) return { error: "Vui lòng nhập tên chi đoàn hợp lệ." };

  const { error } = await staffDatabase().from("site_settings").insert({
    key: "class:" + branch.toLocaleLowerCase("vi"),
    value: branch,
    updated_at: new Date().toISOString(),
  });
  return { error: error?.code === "23505" ? "Chi đoàn này đã tồn tại." : error?.message, branch };
}

export async function deleteBranch(name: string, deleteOfficers = false) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  if ((await currentStaff())?.role !== "super_admin") return { error: "Chỉ quản trị viên cao nhất được xóa chi đoàn." };
  const branch = name.trim();
  if (!branch || isSpecialStaffGroup(branch)) return { error: "Tên chi đoàn không hợp lệ." };

  const { error } = await staffDatabase().rpc("delete_drl_branch", {
    p_class: branch,
    p_delete_officers: deleteOfficers,
  });
  return {
    requiresOfficerConfirmation: error?.code === "P1001",
    error: error?.code === "PGRST202"
      ? "Hãy chạy lại supabase/drl_branch_workflow.sql trong Supabase để cập nhật chức năng xóa chi đoàn."
      : error?.message,
  };
}

export async function renameBranch(oldName: string, nextName: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin" || !nextName || isSpecialStaffGroup(nextName)) {
    return { error: "Tên chi đoàn không hợp lệ hoặc bạn không có quyền sửa." };
  }
  const { error } = await staffDatabase().rpc("rename_drl_branch", { p_old: oldName, p_new: nextName });
  return error ? { error: error.message } : { error: undefined };
}
type MemberProfile = {
  full_name: string; student_class: string; birth_place: string; union_date: string;
  party_date: string; so_doan: string; chua_ket_nap_doan: boolean;
};

type NewMember = MemberProfile & { mssv: string; email: string; password: string; birth_date?: string };

export async function upsertBranchMembers(members: NewMember[]) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  if ((await currentStaff())?.role !== "super_admin") return { error: "Bạn không có quyền sửa danh sách đoàn viên." };
  return staffDatabase().from("students").upsert(members, { onConflict: "mssv" });
}

export async function replaceBranchMembers(branch: string, members: NewMember[]) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  if ((await currentStaff())?.role !== "super_admin") return { error: "Bạn không có quyền thay danh sách đoàn viên." };
  return staffDatabase().rpc("replace_branch_members", { p_class: branch, p_members: members });
}

export async function listFacultyMembers() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin" && user?.role !== "faculty_reviewer") {
    return { error: "Bạn không có quyền xem danh sách đoàn viên." };
  }

  const db = staffDatabase();
  const { data: classData, error: classError } = await db.from("site_settings").select("value").like("key", "class:%");
  if (classError) return { error: classError.message };

  const members = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await db.from("students")
      .select("mssv,full_name,student_class,birth_place,union_date,party_date,so_doan,chua_ket_nap_doan")
      .order("mssv").range(offset, offset + pageSize - 1);
    if (error) return { error: error.message };
    members.push(...data);
    if (data.length < pageSize) break;
  }
  const branches = [...new Set([...classData.map((row) => row.value), ...members.map((member) => member.student_class)]
    .map((branch) => String(branch ?? "").trim()).filter((branch) => branch && !isSpecialStaffGroup(branch)))]
    .sort((a, b) => a.localeCompare(b, "vi"));
  return { data: { members, branches } };
}

async function facultyBranchExists(db: ReturnType<typeof staffDatabase>, branch: string) {
  const [registered, roster] = await Promise.all([
    db.from("site_settings").select("key").eq("key", "class:" + branch.toLocaleLowerCase("vi")).limit(1),
    db.from("students").select("mssv").eq("student_class", branch).limit(1),
  ]);
  return Boolean(registered.data?.length || roster.data?.length);
}

function memberProfileValues(profile: MemberProfile) {
  return {
    full_name: profile.full_name.trim(),
    student_class: profile.student_class.trim(),
    birth_place: profile.birth_place,
    union_date: profile.union_date,
    party_date: profile.party_date,
    so_doan: profile.so_doan,
    chua_ket_nap_doan: profile.chua_ket_nap_doan,
  };
}

export async function addFacultyMember(mssv: string, profile: MemberProfile) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin" && user?.role !== "faculty_reviewer") {
    return { error: "Bạn không có quyền thêm đoàn viên." };
  }
  const id = mssv.trim().toUpperCase();
  const values = memberProfileValues(profile);
  if (id.length < 4 || !values.full_name || !values.student_class || isSpecialStaffGroup(values.student_class)) {
    return { error: "Vui lòng nhập mã sinh viên, họ tên và chi đoàn hợp lệ." };
  }

  const db = staffDatabase();
  if (!await facultyBranchExists(db, values.student_class)) return { error: "Không tìm thấy chi đoàn đã chọn." };
  const { error } = await db.from("students").insert({
    ...values,
    mssv: id,
    email: generateCtuetEmail(values.full_name, id),
    password: id.slice(-3),
  });
  return { error: error?.code === "23505" ? "Mã sinh viên đã tồn tại." : error?.message };
}

export async function updateBranchMember(mssv: string, profile: MemberProfile) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin" && user?.role !== "faculty_reviewer") {
    return { error: "Bạn không có quyền sửa đoàn viên." };
  }
  const values = memberProfileValues(profile);
  if (!values.full_name || !values.student_class || isSpecialStaffGroup(values.student_class)) {
    return { error: "Vui lòng nhập họ tên và chọn chi đoàn hợp lệ." };
  }
  const db = staffDatabase();
  if (user.role === "faculty_reviewer" && !await facultyBranchExists(db, values.student_class)) {
    return { error: "Không tìm thấy chi đoàn đã chọn." };
  }
  return db.from("students").update(values).eq("mssv", mssv);
}

export async function deleteBranchMember(mssv: string, preserveHistory = false) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return missingDatabase;
  const user = await currentStaff();
  if (user?.role !== "super_admin" && user?.role !== "faculty_reviewer") {
    return { error: "Bạn không có quyền xóa đoàn viên." };
  }
  const db = staffDatabase();
  if (preserveHistory || user.role === "faculty_reviewer") {
    return db.rpc("delete_drl_branch_member", { p_mssv: mssv });
  }
  return db.from("students").delete().eq("mssv", mssv);
}
