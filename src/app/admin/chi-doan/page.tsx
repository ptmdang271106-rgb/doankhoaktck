"use client";

import BranchOfficers from "../BranchOfficers";
import { exportBranchScores, useBranchReviews } from "../BranchReviews";
import CriterionNote from "@/components/CriterionNote";
import { changeBranchReview, getBranchNotes, getOwnSubmissionLock, getStaffIdentity, setSubmissionLock, updateBranchProof } from "../branch-actions";
import { branchRanks, branchReviewDuration, pickCurrentSemester, semesterBoundary, semesterCloseTime, type BranchRank } from "@/lib/branch-workflow";
import { endImageSession } from "@/app/dang-nhap/actions";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { CriterionEvidence } from "../StudentProofReview";
import { searchStudents } from "@/lib/student-search";
import { DRLStatusBadge, getDRLStatus, getDRLWorkflowStatus } from "@/components/DRLStatusBadge";
import { criterionCode, DRL_ITEMS_BY_ID, DRL_SECTIONS_FULL, getDrlBranchScores, getDrlSectionScore, getDrlTotalScore } from "@/lib/drl-criteria";
import { criterionProofPoints, criterionScore, groupProofsByCriterion, readExtraPoints } from "@/lib/drl-proof-scores";
import { getDRLScoreSummary, readDrlScore } from "@/lib/drl-status";
import { getEventQr } from "@/lib/event-qr";
import CriterionReview from "./CriterionReview";
import BranchNoteDialog from "./BranchNoteDialog";
import CriterionScoreInput from "./CriterionScoreInput";
import { confirmLatestGrade, gradeVersion } from "./grade-sync";
import StaffWorkspace, { WorkspaceStats, type StaffNavItem } from "../StaffWorkspace";

const itemIdsByCode = new Map(DRL_SECTIONS_FULL.flatMap((section) =>
  section.items.map((item) => [criterionCode(item.id), item.id] as const)
));

function formatAttendanceDateTime(value: unknown) {
  const date = new Date(String(value || ""));
  return Number.isNaN(date.getTime()) ? String(value || "—") : date.toLocaleString("vi-VN");
}

function getAttendanceWindowStatus(event: any, now = Date.now()) {
  if (!event) return { label: "Chưa chọn", className: "bg-slate-100 text-slate-600" };
  const startsAt = new Date(String(event.time || "")).getTime();
  const endsAt = new Date(String(event.deadline || "")).getTime();
  if (Number.isFinite(startsAt) && now < startsAt) return { label: "Chưa mở", className: "bg-amber-100 text-amber-700" };
  if (Number.isFinite(endsAt) && now > endsAt) return { label: "Đã kết thúc", className: "bg-slate-200 text-slate-600" };
  return { label: "Đang mở", className: "bg-emerald-100 text-emerald-700" };
}

async function createUniqueAttendanceCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const random = crypto.getRandomValues(new Uint32Array(1))[0];
    const code = String(100000 + (random % 900000));
    const { data, error } = await supabase.from("events").select("id").eq("id", code).maybeSingle();
    if (error) throw error;
    if (!data) return code;
  }
  throw new Error("Không tạo được mã điểm danh duy nhất. Vui lòng thử lại.");
}

export default function ChiDoanDashboard() {
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<"attendance" | "review" | "members" | "officers">("review");
  const [currentOfficer, setCurrentOfficer] = useState<any>(null);
  const [studentsInClass, setStudentsInClass] = useState<any[]>([]);
  const [semesters, setSemesters] = useState<any[]>([]);
  const [reviewSemester, setReviewSemester] = useState("");
  const [reviewMode, setReviewMode] = useState<"criteria" | "student">("criteria");
  const [criterionEdits, setCriterionEdits] = useState(false);
  const [savingCriteria, setSavingCriteria] = useState(false);
  const [reviewStatusFilter, setReviewStatusFilter] = useState("Tất cả");
  const [reviewSearch, setReviewSearch] = useState("");
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [studentProofs, setStudentProofs] = useState<any[]>([]);
  const [studentSubmission, setStudentSubmission] = useState<any>(null);
  const [officerScores, setOfficerScores] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<{ notes: Record<string, string>; version: number }>({ notes: {}, version: 0 });
  const [noteStudent, setNoteStudent] = useState<any>(null);
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const [submissionLock, setSubmissionLockState] = useState<{
    studentLocked: boolean; officerLocked: boolean;
    studentLockedByFaculty: boolean; officerLockedByFaculty: boolean;
  }>({ studentLocked: false, officerLocked: false, studentLockedByFaculty: false, officerLockedByFaculty: false });
  const [lockBusy, setLockBusy] = useState(false);

  useEffect(() => {
    if (!currentOfficer?.studentClass || !reviewSemester) return;
    let active = true;
    const refreshLock = () => {
      getOwnSubmissionLock(reviewSemester)
        .then((result) => { if (active && "data" in result && result.data) setSubmissionLockState(result.data); })
        .catch(() => undefined);
    };
    refreshLock();
    const timer = window.setInterval(refreshLock, 10000);
    window.addEventListener("focus", refreshLock);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshLock);
    };
  }, [reviewSemester, currentOfficer?.studentClass]);
  const [rejectedCriteria, setRejectedCriteria] = useState<Record<string, boolean>>({});
  const [submissionsMap, setSubmissionsMap] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const reviewRequest = useRef(0);
  const submissionsRequest = useRef(0);
  const reviewListHeading = useRef<HTMLHeadingElement>(null);
  const reviewSheetHeading = useRef<HTMLHeadingElement>(null);
  const reviewNextButton = useRef<HTMLButtonElement>(null);
  const attendanceMssvRef = useRef<Set<string>>(new Set());
  const [branchEvents, setBranchEvents] = useState<any[]>([]);
  const [selectedAttendanceEvent, setSelectedAttendanceEvent] = useState<any>(null);
  const [attendanceProofs, setAttendanceProofs] = useState<any[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [creatingAttendanceEvent, setCreatingAttendanceEvent] = useState(false);
  const [attendanceTitle, setAttendanceTitle] = useState("");
  const [attendanceStartTime, setAttendanceStartTime] = useState("");
  const [attendanceEndTime, setAttendanceEndTime] = useState("");
  const [attendanceLocation, setAttendanceLocation] = useState("Phòng học của Chi đoàn");
  const [attendancePoints, setAttendancePoints] = useState(0);
  const [attendanceQr, setAttendanceQr] = useState<any>(null);
  const [attendanceRealtimeStatus, setAttendanceRealtimeStatus] = useState("CONNECTING");
  const [attendanceNow, setAttendanceNow] = useState(Date.now());
  const [realtimeCheckinNotice, setRealtimeCheckinNotice] = useState<any>(null);
  const [attendanceEventToDelete, setAttendanceEventToDelete] = useState<any>(null);
  const [deletingAttendanceEvent, setDeletingAttendanceEvent] = useState(false);

  const [reviewRefresh, setReviewRefresh] = useState(0);
  const [savingReview, setSavingReview] = useState(false);
  const [workflowError, setWorkflowError] = useState("");
  const [exportingScores, setExportingScores] = useState(false);
  const [scoreSaveError, setScoreSaveError] = useState("");
  const [scoreSaveSuccess, setScoreSaveSuccess] = useState(false);
  const branchReviews = useBranchReviews(currentOfficer ? reviewSemester : "", reviewRefresh);
  const branchReview = branchReviews?.data?.[0];
  const semester = semesters.find((row) => row.id === reviewSemester);
  const startsAt = semester ? semesterBoundary(semester.start_date) : Infinity;
  const closedAt = semester ? semesterCloseTime(semester) : Infinity;
  const gradingEnds = closedAt + branchReviewDuration;
  const approvedCount = branchReview?.approved_mssvs?.length ?? 0;
  // BTV controls whether a sent branch review may be submitted again.
  const resendAvailable = Boolean(branchReview && !submissionLock.officerLocked);
  const studentLockByBtv = submissionLock.studentLockedByFaculty;
  const officerLockByBtv = submissionLock.officerLockedByFaculty;
  const fmt = (time: number) => new Date(time).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  const canGrade = attendanceNow >= startsAt && attendanceNow < gradingEnds && !submissionLock.officerLocked
    && (!branchReview || resendAvailable);
  const selectedEntry = selectedStudent ? submissionsMap[`${selectedStudent.mssv}_${reviewSemester}`] ?? studentSubmission : null;
  const selectedScores = getDRLScoreSummary(selectedEntry, Boolean(branchReview?.approved_at));
  const studentProofsByCriterion = groupProofsByCriterion(studentProofs, itemIdsByCode);
  const studentProofPoints = criterionProofPoints(studentProofs, itemIdsByCode);
  const rejectedIds = Object.keys(rejectedCriteria).filter((itemId) => rejectedCriteria[itemId]);

  function readRejectedCriteria(details: unknown) {
    const rejected = (details as { __rejected?: unknown } | null | undefined)?.__rejected;
    return Array.isArray(rejected)
      ? Object.fromEntries(rejected.filter((itemId): itemId is string => typeof itemId === "string").map((itemId) => [itemId, true]))
      : {};
  }

  const gradeUnavailable = branchReview && !resendAvailable
    ? "BTV Đoàn khoa đã khóa cổng chấm và gửi lại bảng điểm của chi đoàn."
    : submissionLock.officerLocked ? "BTV Đoàn khoa đã khóa chức năng chấm và gửi bảng điểm của chi đoàn."
    : attendanceNow < startsAt ? "Học kỳ chưa bắt đầu."
    : !canGrade ? "Đã hết 48 giờ dành cho chi đoàn chấm điểm."
    : selectedScores.status === "Chưa nộp" ? "Đoàn viên chưa nộp phiếu ở học kỳ này."
    : selectedScores.status === "Đã duyệt" ? "Phiếu này đã được duyệt."
    : "";

  async function toggleStudentLock() {
    if (!currentOfficer?.studentClass || lockBusy || studentLockByBtv) return;
    setLockBusy(true);
    setWorkflowError("");
    try {
      const response = await setSubmissionLock({
        semester: reviewSemester, branch: currentOfficer.studentClass,
        studentLocked: !submissionLock.studentLocked,
      });
      if (response.error) setWorkflowError(response.error);
      else if (response.data) setSubmissionLockState(response.data);
    } catch {
      setWorkflowError("Chưa thay đổi được trạng thái khóa nộp. Hãy thử lại.");
    } finally {
      setLockBusy(false);
    }
  }

  async function sendReview() {
    if (sendUnavailable || savingReview || savingCriteria) return;
    const resend = Boolean(branchReview);
    if (!confirm(resend
      ? "Học kỳ đã hết hạn. Gửi lại bảng điểm mới nhất lên BTV Đoàn khoa để duyệt lại?"
      : "Gửi bảng điểm toàn bộ đoàn viên lên BTV Đoàn khoa? Đoàn viên chưa nộp được ghi 0 điểm. Cổng nộp của chi đoàn sẽ khóa ngay.")) return;
    setSavingReview(true);
    setWorkflowError("");
    try {
      const { error } = await changeBranchReview({ semester: reviewSemester, action: resend ? "resend" : "send" });
      if (error) setWorkflowError(error);
      else setReviewRefresh((value) => value + 1);
    } catch (err) {
      setWorkflowError(err instanceof Error ? err.message : "Không gửi được bảng điểm.");
    } finally {
      setSavingReview(false);
    }
  }

  const loadClassData = async (officer: any) => {
    setLoading(true);
    try {
      const assignedClass = officer?.studentClass?.trim() || "";

      // Load students
      let studentQuery = supabase.from("students").select("mssv,full_name,student_class,email").order("full_name", { ascending: true });
      if (officer?.role !== "super_admin" && assignedClass) {
        studentQuery = studentQuery.eq("student_class", assignedClass);
      }
      const { data: stData, error: stError } = await studentQuery;
      if (stError) console.error("Load students error:", stError.message);
      if (stData) setStudentsInClass(stData);

      if (assignedClass) {
        const { data: eventData, error: eventError } = await supabase
          .from("events")
          .select("*")
          .eq("category", `Điểm danh Chi đoàn:${assignedClass}`)
          .order("created_at", { ascending: false });
        if (eventError) console.error("Load branch attendance events error:", eventError.message);
        const ownEvents = eventData || [];
        setBranchEvents(ownEvents);
        if (ownEvents.length) {
          const firstEvent = ownEvents[0];
          setSelectedAttendanceEvent(firstEvent);
          const { data: proofData } = await supabase
            .from("proofs")
            .select("mssv,full_name,created_at,source")
            .eq("source", `Điểm danh Chi đoàn:${firstEvent.id}`)
            .order("created_at", { ascending: true });
          const loadedProofs = proofData || [];
          attendanceMssvRef.current = new Set(loadedProofs.map((proof: any) => String(proof.mssv || "").toUpperCase()));
          setAttendanceProofs(loadedProofs);
        } else {
          setSelectedAttendanceEvent(null);
          attendanceMssvRef.current.clear();
          setAttendanceProofs([]);
        }
      }

      // Load semesters
      const { data: semData } = await supabase
        .from("drl_semesters")
        .select("*")
        .order("created_at", { ascending: false });
      if (semData) {
        setSemesters(semData);
        setReviewSemester((prev) => semData.some((row) => row.id === prev) ? prev : pickCurrentSemester(semData)?.id || "");
      }

    } catch (e) {
      console.error("loadClassData error:", e);
    }
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    getStaffIdentity().then(({ user, error }) => {
      if (!active) return;
      if (error) return setWorkflowError(error);
      if (!user) return router.replace("/dang-nhap?redirect=/admin/chi-doan");
      if (user.role === "super_admin") return router.replace("/admin");
      if (user.role === "faculty_reviewer") return router.replace("/admin/btv");
      setCurrentOfficer(user);
      void loadClassData(user);
    }).catch((err: Error) => { if (active) setWorkflowError(err.message); });
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    const timer = window.setInterval(() => setAttendanceNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!currentOfficer) return;
    const timer = window.setInterval(async () => {
      const { data } = await supabase.from("drl_semesters").select("*").order("created_at", { ascending: false });
      if (data) {
        setSemesters(data);
        setReviewSemester((current) => data.some((row) => row.id === current) ? current : pickCurrentSemester(data)?.id || "");
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [currentOfficer]);

  useEffect(() => {
    if (!realtimeCheckinNotice) return;
    const timer = window.setTimeout(() => setRealtimeCheckinNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [realtimeCheckinNotice]);

  useEffect(() => {
    const eventId = String(selectedAttendanceEvent?.id || "");
    if (!eventId) {
      setAttendanceRealtimeStatus("CLOSED");
      return;
    }

    const expectedSource = `Điểm danh Chi đoàn:${eventId}`;
    setAttendanceRealtimeStatus("CONNECTING");
    const addRealtimeProof = (proof: any) => {
      if (String(proof?.source || "") !== expectedSource) return;
      const mssv = String(proof.mssv || "").toUpperCase();
      if (!mssv || attendanceMssvRef.current.has(mssv)) return;
      attendanceMssvRef.current.add(mssv);
      setAttendanceProofs((current) => [...current, proof]);
      setRealtimeCheckinNotice({
        mssv,
        fullName: String(proof.full_name || "Sinh viên"),
        createdAt: proof.created_at || new Date().toISOString(),
      });
    };
    const channel = supabase
      .channel(`branch-attendance-${eventId}`)
      .on(
        "broadcast",
        { event: "student-checked-in" },
        (message) => addRealtimeProof(message.payload),
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "proofs" },
        (payload) => addRealtimeProof(payload.new),
      )
      .subscribe((status) => setAttendanceRealtimeStatus(status));

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [selectedAttendanceEvent?.id]);

  const loadAttendanceForEvent = async (event: any) => {
    setSelectedAttendanceEvent(event);
    setAttendanceLoading(true);
    const { data, error } = await supabase
      .from("proofs")
      .select("mssv,full_name,created_at,source")
      .eq("source", `Điểm danh Chi đoàn:${event.id}`)
      .order("created_at", { ascending: true });
    if (error) alert("Không tải được dữ liệu điểm danh: " + error.message);
    const loadedProofs = data || [];
    attendanceMssvRef.current = new Set(loadedProofs.map((proof: any) => String(proof.mssv || "").toUpperCase()));
    setAttendanceProofs(loadedProofs);
    setAttendanceLoading(false);
  };

  const createBranchAttendanceEvent = async (event: React.FormEvent) => {
    event.preventDefault();
    const assignedClass = String(currentOfficer?.studentClass || "").trim();
    if (!assignedClass) return alert("Tài khoản cán bộ chưa được phân công lớp quản lý.");
    if (!attendanceTitle.trim() || !attendanceStartTime.trim() || !attendanceEndTime.trim()) {
      return alert("Vui lòng nhập tên, thời gian bắt đầu và thời gian kết thúc điểm danh.");
    }
    const startsAt = new Date(attendanceStartTime).getTime();
    const endsAt = new Date(attendanceEndTime).getTime();
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
      return alert("Thời gian kết thúc phải sau thời gian bắt đầu.");
    }

    setCreatingAttendanceEvent(true);
    let newEvent: any;
    try {
      const attendanceCode = await createUniqueAttendanceCode();
      newEvent = {
        id: attendanceCode,
        title: attendanceTitle.trim(),
        category: `Điểm danh Chi đoàn:${assignedClass}`,
        category_code: "III.2",
        category_label: "III.2 Sinh hoạt Chi đoàn / Chi hội",
        points: Number(attendancePoints) || 0,
        time: attendanceStartTime.trim(),
        location: attendanceLocation.trim() || "Phòng học của Chi đoàn",
        deadline: attendanceEndTime.trim(),
        description: `Điểm danh riêng cho Chi đoàn ${assignedClass}. Mã điểm danh: ${attendanceCode}`,
        lat: 10.0469,
        lng: 105.7681,
        gps_radius: "none",
      };
      const { error } = await supabase.from("events").insert([newEvent]);
      if (error) throw error;
    } catch (error) {
      setCreatingAttendanceEvent(false);
      return alert("Không tạo được buổi điểm danh: " + (error instanceof Error ? error.message : "Lỗi không xác định"));
    }
    setCreatingAttendanceEvent(false);

    const updatedEvents = [newEvent, ...branchEvents];
    setBranchEvents(updatedEvents);
    setAttendanceTitle("");
    setAttendanceStartTime("");
    setAttendanceEndTime("");
    attendanceMssvRef.current.clear();
    setAttendanceProofs([]);
    setSelectedAttendanceEvent(newEvent);
    alert(`Đã tạo điểm danh cho lớp ${assignedClass}. Mã điểm danh: ${newEvent.id}`);
  };

  const showAttendanceQr = async (event: any) => {
    const result = await getEventQr(String(event.id));
    if ("error" in result) return alert(result.error);
    setAttendanceQr({ ...event, qrUrl: result.url });
  };

  const deleteBranchAttendanceEvent = async () => {
    const eventToDelete = attendanceEventToDelete;
    if (!eventToDelete || deletingAttendanceEvent) return;

    setDeletingAttendanceEvent(true);
    const eventId = String(eventToDelete.id);
    const source = `Điểm danh Chi đoàn:${eventId}`;
    const { error: eventError } = await supabase.from("events").delete().eq("id", eventId);
    if (eventError) {
      setDeletingAttendanceEvent(false);
      return alert("Không xóa được đợt điểm danh: " + eventError.message);
    }

    const { error: proofsError } = await supabase.from("proofs").delete().eq("source", source);
    const remainingEvents = branchEvents.filter((item) => String(item.id) !== eventId);
    setBranchEvents(remainingEvents);
    setAttendanceEventToDelete(null);
    setAttendanceQr((current: any) => String(current?.id || "") === eventId ? null : current);
    attendanceMssvRef.current.clear();
    setAttendanceProofs([]);

    if (remainingEvents.length) {
      await loadAttendanceForEvent(remainingEvents[0]);
    } else {
      setSelectedAttendanceEvent(null);
    }
    setDeletingAttendanceEvent(false);

    if (proofsError) {
      alert(`Đã xóa đợt điểm danh nhưng chưa xóa hết dữ liệu sinh viên: ${proofsError.message}`);
    }
  };

  const attendanceByMssv = new Map(attendanceProofs.map((proof) => [String(proof.mssv).toUpperCase(), proof]));
  const attendanceRows = studentsInClass.map((student) => {
    const proof = attendanceByMssv.get(String(student.mssv).toUpperCase());
    return {
      mssv: student.mssv,
      fullName: student.full_name,
      studentClass: student.student_class,
      attended: Boolean(proof),
      checkedAt: proof?.created_at || "",
    };
  });
  const attendedCount = attendanceRows.filter((row) => row.attended).length;
  const absentCount = attendanceRows.length - attendedCount;
  const attendanceWindowStatus = getAttendanceWindowStatus(selectedAttendanceEvent, attendanceNow);
  const recentAttendanceRows = attendanceRows
    .filter((row) => row.attended)
    .sort((left, right) => new Date(right.checkedAt).getTime() - new Date(left.checkedAt).getTime())
    .slice(0, 8);

  const exportAttendance = async (mode: "attended" | "absent" | "all") => {
    if (!selectedAttendanceEvent) return alert("Vui lòng chọn một buổi điểm danh.");
    const selectedRows = attendanceRows.filter((row) => mode === "all" || (mode === "attended" ? row.attended : !row.attended));
    const XLSX = await import("xlsx");
    const title = mode === "attended" ? "DANH SÁCH ĐÃ ĐIỂM DANH" : mode === "absent" ? "DANH SÁCH CHƯA ĐIỂM DANH" : "DANH SÁCH ĐIỂM DANH TỔNG HỢP";
    const values = [
      [title],
      [`Sự kiện: ${selectedAttendanceEvent.title}`],
      [`Mã điểm danh: ${selectedAttendanceEvent.id}`, `Lớp: ${currentOfficer?.studentClass || ""}`, `Tổng: ${selectedRows.length}`],
      [`Bắt đầu: ${formatAttendanceDateTime(selectedAttendanceEvent.time)}`, `Kết thúc: ${formatAttendanceDateTime(selectedAttendanceEvent.deadline)}`],
      ["STT", "MSSV", "Họ và tên", "Lớp", "Trạng thái", "Thời gian điểm danh"],
      ...selectedRows.map((row, index) => [
        index + 1,
        row.mssv,
        row.fullName,
        row.studentClass,
        row.attended ? "Đã điểm danh" : "Chưa điểm danh",
        row.checkedAt ? new Date(row.checkedAt).toLocaleString("vi-VN") : "",
      ]),
    ];
    const sheet = XLSX.utils.aoa_to_sheet(values);
    sheet["!cols"] = [{ wch: 6 }, { wch: 18 }, { wch: 32 }, { wch: 28 }, { wch: 18 }, { wch: 24 }];
    sheet["!autofilter"] = { ref: `A5:F${Math.max(5, values.length)}` };
    sheet["!merges"] = [XLSX.utils.decode_range("A1:F1"), XLSX.utils.decode_range("A2:F2")];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Điểm danh");
    const safeName = String(selectedAttendanceEvent.title).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "diem-danh";
    XLSX.writeFile(workbook, `${safeName}-${mode}.xlsx`);
  };

  useEffect(() => {
    if (!studentsInClass.length || !reviewSemester) return;
    let active = true;
    async function loadSubmissions() {
      const request = ++submissionsRequest.current;
      const { data, error } = await supabase.from("drl_submissions")
        .select("mssv,semester_id,status,final_score,self_score,branch_score,submitted_at,submission_revision,branch_scores_detail")
        .eq("semester_id", reviewSemester).in("mssv", studentsInClass.map((student) => student.mssv));
      if (!active || request !== submissionsRequest.current) return;
      if (error) setWorkflowError(error.message);
      else setSubmissionsMap((previous) => ({
        ...previous,
        ...Object.fromEntries(data.map((row) => [`${row.mssv}_${row.semester_id}`, row])),
      }));
    }
    void loadSubmissions();
    const timer = window.setInterval(loadSubmissions, 30000);
    window.addEventListener("focus", loadSubmissions);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", loadSubmissions); };
  }, [studentsInClass, reviewSemester, reviewRefresh, approvedCount, branchReview?.approved_at]);

  const getStudentSub = (mssv: string) => {
    return submissionsMap[`${mssv}_${reviewSemester}`];
  };

  const chuaNopCount = studentsInClass.filter(st => getDRLStatus(getStudentSub(st.mssv)) === "Chưa nộp").length;
  const daNopCount = studentsInClass.filter(st => getDRLStatus(getStudentSub(st.mssv)) === "Đã nộp").length;
  const daDuyetCount = studentsInClass.filter(st => getDRLStatus(getStudentSub(st.mssv)) === "Đã duyệt").length;
  const ungraded = studentsInClass.filter(st => {
    const submission = getStudentSub(st.mssv);
    return getDRLStatus(submission) === "Đã nộp" && submission?.branch_score == null;
  });
  const gradedCount = daNopCount - ungraded.length;

  const sendUnavailable = officerLockByBtv ? "BTV Đoàn khoa đã khóa cổng cán bộ chi đoàn nộp lên BTV."
    : submissionLock.officerLocked ? "BTV Đoàn khoa đã khóa chức năng chấm và gửi bảng điểm của chi đoàn."
    : currentOfficer?.branchRank !== "secretary" ? "Chỉ tài khoản Bí thư được gửi bảng điểm."
    : attendanceNow < startsAt ? "Học kỳ chưa bắt đầu."
    : !branchReviews?.data ? "Đang kiểm tra bảng điểm."
    : studentsInClass.length === 0 ? "Chi đoàn chưa có đoàn viên để gửi bảng điểm."
    : branchReview && !resendAvailable ? "BTV Đoàn khoa đã khóa cổng gửi lại bảng điểm của chi đoàn."
    : branchReview ? ""
    : criterionEdits ? "Hãy lưu các điểm đã chỉnh theo tiêu chí trước khi gửi."
    : ungraded.length ? `Còn ${ungraded.length} phiếu cần chấm và lưu trước khi gửi. ${ungraded.slice(0, 3).map(st => st.mssv).join(", ")}${ungraded.length > 3 ? "…" : ""}`
    : "";

  // Keep the filter labels aligned with the counters: a branch score remains
  // "Chi đoàn đã chấm" after the roster is sent; only an actual BTV approval
  // changes the published status.
  const reviewStatus = (submission: any) => getDRLWorkflowStatus(submission, Boolean(branchReview?.approved_at));
  const statusFilteredStudents = studentsInClass.filter((student) =>
    reviewStatusFilter === "Tất cả" || reviewStatus(getStudentSub(student.mssv)) === reviewStatusFilter
  );
  // Keep the saved class-grade count visible even after the roster was sent to
  // BTV; sending must not make already graded students look ungraded.
  const savedGradeCount = studentsInClass.filter((student) => {
    const submission = getStudentSub(student.mssv);
    return getDRLStatus(submission) === "Đã nộp" && submission?.branch_score != null;
  }).length;

  const matchingStudents = searchStudents(statusFilteredStudents, reviewSearch);

  const changeReviewView = (mode: typeof reviewMode, nextSemester = reviewSemester) => {
    if (savingCriteria || savingReview || (mode === reviewMode && nextSemester === reviewSemester)) return;
    if (criterionEdits && !window.confirm("Bỏ các điểm chỉnh theo tiêu chí chưa lưu?")) return;
    reviewRequest.current++;
    setSelectedStudent(null);
    setRejectedCriteria({});
    setWorkflowError("");
    setCriterionEdits(false);
    setReviewMode(mode);
    setReviewSemester(nextSemester);
  };

  const focusMobileReviewElement = (target: { current: HTMLElement | null }) => {
    if (!window.matchMedia("(max-width: 1023px)").matches) return;
    window.requestAnimationFrame(() => {
      target.current?.focus({ preventScroll: true });
      target.current?.scrollIntoView({ block: "nearest" });
    });
  };

  const handleBackToReviewList = () => {
    reviewRequest.current++;
    setSelectedStudent(null);
    focusMobileReviewElement(reviewListHeading);
  };

  const handleSelectStudent = async (st: any) => {
    if (
      currentOfficer?.role !== "super_admin" &&
      st.student_class?.trim() !== currentOfficer?.studentClass?.trim()
    ) {
      alert("Bạn chỉ được xem và chấm điểm cho sinh viên thuộc lớp mình quản lý!");
      return;
    }
    const request = ++reviewRequest.current;
    setSelectedStudent(null);
    setScoreSaveError("");
    setScoreSaveSuccess(false);
    try {
      const { data: proofs } = await supabase
        .from("proofs")
        .select("*")
        .eq("mssv", st.mssv)
        .eq("semester_id", reviewSemester);

      const { data: sub, error } = await supabase
        .from("drl_submissions")
        .select("*")
        .eq("mssv", st.mssv)
        .eq("semester_id", reviewSemester)
        .maybeSingle();

      if (request !== reviewRequest.current) return;
      if (error) {
        setWorkflowError("Không tải được phiếu ĐRL: " + error.message);
        return;
      }
      const loadedNotes = sub ? await getBranchNotes(reviewSemester, st.mssv, sub.submitted_at) : { notes: {}, version: 0 };
      if (request !== reviewRequest.current) return;
      setFeedback(loadedNotes);
      setOpenNotes(Object.fromEntries(Object.entries(loadedNotes.notes).filter(([, text]) => Boolean(text)).map(([id]) => [id, true])));
      setSelectedStudent(st);
      const loadedProofs = proofs || [];
      setStudentProofs(loadedProofs);
      if (sub) {
        submissionsRequest.current++;
        setStudentSubmission(sub);
        setSubmissionsMap((previous) => ({ ...previous, [`${st.mssv}_${reviewSemester}`]: sub }));
        const proofPoints = criterionProofPoints(loadedProofs, itemIdsByCode);
        const savedGrade = sub.branch_scores_detail && typeof sub.branch_scores_detail === "object"
          ? readExtraPoints(sub.branch_scores_detail, proofPoints, { preserveBranchTotals: true })
          : readExtraPoints(sub.scores_detail ?? {}, proofPoints);
        setOfficerScores(getDRLStatus(sub) === "Đã nộp" ? savedGrade : {});
        setRejectedCriteria(readRejectedCriteria(sub.branch_scores_detail));
      } else {
        setStudentSubmission(null);
        setOfficerScores({});
        setRejectedCriteria({});
      }
      focusMobileReviewElement(reviewSheetHeading);
    } catch {
      if (request === reviewRequest.current) setWorkflowError("Không tải được phiếu và ghi chú. Hãy thử lại.");
    }
  };

  const handleReviewProof = async (proofId: string, approved: boolean | null) => {
    const request = reviewRequest.current;
    if (!selectedStudent || !canGrade) return;
    try {
      const { error } = await updateBranchProof({
        id: proofId, semester: reviewSemester, mssv: selectedStudent.mssv,
        approved,
      });
      if (error) return alert(error);
      if (request === reviewRequest.current) {
        setStudentProofs((proofs) => approved === null
          ? proofs.filter((proof) => proof.id !== proofId)
          : proofs.map((proof) => proof.id === proofId
            ? { ...proof, status: approved ? "Đã duyệt" : "Chờ duyệt" }
            : proof));
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Không duyệt được minh chứng.");
    }
  };

  const savedBranchDetails = selectedEntry?.branch_scores_detail ?? null;
  const combinedOfficerScores = Object.fromEntries(DRL_SECTIONS_FULL.flatMap((section) =>
    section.items.map((item) => [
      item.id,
      rejectedCriteria[item.id] ? 0 : criterionScore(item, studentProofPoints[item.id] ?? 0, officerScores[item.id] ?? 0),
    ] as const)
  ));
  const baseReviewScores = gradeUnavailable ? savedBranchDetails : getDrlBranchScores(combinedOfficerScores, studentSubmission?.scores_detail);
  const reviewScores: Record<string, number> | null = baseReviewScores
    ? Object.fromEntries(Object.entries(baseReviewScores).flatMap(([itemId, value]) => {
      const item = DRL_ITEMS_BY_ID.get(itemId);
      const score = item ? readDrlScore(value, item.allowDeduction) : null;
      return score === null ? [] : [[itemId, rejectedCriteria[itemId] ? 0 : score] as const];
    }))
    : null;
  const grandOfficerTotalScore = reviewScores ? getDrlTotalScore(reviewScores) : null;

  const handleSaveBranchScore = async () => {
    const request = reviewRequest.current;
    if (!selectedStudent || !studentSubmission || !reviewScores || grandOfficerTotalScore === null || gradeUnavailable || savingReview) return;
    setSavingReview(true);
    setScoreSaveError("");
    setScoreSaveSuccess(false);
    try {
      const { data: latest, error: readError } = await supabase.from("drl_submissions")
        .select("submission_revision,branch_score,branch_scores_detail,final_score,status")
        .eq("mssv", selectedStudent.mssv).eq("semester_id", reviewSemester).maybeSingle();
      if (request !== reviewRequest.current) return;
      if (readError || !latest) throw new Error("Không kiểm tra được phiên bản phiếu hiện tại.");
      if (latest.status !== studentSubmission.status || JSON.stringify(gradeVersion(latest)) !== JSON.stringify(gradeVersion(studentSubmission))) {
        if (window.confirm("Phiếu trên máy chủ vừa thay đổi. Dùng bản mới nhất và bỏ các chỉnh sửa chưa lưu của phiếu này để kiểm tra lại?")) {
          await handleSelectStudent(selectedStudent);
        } else {
          setScoreSaveError("Đã giữ bản đang chỉnh, chưa lưu.");
        }
        return;
      }
      if (!confirmLatestGrade(selectedStudent.full_name, latest.final_score, grandOfficerTotalScore)) return;
      const result = await changeBranchReview({
        notes: feedback.notes, noteVersion: feedback.version,
        semester: reviewSemester, action: "grade", mssv: selectedStudent.mssv, scores: reviewScores,
        expected: gradeVersion(latest),
        submissionRevision: studentSubmission.submission_revision, rejected: rejectedIds,
      });
      if (result.error) {
        if (request === reviewRequest.current) setScoreSaveError(result.error);
        return;
      }
      const savedSubmission = {
        ...studentSubmission,
        final_score: null,
        branch_score: grandOfficerTotalScore,
        branch_scores_detail: rejectedIds.length
          ? { ...reviewScores, __rejected: rejectedIds }
          : reviewScores,
      };
      submissionsRequest.current++;
      setSubmissionsMap((previous) => ({
        ...previous,
        [`${selectedStudent.mssv}_${reviewSemester}`]: savedSubmission,
      }));
      if (request === reviewRequest.current) {
        const cleanedNotes = Object.fromEntries(Object.entries(feedback.notes).flatMap(([id, text]) => text.trim() ? [[id, text.trim()]] : []));
        if ("noteVersion" in result && result.noteVersion) setFeedback({ notes: cleanedNotes, version: result.noteVersion });
        setOpenNotes((prev) => ({
          ...prev,
          ...Object.fromEntries(Object.keys(cleanedNotes).map((id) => [id, true])),
        }));
        setStudentSubmission(savedSubmission);
        setScoreSaveSuccess(true);
        focusMobileReviewElement(reviewNextButton);
      }
    } catch (err) {
      if (request === reviewRequest.current) {
        setScoreSaveError(err instanceof Error ? err.message : "Không lưu được điểm.");
      }
    } finally {
      setSavingReview(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("ctut_current_user");
    void endImageSession();
    router.push("/dang-nhap");
  };

  if (!currentOfficer) return workflowError ? <p role="alert" className="p-6 text-red-700">{workflowError}</p> : null;

  const branchNavigation: StaffNavItem<typeof activeSection>[] = [
    { id: "review", label: "Chấm điểm rèn luyện", icon: "check" },
    { id: "attendance", label: "Điểm danh chi đoàn", icon: "calendar" },
    { id: "members", label: "Danh sách đoàn viên", icon: "users", count: studentsInClass.length },
    ...(currentOfficer.branchRank !== "secretary" ? [{ id: "officers", label: "Cán bộ chi đoàn", icon: "shield" } as const] : []),
  ];

  return (
    <StaffWorkspace
      role={branchRanks[currentOfficer.branchRank as BranchRank] || "Cán bộ chi đoàn"}
      account={currentOfficer.fullName}
      scope={currentOfficer.studentClass}
      active={activeSection}
      groups={[{ label: "Chi đoàn", items: branchNavigation }]}
      onSelect={setActiveSection}
      onLogout={handleLogout}
    >
      {activeSection === "review" && (
        <WorkspaceStats items={[
          { label: "Đoàn viên", value: studentsInClass.length, icon: "users" },
          { label: "Đã nộp phiếu", value: daNopCount + daDuyetCount, icon: "file", tone: "neutral" },
          { label: branchReview ? "BTV đã duyệt" : "Chi đoàn đã chấm", value: branchReview?.approved_at ? daNopCount + daDuyetCount : branchReview ? approvedCount : gradedCount, icon: "check", tone: "amber" },
        ]} />
      )}
            {(workflowError || branchReviews?.error) && <p role="alert" className="mb-3 text-sm text-red-700">{workflowError || branchReviews?.error}</p>}
            {activeSection === "review" && semester && (
              <section className="staff-branch-status mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50 p-4 text-sm" aria-live="polite">
                <div>
                  <h2 className="font-bold text-[#004A52]">{semester.title}</h2>
                  <p>{branchReview?.approved_at ? "BTV Đoàn khoa đã duyệt bảng điểm."
                    : branchReview ? (resendAvailable ? "BTV đang mở cổng. Bí thư có thể gửi lại bảng điểm mới nhất lên BTV." : "Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa.")
                    : attendanceNow < startsAt ? "Học kỳ chưa bắt đầu."
                    : attendanceNow >= gradingEnds ? "Đã hết thời gian chấm điểm. Đang chờ Bí thư gửi bảng điểm."
                    : attendanceNow >= closedAt ? "Cổng đã khóa. Hạn chấm của chi đoàn: " + fmt(gradingEnds)
                    : "Chi đoàn có thể chấm và gửi sớm. Sinh viên vẫn có thể sửa phiếu đến hết hạn học kỳ."}</p>
                  {studentLockByBtv && <p className="mt-1 font-bold text-red-700">BTV Đoàn khoa đã khóa cổng nộp sinh viên. Nút khóa/mở của chi đoàn đã vô hiệu hóa.</p>}
                  {submissionLock.studentLocked && !studentLockByBtv && !branchReview && <p className="mt-1 font-bold text-red-700">Chi đoàn đã khóa cổng nộp: sinh viên không thể nộp phiếu hoặc thêm minh chứng.</p>}
                  {officerLockByBtv && <p className="mt-1 font-bold text-red-700">BTV Đoàn khoa đã khóa cổng cán bộ chi đoàn nộp lên BTV.</p>}
                  {submissionLock.officerLocked && !officerLockByBtv && <p className="mt-1 font-bold text-red-700">BTV Đoàn khoa đã khóa chức năng chấm và gửi bảng điểm của chi đoàn.</p>}
                  <button
                    type="button"
                    disabled={lockBusy || studentLockByBtv}
                    onClick={() => void toggleStudentLock()}
                    className="mt-2 cursor-pointer rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-500 disabled:opacity-100"
                  >
                    {studentLockByBtv ? "BTV đã khóa cổng" : lockBusy ? "Đang lưu…" : submissionLock.studentLocked ? "Mở nộp sinh viên" : "Khóa nộp sinh viên"}
                  </button>
                  {branchReview && !branchReview.approved_at && approvedCount > 0 && <p className="mt-1 text-xs">BTV đã duyệt {approvedCount} phiếu.</p>}
                  {!branchReview && attendanceNow >= startsAt && <p className="mt-1 text-xs">Đã chấm {gradedCount}/{daNopCount} phiếu đã nộp. {chuaNopCount} đoàn viên chưa nộp sẽ được ghi 0 điểm.</p>}
                </div>
                <div className="space-y-1">
                  <button type="button" disabled={savingReview || savingCriteria || Boolean(sendUnavailable)} onClick={sendReview} className="rounded-xl bg-[#007A87] px-4 py-2 text-xs font-bold text-white disabled:bg-slate-300 disabled:text-slate-600 disabled:opacity-100">{branchReview ? "Gửi lại BTV Đoàn khoa" : "Gửi điểm lên BTV Đoàn khoa"}</button>
                  {sendUnavailable && !officerLockByBtv && <p className="text-xs text-slate-600">{sendUnavailable}</p>}
                </div>
                <div className="space-y-1">
                  <button
                    type="button"
                    disabled={exportingScores || savingReview || savingCriteria}
                    onClick={async () => {
                      setWorkflowError("");
                      setExportingScores(true);
                      try {
                        await exportBranchScores(reviewSemester);
                      } catch (error) {
                        setWorkflowError(error instanceof Error ? error.message : "Không xuất được bảng điểm chi đoàn.");
                      } finally {
                        setExportingScores(false);
                      }
                    }}
                    className="rounded-xl bg-[#007A87] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {exportingScores ? "Đang xuất..." : "Xuất Excel điểm chi đoàn"}
                  </button>
                  {!branchReview?.approved_at && <p className="text-xs text-slate-600">Bảng tạm tính chỉ gồm điểm đã lưu.</p>}
                </div>
              </section>
            )}
            {activeSection === "officers" && currentOfficer.branchRank !== "secretary" && (
              <BranchOfficers key={currentOfficer.studentClass} branch={currentOfficer.studentClass} rank={currentOfficer.branchRank} />
            )}
            {activeSection === "members" && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="font-bold text-[#004A52]">Đoàn viên Chi đoàn {currentOfficer.studentClass}</h2>
                <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
                  {studentsInClass.map((student) => <li className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3" key={student.mssv}>
                    <strong className="block">{student.full_name}</strong>
                    <span className="mt-1 block font-mono text-xs text-[#007A87]">{student.mssv}</span>
                  </li>)}
                </ul>
              </section>
            )}
        {/* ĐIỂM DANH RIÊNG CHI ĐOÀN */}
        {activeSection === "attendance" && <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="mt-1 text-lg font-black text-[#004A52]">Điểm danh Chi đoàn {currentOfficer.studentClass}</h2>
              <p className="mt-1 text-xs text-slate-500">Chỉ sinh viên thuộc lớp được phân công mới có thể sử dụng mã điểm danh.</p>
            </div>
            <Link href="/diem-danh" className="self-start rounded-xl bg-[#007A87] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#00606b]">Mở trang điểm danh</Link>
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
            <form onSubmit={createBranchAttendanceEvent} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-black text-[#004A52]">Tạo buổi điểm danh mới</h3>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Tên buổi / Nội dung *</label>
                <input required value={attendanceTitle} onChange={(event) => setAttendanceTitle(event.target.value)} placeholder="VD: Sinh hoạt Chi đoàn tháng 12" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs outline-none focus:border-[#EE6425]" />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Bắt đầu điểm danh *</label>
                  <input required type="datetime-local" value={attendanceStartTime} onChange={(event) => setAttendanceStartTime(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs outline-none focus:border-[#EE6425]" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Kết thúc điểm danh *</label>
                  <input required type="datetime-local" min={attendanceStartTime || undefined} value={attendanceEndTime} onChange={(event) => setAttendanceEndTime(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs outline-none focus:border-[#EE6425]" />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_7rem]">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Địa điểm</label>
                  <input value={attendanceLocation} onChange={(event) => setAttendanceLocation(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs outline-none focus:border-[#EE6425]" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Điểm ĐRL</label>
                  <input type="number" min="0" max="10" value={attendancePoints} onChange={(event) => setAttendancePoints(Number(event.target.value))} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-[#EE6425] outline-none focus:border-[#EE6425]" />
                </div>
              </div>
              <button disabled={creatingAttendanceEvent} className="w-full rounded-xl bg-[#EE6425] py-2.5 text-xs font-black text-white shadow transition hover:bg-[#d85216] disabled:opacity-50">
                {creatingAttendanceEvent ? "Đang tạo..." : "Tạo điểm danh cho Chi đoàn"}
              </button>
            </form>

            <div className="min-w-0 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Chọn buổi điểm danh để thống kê</label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={selectedAttendanceEvent?.id || ""}
                    onChange={(event) => {
                      const selected = branchEvents.find((item) => String(item.id) === event.target.value);
                      if (selected) void loadAttendanceForEvent(selected);
                    }}
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold outline-none focus:border-[#007A87]"
                  >
                    {!branchEvents.length && <option value="">Chưa có buổi điểm danh</option>}
                    {branchEvents.map((event) => <option key={event.id} value={event.id}>{event.title} — Mã {event.id} — {formatAttendanceDateTime(event.time)}</option>)}
                  </select>
                  {selectedAttendanceEvent && (
                    <>
                      <button type="button" disabled={attendanceLoading} onClick={() => loadAttendanceForEvent(selectedAttendanceEvent)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">{attendanceLoading ? "Đang tải..." : "Làm mới"}</button>
                      <button type="button" onClick={() => showAttendanceQr(selectedAttendanceEvent)} className="rounded-xl bg-[#004A52] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#00343a]">Mã QR</button>
                      <button type="button" onClick={() => setAttendanceEventToDelete(selectedAttendanceEvent)} className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-600 transition hover:bg-red-100">Xóa đợt</button>
                    </>
                  )}
                </div>
                {selectedAttendanceEvent && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-600">Mã: <strong className="font-mono text-[#007A87]">{selectedAttendanceEvent.id}</strong></span>
                    <span className={`rounded-lg px-2.5 py-1 font-black ${attendanceWindowStatus.className}`}>{attendanceWindowStatus.label}</span>
                    <span className="text-slate-500">{formatAttendanceDateTime(selectedAttendanceEvent.time)} → {formatAttendanceDateTime(selectedAttendanceEvent.deadline)}</span>
                    <span className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-bold ${attendanceRealtimeStatus === "SUBSCRIBED" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                      <span className={`h-2 w-2 rounded-full ${attendanceRealtimeStatus === "SUBSCRIBED" ? "animate-pulse bg-emerald-500" : "bg-amber-500"}`} />
                      {attendanceRealtimeStatus === "SUBSCRIBED" ? "Realtime đang kết nối" : "Đang kết nối realtime"}
                    </span>
                  </div>
                )}
              </div>

              <WorkspaceStats items={[
                { label: "Sĩ số", value: attendanceRows.length, icon: "users", tone: "neutral" },
                { label: "Đã điểm danh", value: attendedCount, icon: "check" },
                { label: "Chưa điểm danh", value: absentCount, icon: "calendar", tone: "amber" },
              ]} />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button type="button" disabled={!selectedAttendanceEvent} onClick={() => exportAttendance("attended")} className="rounded-xl bg-[#EE6425] px-3 py-2.5 text-[11px] font-bold text-white hover:bg-[#d85216] disabled:opacity-40">Tải file đã điểm danh</button>
                <button type="button" disabled={!selectedAttendanceEvent} onClick={() => exportAttendance("absent")} className="rounded-xl bg-red-600 px-3 py-2.5 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-40">Tải file chưa điểm danh</button>
                <button type="button" disabled={!selectedAttendanceEvent} onClick={() => exportAttendance("all")} className="rounded-xl bg-[#007A87] px-3 py-2.5 text-[11px] font-bold text-white hover:bg-[#00606b] disabled:opacity-40">Tải file tổng hợp</button>
              </div>

              <div className="overflow-auto sm:max-h-96 sm:rounded-xl sm:border sm:border-slate-200">
                <table className="staff-responsive-table w-full text-left text-xs md:min-w-[440px]">
                  <thead className="sticky top-0 bg-slate-100 text-[11px] text-slate-600">
                    <tr><th className="px-3 py-2.5">MSSV</th><th className="px-3 py-2.5">Họ và tên</th><th className="px-3 py-2.5">Trạng thái</th><th className="px-3 py-2.5">Thời gian</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendanceLoading ? (
                      <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400">Đang tải thống kê...</td></tr>
                    ) : attendanceRows.map((row) => (
                      <tr key={row.mssv} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono font-bold text-[#007A87]" data-label="MSSV">{row.mssv}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-700" data-label="Họ và tên">{row.fullName}</td>
                        <td className="px-3 py-2.5" data-label="Trạng thái"><span className={`inline-block rounded-full px-2 py-1 text-xs font-bold ${row.attended ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>{row.attended ? "Đã điểm danh" : "Chưa điểm danh"}</span></td>
                        <td className="px-3 py-2.5 text-slate-600" data-label="Thời gian">{row.checkedAt ? new Date(row.checkedAt).toLocaleString("vi-VN") : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>}

        {activeSection === "review" && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap gap-2" aria-label="Cách chấm điểm">
              {(["criteria", "student"] as const).map((mode) => (
                <button type="button" key={mode} aria-pressed={reviewMode === mode}
                  disabled={savingCriteria || savingReview} onClick={() => changeReviewView(mode)}
                  className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-[#004A52] aria-pressed:bg-[#004A52] aria-pressed:text-white disabled:opacity-50"
                >
                  {mode === "criteria" ? "Theo tiêu chí" : "Theo đoàn viên"}
                </button>
              ))}
            </div>
            <select
              aria-label="Học kỳ chấm điểm rèn luyện"
              disabled={savingCriteria || savingReview}
              value={reviewSemester}
              onChange={(event) => changeReviewView(reviewMode, event.target.value)}
              className="max-w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-bold text-[#004A52]"
            >
              {semesters.length ? semesters.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)
                : <option value="">Chưa có học kỳ</option>}
            </select>
          </div>
        )}
        {reviewMode === "criteria" && reviewSemester && (
          <div hidden={activeSection !== "review"}>
            <CriterionReview key={reviewSemester} semester={reviewSemester}
              canGrade={canGrade && Boolean(branchReviews?.data) && !savingReview}
              onSaving={setSavingCriteria} onDirty={setCriterionEdits}
              onSaved={() => setReviewRefresh((value) => value + 1)}
            />
          </div>
        )}
        {activeSection === "review" && reviewMode === "student" && <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* CỘT TRÁI: DANH SÁCH SINH VIÊN LỚP */}
          <div className={`lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4 ${selectedStudent ? "hidden lg:block" : ""}`}>
            <div className="flex justify-between items-center pb-2 border-b border-slate-100 gap-2">
              <h3 ref={reviewListHeading} tabIndex={-1} className="scroll-mt-4 text-sm font-black text-[#004A52] uppercase">Danh sách sinh viên lớp</h3>
            </div>

            {/* CHỌN TRẠNG THÁI PHIẾU */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Trạng thái phiếu</label>
              <select
                value={reviewStatusFilter}
                onChange={e => { reviewRequest.current++; setSelectedStudent(null); setReviewStatusFilter(e.target.value); }}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-[#EE6425]"
              >
                <option value="Tất cả">Tất cả ({studentsInClass.length})</option>
                <option value="Chưa nộp">Chưa nộp ({chuaNopCount})</option>
                <option value="Đã nộp">Đã nộp phiếu ({ungraded.length})</option>
                <option value="Chi đoàn đã chấm">Chi đoàn đã chấm ({savedGradeCount})</option>
                <option value="BTV Đoàn khoa đã duyệt">BTV Đoàn khoa đã duyệt ({daDuyetCount})</option>
              </select>
            </div>

            {/* NÚT LỌC NHANH TRẠNG THÁI */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "Tất cả", label: "Tất cả", count: studentsInClass.length },
                { id: "Chưa nộp", label: "Chưa nộp", count: chuaNopCount },
                { id: "Đã nộp", label: "Đã nộp", count: ungraded.length },
                { id: "Chi đoàn đã chấm", label: "Chi đoàn đã chấm", count: savedGradeCount },
                { id: "BTV Đoàn khoa đã duyệt", label: "BTV Đoàn khoa đã duyệt", count: daDuyetCount },
              ].map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { reviewRequest.current++; setSelectedStudent(null); setReviewStatusFilter(item.id); }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    reviewStatusFilter === item.id
                      ? "bg-[#007A87] text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {item.label} ({item.count})
                </button>
              ))}
            </div>

            {/* TÌM KIẾM THEO TÊN HOẶC MSSV */}
            <div>
              <input
                type="search"
                aria-label="Tìm sinh viên theo tên hoặc MSSV"
                placeholder="Tìm theo họ tên hoặc MSSV..."
                value={reviewSearch}
                onChange={e => setReviewSearch(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-[#EE6425]"
              />
            </div>

            {/* DANH SÁCH SINH VIÊN */}
            {loading ? (
              <div className="text-center py-6 text-xs text-slate-400">Đang tải danh sách...</div>
            ) : (
              <div className="space-y-2 max-h-[580px] overflow-y-auto pr-1">
                {!matchingStudents.length && (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    {reviewSearch.trim() || reviewStatusFilter !== "Tất cả" ? "Không tìm thấy sinh viên phù hợp." : "Chưa có sinh viên trong danh sách này."}
                  </p>
                )}
                {matchingStudents.map(st => {
                  const sub = getStudentSub(st.mssv);
                  const stStatus = reviewStatus(sub);
                  const noteUnavailable = branchReview ? "" : attendanceNow < startsAt ? "Học kỳ chưa bắt đầu."
                    : !canGrade ? "Đã hết thời gian chấm điểm của chi đoàn."
                    : getDRLStatus(sub) !== "Đã nộp" ? "Đoàn viên chưa nộp phiếu hoặc phiếu đã được duyệt."
                    : "";
                  return (
                    <div
                      key={st.mssv}
                      className={`w-full p-3 rounded-2xl border transition text-xs flex justify-between items-center gap-2 ${
                        selectedStudent?.mssv === st.mssv
                          ? "bg-orange-50 border-[#EE6425] shadow-xs"
                          : "bg-slate-50 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectStudent(st)}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <span className="block font-bold text-slate-800 [overflow-wrap:anywhere] lg:truncate">{st.full_name}</span>
                        <span className="block text-slate-500 font-mono text-[11px] mt-0.5">{st.mssv} - {st.student_class}</span>
                      </button>
                      <DRLStatusBadge status={stStatus} size="sm" />
                      <button
                        type="button"
                        disabled={Boolean(noteUnavailable)}
                        title={noteUnavailable || `Ghi chú cho ${st.full_name}`}
                        aria-label={`Ghi chú cho ${st.full_name} (${st.mssv})`}
                        onClick={() => setNoteStudent(st)}
                        className="shrink-0 cursor-pointer rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 font-bold text-[#007A87] transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Ghi chú
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* CỘT PHẢI: CHI TIẾT DUYỆT MINH CHỨNG & BẢNG CHẤM ĐIỂM CHI TIẾT */}
          <div className={`min-w-0 lg:col-span-8 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6 ${selectedStudent ? "" : "hidden lg:block"}`}>
            {selectedStudent ? (
              <>
                <button
                  type="button"
                  onClick={handleBackToReviewList}
                  className="min-h-11 rounded-xl border border-slate-200 px-3 text-xs font-bold text-[#004A52] lg:hidden"
                >
                  ← Danh sách đoàn viên
                </button>
                <div className="space-y-3 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 ref={reviewSheetHeading} tabIndex={-1} className="scroll-mt-20 text-sm font-black text-[#004A52] uppercase">
                        Chấm điểm cho: {selectedStudent.full_name}
                      </h2>
                      <DRLStatusBadge status={selectedScores.workflowStatus} size="sm" />
                    </div>
                    <span className="text-xs text-slate-500 font-mono">{selectedStudent.mssv} | {selectedStudent.student_class}</span>
                  </div>
                  <dl className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-3">
                    <div><dt>SV tự chấm</dt><dd className="mt-1 font-black">{selectedScores.selfScore ?? "—"}</dd></div>
                    <div><dt>Chi đoàn đã lưu</dt><dd className="mt-1 font-black">{selectedScores.branchScore ?? "—"}</dd></div>
                    <div><dt>BTV duyệt chính thức</dt><dd className="mt-1 font-black text-teal-800">{selectedScores.finalScore ?? "—"}</dd></div>
                  </dl>
                </div>

                <div className="space-y-4 pt-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#004A52] uppercase">Bảng chấm điểm chi tiết (BCH Chi đoàn / Lớp chấm):</h3>
                      <p className="text-[11px] text-slate-500">Số mờ là điểm cộng từ minh chứng sinh viên đã nộp; ô nhập là điểm cộng thêm (mặc định lấy theo điểm sinh viên tự chấm). Tổng mục = điểm minh chứng + điểm nhập. Mỗi tiêu chí mặc định được duyệt; bấm "Không duyệt" để đưa tiêu chí đó về 0 điểm.</p>
                    </div>
                    {!gradeUnavailable && studentSubmission && (
                      <button
                        type="button"
                        disabled={savingReview}
                        onClick={() => {
                          setOfficerScores(readExtraPoints(studentSubmission.scores_detail ?? {}, studentProofPoints));
                          setRejectedCriteria({});
                          setScoreSaveSuccess(false);
                        }}
                        className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-[#007A87] hover:bg-teal-50 disabled:opacity-50"
                      >
                        Lấy điểm tự chấm
                      </button>
                    )}
                  </div>

                  <div className="space-y-6 lg:max-h-[500px] lg:overflow-y-auto lg:pr-2">
                    {DRL_SECTIONS_FULL.map((section) => {
                      const secScore = reviewScores && section.items.some((item) => reviewScores[item.id] !== undefined)
                        ? getDrlSectionScore(section, reviewScores) : null;
                      return (
                        <div key={section.id} className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                          <div className="bg-slate-100 p-3 sm:p-3.5 flex flex-col sm:flex-row justify-between sm:items-center gap-2 text-xs font-black text-[#004A52]">
                            <span>{section.title} (Tối đa {section.maxPoints} đ)</span>
                            <span className="bg-white px-3 py-1 rounded-xl border border-slate-200 text-[#EE6425] self-start sm:self-auto">
                              {secScore === null ? "Chưa có điểm chi đoàn theo mục" : `Lớp chấm phần này: ${secScore} / ${section.maxPoints} đ`}
                            </span>
                          </div>

                          <div className="sm:overflow-x-auto">
                            <table className="w-full text-left text-xs sm:min-w-[500px]">
                              <thead className="hidden sm:table-header-group">
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-[11px]">
                                  <th className="py-2.5 px-2 sm:px-3 sm:w-7/12">Nội dung đánh giá</th>
                                  <th className="py-2.5 px-1 sm:px-2 text-center sm:w-20">SV tự chấm</th>
                                  <th className="py-2.5 px-1 sm:px-3 text-center sm:w-28 text-[#EE6425]">Lớp chấm (đ)</th>
                                </tr>
                              </thead>
                              <tbody className="block sm:table-row-group">
                                {section.items.map((item) => {
                                  const svVal = readDrlScore(studentSubmission?.scores_detail?.[item.id], item.allowDeduction);
                                  const classVal = reviewScores?.[item.id] ?? null;
                                  const proofVal = studentProofPoints[item.id] ?? 0;
                                  const extraVal = officerScores[item.id] ?? 0;
                                  const rejected = Boolean(rejectedCriteria[item.id]);
                                  const totalVal = rejected ? 0 : criterionScore(item, proofVal, extraVal);

                                  return (
                                    <tr key={item.id} className={`grid grid-cols-2 gap-2 border-b border-slate-100 p-3 last:border-b-0 sm:table-row sm:gap-0 sm:border-0 sm:p-0 ${rejected ? "bg-red-50" : (svVal ?? 0) !== 0 || (classVal ?? 0) !== 0 ? "bg-emerald-50 hover:bg-emerald-100/70" : "hover:bg-slate-50"}`}>
                                      <td className="col-span-2 block min-w-0 text-slate-700 sm:table-cell sm:py-3 sm:px-3">
                                        <span className="font-bold block text-slate-800 leading-snug">{item.title}</span>
                                        <span className="block text-[11px] italic text-slate-500 mt-1 leading-relaxed">{item.fixedScore === undefined ? item.subtext : !gradeUnavailable ? "Điểm cố định" : ""}</span>
                                        <CriterionEvidence
                                          proofs={studentProofsByCriterion[item.id] ?? []}
                                          attached={studentSubmission?.proofs_detail?.[item.id]}
                                          canReview={canGrade && !gradeUnavailable}
                                          onToggle={(proof) => void handleReviewProof(proof.id, proof.status !== "Đã duyệt")}
                                          onRemove={(proof) => {
                                            if (confirm("Xóa minh chứng " + proof.title + "?")) void handleReviewProof(proof.id, null);
                                          }}
                                        />
                                        {!gradeUnavailable && (
                                          <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:flex-nowrap" role="group" aria-label={`Duyệt tiêu chí ${criterionCode(item.id)}`}>
                                            <span className="w-full text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:w-auto">Quyết định:</span>
                                            <button
                                              type="button"
                                              aria-pressed={!rejected}
                                              disabled={savingReview}
                                              onClick={() => {
                                                setRejectedCriteria((previous) => {
                                                  const next = { ...previous };
                                                  delete next[item.id];
                                                  return next;
                                                });
                                                setScoreSaveSuccess(false);
                                              }}
                                              className={`min-h-8 flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50 sm:flex-none sm:text-[10px] ${!rejected
                                                ? "bg-emerald-600 text-white"
                                                : "border border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"}`}
                                            >
                                              Duyệt
                                            </button>
                                            <button
                                              type="button"
                                              aria-pressed={rejected}
                                              disabled={savingReview}
                                              onClick={() => {
                                                setRejectedCriteria((previous) => ({ ...previous, [item.id]: true }));
                                                setScoreSaveSuccess(false);
                                              }}
                                              className={`min-h-8 flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50 sm:flex-none sm:text-[10px] ${rejected
                                                ? "bg-red-600 text-white"
                                                : "border border-red-300 bg-white text-red-700 hover:bg-red-50"}`}
                                            >
                                              Không duyệt
                                            </button>
                                          </div>
                                        )}
                                        {openNotes[item.id] ?? Boolean(feedback.notes[item.id]) ? <>
                                          <CriterionNote label={`Ghi chú lớp · ${criterionCode(item.id)}`} disabled={savingReview}
                                            value={feedback.notes[item.id] ?? ""} onChange={gradeUnavailable ? undefined : (text) => {
                                              setFeedback((prev) => ({ ...prev, notes: { ...prev.notes, [item.id]: text } }));
                                              setScoreSaveSuccess(false);
                                            }} />
                                          {!feedback.notes[item.id] && <button type="button" onClick={() => setOpenNotes((prev) => ({ ...prev, [item.id]: false }))} className="mt-1 cursor-pointer text-[11px] font-bold text-[#007A87] underline">Thu gọn ghi chú</button>}
                                        </> : <button type="button" disabled={Boolean(gradeUnavailable) || savingReview} title={gradeUnavailable || undefined} onClick={() => setOpenNotes((prev) => ({ ...prev, [item.id]: true }))} className="mt-2 inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-teal-200 bg-white px-2.5 text-xs font-bold text-[#007A87] transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50">
                                          Ghi chú
                                        </button>}
                                      </td>
                                      <td className="block min-w-0 rounded-xl bg-white/70 px-2.5 py-2 text-center font-mono font-bold text-slate-600 sm:table-cell sm:rounded-none sm:bg-transparent sm:py-3 sm:px-2 sm:align-top sm:pt-4">
                                        <span className="block text-[10px] font-sans font-bold uppercase tracking-wide text-slate-400 sm:hidden">SV tự chấm</span>
                                        <span>{svVal === null ? "—" : `${svVal} đ`}</span>
                                      </td>
                                      <td className="block min-w-0 rounded-xl bg-orange-50/80 px-2.5 py-2 text-center sm:table-cell sm:rounded-none sm:bg-transparent sm:py-3 sm:px-3 sm:align-top sm:pt-3">
                                        <span className="block text-[10px] font-bold uppercase tracking-wide text-[#EE6425] sm:hidden">Lớp chấm (đ)</span>
                                        <div className="flex flex-col items-start gap-1 sm:items-center">
                                          {gradeUnavailable || rejected || item.fixedScore !== undefined ? <span>{classVal === null ? "—" : `${classVal} đ`}</span> : (
                                            <>
                                              <CriterionScoreInput
                                                item={item}
                                                disabled={savingReview}
                                                label={`Điểm ${item.allowDeduction ? "cộng hoặc trừ" : "cộng thêm"} cho tiêu chí ${criterionCode(item.id)}`}
                                                placeholder={proofVal > 0 ? String(proofVal) : "0"}
                                                value={extraVal !== 0 ? extraVal : ""}
                                                onScore={(val) => {
                                                  setOfficerScores((prev) => ({ ...prev, [item.id]: val }));
                                                  setScoreSaveSuccess(false);
                                                }}
                                                className="w-14 sm:w-16 border border-slate-300 rounded-lg py-1.5 text-center font-bold text-[#EE6425] outline-none placeholder:font-semibold placeholder:text-slate-300"
                                              />
                                              {proofVal > 0 && <span className="whitespace-nowrap text-[10px] font-semibold text-teal-700">Minh chứng +{proofVal} đ</span>}
                                              {(totalVal !== 0 || extraVal !== 0) && <span className="whitespace-nowrap text-[10px] text-slate-500">Tổng {totalVal} đ</span>}
                                            </>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-4 bg-orange-50/50 p-4 rounded-2xl">
                  <div>
                    <span className="text-xs text-slate-500 block">{gradeUnavailable && selectedScores.finalScore !== null ? "ĐIỂM BTV DUYỆT CHÍNH THỨC" : "TỔNG ĐIỂM CHI ĐOÀN CHẤM"}</span>
                    <span className="text-2xl font-black text-[#EE6425]">
                      {gradeUnavailable ? selectedScores.finalScore ?? selectedScores.branchScore ?? "—" : grandOfficerTotalScore ?? "—"} / 100 điểm
                    </span>
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={handleSaveBranchScore}
                      disabled={Boolean(gradeUnavailable) || savingReview}
                      className="disabled:opacity-50 w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#004A52] hover:bg-[#00343a] text-white font-bold text-xs shadow transition uppercase tracking-wider"
                    >
                      {savingReview ? "Đang lưu..." : "Duyệt và lưu điểm"}
                    </button>
                    {gradeUnavailable && <p className="text-xs text-slate-600">{gradeUnavailable}</p>}
                    {scoreSaveError && <p role="alert" className="text-xs text-red-700">{scoreSaveError}</p>}
                  </div>
                </div>
                {scoreSaveSuccess && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                    <p role="status" className="font-bold">Đã lưu điểm chi đoàn thành công.</p>
                    <button
                      ref={reviewNextButton}
                      type="button"
                      onClick={handleBackToReviewList}
                      className="min-h-11 w-full rounded-lg bg-[#EE6425] px-4 py-2 font-bold text-white hover:bg-[#d85216] sm:w-auto"
                    >
                      Quay lại chấm tiếp
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="py-24 text-center text-xs text-slate-400">
                Vui lòng chọn một sinh viên ở danh sách bên trái để xem phiếu điểm và chấm điểm chi tiết.
              </div>
            )}
          </div>
        </div>}
      {attendanceEventToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-attendance-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingAttendanceEvent) setAttendanceEventToDelete(null);
          }}
        >
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border-2 border-[#007A87]/20 bg-white shadow-2xl">
            <div className="grid sm:grid-cols-[10rem_1fr]">
              <div className="flex flex-col items-center justify-center bg-[#007A87] px-5 py-7 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F9C846] text-[#004A52]">
                  <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16m-10 4v6m4-6v6m1-10V4H9v3m-2 0 1 14h8l1-14" />
                  </svg>
                </div>
                <span className="mt-3 text-[10px] font-black uppercase tracking-widest text-[#F9C846]">Xác nhận xóa</span>
              </div>
              <div className="p-6">
                <h2 id="delete-attendance-title" className="text-lg font-black text-[#004A52]">Xóa đợt điểm danh?</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Đợt <strong>“{attendanceEventToDelete.title}”</strong> cùng toàn bộ kết quả điểm danh của sinh viên trong đợt này sẽ bị xóa.
                </p>
                <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  Mã điểm danh: <span className="font-mono font-black">{attendanceEventToDelete.id}</span>
                </div>
                <div className="mt-6 grid grid-cols-2 gap-3">
                  <button type="button" disabled={deletingAttendanceEvent} onClick={() => setAttendanceEventToDelete(null)} className="rounded-xl border border-[#007A87]/25 px-4 py-2.5 text-sm font-bold text-[#00636D] hover:bg-teal-50 disabled:opacity-50">Hủy</button>
                  <button type="button" disabled={deletingAttendanceEvent} onClick={deleteBranchAttendanceEvent} className="rounded-xl bg-[#F9C846] px-4 py-2.5 text-sm font-black text-[#004A52] hover:bg-[#EAB52D] disabled:cursor-wait disabled:opacity-60">
                    {deletingAttendanceEvent ? "Đang xóa..." : "Xóa đợt"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {noteStudent && (
        <BranchNoteDialog
          semester={reviewSemester}
          student={noteStudent}
          locked={Boolean(branchReview && submissionLock.officerLocked)}
          onClose={() => setNoteStudent(null)}
          onSaved={(notes, version) => {
            if (selectedStudent?.mssv === noteStudent.mssv) {
              setFeedback({ notes, version });
              setScoreSaveSuccess(false);
            }
            setNoteStudent(null);
          }}
        />
      )}

      {realtimeCheckinNotice && (
        <div role="status" aria-live="polite" className="fixed right-4 top-4 z-[70] w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl sm:right-6 sm:top-6">
          <div className="flex items-center gap-3 p-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xl font-black text-emerald-700">✓</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Điểm danh realtime</p>
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              </div>
              <p className="mt-1 text-sm font-black text-[#004A52] sm:truncate">{realtimeCheckinNotice.fullName}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{realtimeCheckinNotice.mssv} • {new Date(realtimeCheckinNotice.createdAt).toLocaleTimeString("vi-VN")}</p>
            </div>
            <button type="button" onClick={() => setRealtimeCheckinNotice(null)} className="flex h-7 w-7 items-center justify-center rounded-lg text-lg text-slate-400 hover:bg-slate-100">×</button>
          </div>
        </div>
      )}

      {attendanceQr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setAttendanceQr(null); }}>
          <div className="w-full max-w-4xl rounded-3xl border-4 border-[#EE6425] bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-orange-100 px-3 py-1 text-[10px] font-black uppercase text-[#EE6425]">Điểm danh Chi đoàn</span>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-black ${attendanceRealtimeStatus === "SUBSCRIBED" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                  <span className={`h-2 w-2 rounded-full ${attendanceRealtimeStatus === "SUBSCRIBED" ? "animate-pulse bg-emerald-500" : "bg-amber-500"}`} />
                  LIVE
                </span>
              </div>
              <button type="button" onClick={() => setAttendanceQr(null)} className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-500 hover:bg-slate-200">×</button>
            </div>
            <div className="mt-4 grid gap-5 md:grid-cols-[19rem_1fr]">
              <div className="text-center">
                <h2 className="text-lg font-black text-[#004A52]">{attendanceQr.title}</h2>
                <p className="mt-1 text-xs font-semibold text-slate-500">Lớp {currentOfficer.studentClass}</p>
                <div className="mx-auto my-4 inline-block rounded-2xl bg-slate-50 p-3">
                  <img src={attendanceQr.qrUrl} alt={`QR ${attendanceQr.title}`} className="h-56 w-56 rounded-xl object-contain" />
                </div>
                <p className="text-xs font-bold text-[#007A87]">Mã điểm danh</p>
                <code className="mt-1 block text-3xl font-black tracking-[0.25em] text-[#EE6425]">{attendanceQr.id}</code>
                <p className="mt-3 text-[11px] leading-5 text-slate-500">
                  {formatAttendanceDateTime(attendanceQr.time)}<br />đến {formatAttendanceDateTime(attendanceQr.deadline)}
                </p>
              </div>

              <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-emerald-600">Danh sách trực tiếp</p>
                    <h3 className="mt-1 text-base font-black text-[#004A52]">Đã điểm danh: {attendedCount}/{attendanceRows.length}</h3>
                  </div>
                  <span className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${attendanceWindowStatus.className}`}>{attendanceWindowStatus.label}</span>
                </div>
                <div className="mt-3 max-h-[19rem] space-y-2 overflow-y-auto pr-1">
                  {!recentAttendanceRows.length ? (
                    <div className="py-12 text-center text-xs text-slate-400">Chưa có sinh viên điểm danh.</div>
                  ) : recentAttendanceRows.map((row, index) => (
                    <div key={row.mssv} className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-white p-3 shadow-sm">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-black text-emerald-700">{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-black text-slate-700 sm:truncate">{row.fullName}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-[#007A87]">{row.mssv}</p>
                      </div>
                      <time className="shrink-0 text-[10px] font-semibold text-slate-400">{new Date(row.checkedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </StaffWorkspace>
  );
}
