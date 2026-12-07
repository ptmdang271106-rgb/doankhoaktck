"use client";

import { siteImages } from "@/lib/site-images";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { studentColumns } from "@/lib/student-import";
import { searchStudents } from "@/lib/student-search";
import { generateCtuetEmail } from "@/lib/student-email";
import { ProofLinks } from "@/components/ProofLinks";
import { DRLStatusBadge, getDRLStatus, matchesDRLStatus } from "@/components/DRLStatusBadge";
import { getEventQr } from "@/lib/event-qr";
import { eventWithImages, packEventDescription } from "@/lib/event-images";
import { DRL_SECTIONS_FULL } from "@/lib/drl-criteria";
import { uploadMediaFile } from "@/lib/media-storage";
import { DEFAULT_TRUYEN_THONG_SU_KIEN_CONTENT } from "@/lib/intro-content";
import { OFFICER_SENTINELS, getOfficerAccountType, getOfficerScopeLabel, isFacultyOfficerRole, canApproveFacultyDrl, canRevokeFacultyBoard } from "@/lib/officer-roles";

const EVENT_CRITERIA_OPTIONS = [
  { code: "I.1", label: "I.1 Điểm TB học tập tích lũy thang 4", max: 5 },
  { code: "I.2", label: "I.2 Giấy chứng nhận lớp kỹ năng học tập", max: 3 },
  { code: "I.3", label: "I.3 Hội thảo / Tọa đàm cấp Khoa, Trường", max: 3 },
  { code: "I.4", label: "I.4 Cuộc thi học thuật cấp Khoa / Trường", max: 7 },
  { code: "I.5", label: "I.5 Cuộc thi học thuật ngoài Trường", max: 8 },
  { code: "I.6", label: "I.6 Báo cáo khoa học cấp Khoa", max: 8 },
  { code: "I.7", label: "I.7 Tham gia đề tài NCKH cấp Trường", max: 10 },
  { code: "I.8", label: "I.8 Viết bài báo khoa học", max: 8 },
  { code: "I.9", label: "I.9 Cuộc thi khởi nghiệp cấp Trường", max: 7 },
  { code: "I.10", label: "I.10 Cuộc thi khởi nghiệp ngoài Trường", max: 8 },
  { code: "I.11", label: "I.11 Thành viên CLB học thuật", max: 2 },
  { code: "I.12", label: "I.12 Các hoạt động học thuật khác", max: 3 },
  { code: "II.1", label: "II.1 Ý thức, thái độ trong học tập", max: 5 },
  { code: "II.2", label: "II.2 Chấp hành nội quy, quy chế Trường", max: 5 },
  { code: "II.3", label: "II.3 Chấp hành quy chế thi cử", max: 5 },
  { code: "II.4", label: "II.4 Chấp hành quy định thư viện", max: 5 },
  { code: "II.5", label: "II.5 Chấp hành quy định phòng học, xưởng", max: 5 },
  { code: "II.6", label: "II.6 Thực hiện đăng ký ngoại trú", max: 5 },
  { code: "II.7", label: "II.7 Mặc đồng phục đúng quy định", max: 5 },
  { code: "II.8", label: "II.8 Sinh hoạt lớp với CVHT", max: 5 },
  { code: "III.1", label: "III.1 Hoạt động bắt buộc do Khoa/Trường tổ chức", max: 3 },
  { code: "III.2", label: "III.2 Đại hội Chi đoàn/Chi hội, sinh hoạt Chi đoàn", max: 3 },
  { code: "III.3", label: "III.3 Báo cáo chuyên đề do Trường tổ chức", max: 4 },
  { code: "III.4", label: "III.4 Hoạt động ngoại khóa / Cuộc thi cấp CLB/Khoa/Trường", max: 7 },
  { code: "III.5", label: "III.5 Ngoại khóa / Cuộc thi từ cấp Thành phố trở lên", max: 8 },
  { code: "III.6", label: "III.6 Được kết nạp Đoàn", max: 5 },
  { code: "III.7", label: "III.7 Được kết nạp Đảng", max: 8 },
  { code: "III.8", label: "III.8 Hoạt động phong trào do Đoàn/Hội điều động", max: 4 },
  { code: "III.9", label: "III.9 Thành viên CLB, đội, nhóm Đoàn - Hội", max: 2 },
  { code: "III.10", label: "III.10 Học tập các bài lý luận chính trị", max: 4 },
  { code: "III.11", label: "III.11 Đền ơn đáp nghĩa, Thắp nến tri ân", max: 3 },
  { code: "III.12", label: "III.12 Lao động tình nguyện tại Trường", max: 3 },
  { code: "III.13", label: "III.13 Khen thưởng phong trào cá nhân", max: 7 },
  { code: "III.14", label: "III.14 Tập thể được khen thưởng phong trào", max: 1 },
  { code: "III.15", label: "III.15 Các hoạt động phong trào khác", max: 3 },
  { code: "IV.1", label: "IV.1 Chấp hành pháp luật Nhà nước", max: 10 },
  { code: "IV.2", label: "IV.2 Hành vi tốt, tinh thần sẻ chia, giúp đỡ người yếu thế", max: 5 },
  { code: "IV.3", label: "IV.3 Biểu dương, khen thưởng hoạt động xã hội ngoài trường", max: 5 },
  { code: "IV.4", label: "IV.4 Giao lưu các CLB, Đội, Nhóm trực thuộc", max: 5 },
  { code: "IV.5", label: "IV.5 Chương trình Tư vấn tuyển sinh", max: 5 },
  { code: "IV.6", label: "IV.6 Công tác hỗ trợ nhập học sinh viên mới", max: 5 },
  { code: "IV.7", label: "IV.7 Công tác khám sức khỏe sinh viên", max: 5 },
  { code: "IV.8", label: "IV.8 Công tác tổ chức Ngày hội việc làm", max: 5 },
  { code: "IV.9", label: "IV.9 Công tác tổ chức Lễ Tốt nghiệp", max: 5 },
  { code: "IV.10", label: "IV.10 Công tác kiểm tra hồ sơ sinh viên", max: 5 },
  { code: "IV.11", label: "IV.11 Tham gia các phiên giao dịch việc làm", max: 3 },
  { code: "IV.12", label: "IV.12 Hiến máu tình nguyện", max: 10 },
  { code: "IV.13", label: "IV.13 Chương trình Xuân tình nguyện", max: 5 },
  { code: "IV.14", label: "IV.14 Chiến dịch Tình nguyện Mùa hè xanh", max: 7 },
  { code: "IV.15", label: "IV.15 Chương trình Ngày Chủ nhật xanh", max: 5 },
  { code: "IV.16", label: "IV.16 Chương trình Thứ Bảy tình nguyện", max: 5 },
  { code: "IV.17", label: "IV.17 Chương trình Chào đón tân sinh viên", max: 5 },
  { code: "IV.18", label: "IV.18 Trách nhiệm xã hội và phát triển bền vững", max: 3 },
  { code: "V.1", label: "V.1 Tham gia tích cực phong trào Lớp, Đoàn, Hội", max: 3 },
  { code: "V.2", label: "V.2 Cán bộ Lớp/Đoàn/Hội hoàn thành tốt nhiệm vụ", max: 5 },
  { code: "V.3", label: "V.3 Sinh viên đạt giải học tập, NCKH", max: 7 },
  { code: "V.4", label: "V.4 Bằng khen UBND Tỉnh/Thành phố trở lên", max: 5 },
  { code: "V.5", label: "V.5 Sinh viên 5 Tốt cấp Trường, Đoàn viên tiêu biểu", max: 6 },
  { code: "V.6", label: "V.6 Sinh viên 5 Tốt cấp Thành/Trung ương, Sao Tháng Giêng", max: 10 },
  { code: "V.7", label: "V.7 Đạt danh hiệu Đoàn viên ưu tú", max: 6 },
  { code: "V.8", label: "V.8 Giấy khen tập thể của Đoàn trao tặng", max: 2 },
];

type SupportRequest = {
  id: number;
  full_name: string;
  mssv: string | null;
  student_class: string | null;
  email: string | null;
  zalo_phone: string | null;
  category: string;
  subject: string;
  message: string;
  status: "new" | "processing" | "resolved";
  created_at: string;
};

const getAboutLabel = (key: string) => {
  if (key === "about_lienchihoi") return "Liên chi Hội Sinh viên khoa Kỹ thuật Cơ khí";
  if (key === "about_truyenthong_sukien") return "Ban Truyền thông và Sự kiện";
  return "Đoàn khoa Kỹ thuật Cơ khí";
};

const formatStudentDateForExport = (value: unknown) => {
  const text = String(value || "").trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] || "";
};

const getDrlClassification = (score: unknown) => {
  const value = Number(score);
  if (!Number.isFinite(value)) return "";
  if (value >= 90) return "Xuất sắc";
  if (value >= 80) return "Tốt";
  if (value >= 65) return "Khá";
  if (value >= 50) return "Trung bình";
  if (value >= 35) return "Yếu";
  return "Kém";
};

const safeExportName = (value: string) => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-zA-Z0-9_-]+/g, "-")
  .replace(/^-+|-+$/g, "") || "tat-ca";

const getAdminRoleLabel = (role?: string) => {
  if (role === "super_admin") return "Admin Tối Cao";
  if (role === "faculty_secretary") return "BTV Đoàn khoa";
  if (role === "faculty_board") return "BCH Đoàn khoa (đã hủy)";
  if (role === "content_editor") return "Ban biên tập";
  if (role === "branch_admin") return "Bí thư / BCH Chi đoàn";
  return "Quản trị viên";
};

const isFacultyPendingSubmission = (submission: any) => {
  const status = String(submission?.status || "").toLowerCase();
  return status.includes("chờ duyệt") || status.includes("cho duyet");
};

const getFacultyStatusLabel = (submission: any) => {
  if (isFacultyPendingSubmission(submission)) return "BCH Chi đoàn đã duyệt";
  if (getDRLStatus(submission) === "Đã duyệt") return "BTV Đoàn khoa đã duyệt";
  return "Chưa nộp";
};


type AdminDashboardProps = { entryMode?: "full" | "faculty" };

export function AdminDashboard({ entryMode = "full" }: AdminDashboardProps) {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"students" | "officers" | "semesters" | "review" | "events" | "posts" | "about" | "banners" | "support" | "media">(entryMode === "faculty" ? "review" : "students");
  
  const [students, setStudents] = useState<any[]>([]);
  const [officers, setOfficers] = useState<any[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [semesters, setSemesters] = useState<any[]>([]);
  const [supportRequests, setSupportRequests] = useState<SupportRequest[]>([]);
  const [supportFilter, setSupportFilter] = useState<"all" | SupportRequest["status"]>("all");
  const [savingMediaStorage, setSavingMediaStorage] = useState(false);

  // State sinh viên
  const [studentInputMode, setStudentInputMode] = useState<"paste" | "manual" | "file">("file");
  const [pasteData, setPasteData] = useState("");
  const [manualMssv, setManualMssv] = useState("");
  const [manualFullName, setManualFullName] = useState("");
  const [enrollmentClass, setEnrollmentClass] = useState("");
  const [manualBirthPlace, setManualBirthPlace] = useState("");
  const [manualUnionDate, setManualUnionDate] = useState("");
  const [manualPartyDate, setManualPartyDate] = useState("");
  const [manualSoDoan, setManualSoDoan] = useState("Chưa nộp");
  const [manualChuaKetNap, setManualChuaKetNap] = useState(false);
  const [importingStudents, setImportingStudents] = useState(false);
  const [studentImportReport, setStudentImportReport] = useState<{
    total: number;
    success: number;
    created: number;
    updated: number;
    errors: string[];
  } | null>(null);
  const [adminNotice, setAdminNotice] = useState<{
    type: "success" | "error";
    title: string;
    message: string;
  } | null>(null);

  // State quản lý Giới thiệu (Đoàn khoa & Liên chi hội)
  const [aboutTargetKey, setAboutTargetKey] = useState("about_doankhoa");
  const aboutEditorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!adminNotice) return;
    const timeout = window.setTimeout(() => setAdminNotice(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [adminNotice]);

  // State tài khoản cán bộ
  const [officerUser, setOfficerUser] = useState("");
  const [officerName, setOfficerName] = useState("");
  const [officerClass, setOfficerClass] = useState("");
  const [officerType, setOfficerType] = useState<"branch" | "faculty_secretary" | "editor">("branch");
  const [officerPass, setOfficerPass] = useState("");

  // State học kỳ
  const [semId, setSemId] = useState("");
  const [semTitle, setSemTitle] = useState("");
  const [semStart, setSemStart] = useState("");
  const [semEnd, setSemEnd] = useState("");

  // State chấm điểm
  const [savedClasses, setSavedClasses] = useState<string[]>([]);
  const [newClass, setNewClass] = useState("");
  const [addingClass, setAddingClass] = useState(false);
  const [studentClassFilter, setStudentClassFilter] = useState("");
  const [studentDrlFilter, setStudentDrlFilter] = useState("Chưa nộp");
  const [studentSearch, setStudentSearch] = useState("");
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [editingMssv, setEditingMssv] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editClass, setEditClass] = useState("");
  const [editSoDoan, setEditSoDoan] = useState("Đã nộp");
  const [editBirthPlace, setEditBirthPlace] = useState("");
  const [editUnionDate, setEditUnionDate] = useState("");
  const [editPartyDate, setEditPartyDate] = useState("");
  const [editChuaKetNap, setEditChuaKetNap] = useState(false);
  const [editDrlStatus, setEditDrlStatus] = useState("Chưa nộp");
  const [editSaving, setEditSaving] = useState(false);

  const [reviewSemester, setReviewSemester] = useState("hk1_2026_2027");
  const [reviewClass, setReviewClass] = useState("");
  const [reviewSearch, setReviewSearch] = useState("");
  const [reviewStatusFilter, setReviewStatusFilter] = useState("Chưa nộp");
  const [submissionsMap, setSubmissionsMap] = useState<Record<string, any>>({});
  const reviewRequest = useRef(0);
  const classNames = Array.from(new Set<string>([...savedClasses, ...students.map(s => s.student_class?.trim()).filter(Boolean)]))
    .sort((a, b) => a.localeCompare(b, "vi"));
  const visibleStudents = students.filter(s => {
    const matchClass = !studentClassFilter || s.student_class?.trim() === studentClassFilter;
    const searchLower = studentSearch.trim().toLowerCase();
    const matchSearch = !searchLower ||
      s.mssv?.toLowerCase().includes(searchLower) ||
      s.full_name?.toLowerCase().includes(searchLower);
    const sub = submissionsMap[`${s.mssv}_${reviewSemester}`];
    const drlStatus = getDRLStatus(sub);
    const matchDrl = matchesDRLStatus(sub, studentDrlFilter);
    return matchClass && matchSearch && matchDrl;
  });
  const classStudents = searchStudents(students.filter(s => !reviewClass || s.student_class?.trim() === reviewClass), reviewSearch);
  const reviewClassRoster = students.filter(s => !reviewClass || s.student_class?.trim() === reviewClass);
  const pendingFacultyApprovalCount = reviewClassRoster.filter((st) => {
    const sub = submissionsMap[`${st.mssv}_${reviewSemester}`];
    return getDRLStatus(sub) === "Đã nộp"
      && (currentUser?.role !== "faculty_secretary" || isFacultyPendingSubmission(sub));
  }).length;
  const filteredReviewStudents = classStudents.filter(st => {
    const sub = submissionsMap[`${st.mssv}_${reviewSemester}`];
    if (currentUser?.role === "faculty_secretary") {
      // BTV chỉ nhận các phiếu mà BCH Chi đoàn đã gửi lên; phiếu sinh viên
      // mới nộp vẫn nằm ngoài hàng đợi duyệt cấp khoa.
      if (reviewStatusFilter === "Đã nộp") return isFacultyPendingSubmission(sub);
      if (reviewStatusFilter === "Đã duyệt") return getDRLStatus(sub) === "Đã duyệt";
      if (reviewStatusFilter === "Tất cả") return isFacultyPendingSubmission(sub) || getDRLStatus(sub) === "Đã duyệt";
      if (reviewStatusFilter === "Chưa nộp") return getDRLStatus(sub) === "Chưa nộp";
    }
    return matchesDRLStatus(sub, reviewStatusFilter);
  });
  const chuaNopReviewCount = classStudents.filter(st => {
    const sub = submissionsMap[`${st.mssv}_${reviewSemester}`];
    return getDRLStatus(sub) === "Chưa nộp";
  }).length;
  const daNopReviewCount = classStudents.filter(st => {
    const sub = submissionsMap[`${st.mssv}_${reviewSemester}`];
    return currentUser?.role === "faculty_secretary"
      ? isFacultyPendingSubmission(sub)
      : getDRLStatus(sub) === "Đã nộp";
  }).length;
  const daDuyetReviewCount = classStudents.filter(st => {
    const sub = submissionsMap[`${st.mssv}_${reviewSemester}`];
    return getDRLStatus(sub) === "Đã duyệt";
  }).length;
  const facultyReviewableCount = classStudents.filter(st => {
    const sub = submissionsMap[`${st.mssv}_${reviewSemester}`];
    return isFacultyPendingSubmission(sub) || getDRLStatus(sub) === "Đã duyệt";
  }).length;
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [studentProofs, setStudentProofs] = useState<any[]>([]);
  const [studentSubmission, setStudentSubmission] = useState<any>(null);
  const [officerScores, setOfficerScores] = useState<{ [key: string]: number }>({});

  // State sự kiện
  const [eventTitle, setEventTitle] = useState("");
  const [eventCategory, setEventCategory] = useState("Phong trào");
  const [eventCategoryCode, setEventCategoryCode] = useState("III.8");
  const [eventPoints, setEventPoints] = useState<number>(4);
  const [eventTime, setEventTime] = useState("");
  const [eventLocation, setEventLocation] = useState("Hội trường A - Trường Đại học Kỹ thuật - Công nghệ Cần Thơ");
  const [eventDeadline, setEventDeadline] = useState("");
  const [eventCoverImage, setEventCoverImage] = useState("");
  const [eventDesc, setEventDesc] = useState("");
  const eventEditorRef = useRef<HTMLDivElement>(null);
  const [activeQrEvent, setActiveQrEvent] = useState<any>(null);

  // State bài viết & chuyên mục (Xem gì hôm nay, Bản tin học thuật, Gương sáng FME...)
  const [postTitle, setPostTitle] = useState("");
  const [postCategory, setPostCategory] = useState("Xem gì hôm nay");
  const [postCoverImage, setPostCoverImage] = useState("");
  const [editingPostId, setEditingPostId] = useState<number | string | null>(null);
  const [postFilterCategory, setPostFilterCategory] = useState("Tất cả");
  const [postSearch, setPostSearch] = useState("");

  // State quản lý Banner trang chủ
  const [banners, setBanners] = useState<any[]>([]);
  const [loadingBanners, setLoadingBanners] = useState(false);
  const [savingBanners, setSavingBanners] = useState(false);
  const [newBannerImage, setNewBannerImage] = useState("");
  const [newBannerTitle, setNewBannerTitle] = useState("");
  const [newBannerLink, setNewBannerLink] = useState("");
  const [uploadingBannerFile, setUploadingBannerFile] = useState(false);
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const [savingContent, setSavingContent] = useState(false);
  const [imageUploadStatus, setImageUploadStatus] = useState<"idle" | "uploading" | "success" | "error">("idle");
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, []);

  function releasePreview(url: string) {
    if (previewUrls.current.delete(url)) URL.revokeObjectURL(url);
  }

  async function pickImage(input: HTMLInputElement, onPick: (url: string) => void, preferStream = false) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("Vui lòng chọn tệp hình ảnh.");
      return;
    }
    setImageUploadStatus("uploading");
    try {
      const url = await uploadMediaFile(file, "file", "website/content", preferStream);
      onPick(url);
      setImageUploadStatus("success");
    } catch (error) {
      setImageUploadStatus("error");
      alert(error instanceof Error ? error.message : "Không tải được ảnh lên Media API.");
    }
  }

  async function insertImage(input: HTMLInputElement, editor: HTMLDivElement | null) {
    if (!editor) return;
    await pickImage(input, url => {
      const image = document.createElement("img");
      image.src = url;
      image.style.maxWidth = "100%";
      image.style.borderRadius = "12px";
      image.style.margin = "10px 0";
      const selection = window.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      if (range && editor.contains(range.commonAncestorContainer)) {
        range.deleteContents();
        range.insertNode(image);
        range.setStartAfter(image);
        range.collapse(true);
      } else {
        editor.appendChild(image);
      }
    }, true);
  }

  async function publishImage(src: string) {
    if (!src) return "";
    // File input đã được đẩy lên Media API ngay khi chọn; chỉ giữ lại URL ngoài do người dùng dán.
    if (src.startsWith("blob:") || src.startsWith("data:image/")) {
      throw new Error("Ảnh chưa được tải lên Media API. Vui lòng chọn lại ảnh.");
    }
    return src;
  }

  async function publishEditorImages(editor: HTMLDivElement | null) {
    if (!editor) return "";
    for (const image of editor.querySelectorAll<HTMLImageElement>("img[src]")) {
      const preview = image.currentSrc || image.src;
      image.src = await publishImage(preview);
      image.removeAttribute("srcset");
      image.closest("picture")?.querySelectorAll("source").forEach(source => source.remove());
      releasePreview(preview);
    }
    return editor.innerHTML;
  }

  async function saveContent(e: React.FormEvent, save: () => Promise<void>) {
    e.preventDefault();
    if (savingContent) return;
    setSavingContent(true);
    try {
      await save();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Không lưu được nội dung. Vui lòng thử lại.");
    } finally {
      setSavingContent(false);
    }
  }

  const fetchAllData = async () => {
    const { data: stdData } = await supabase.from("students").select("*").order("id", { ascending: false });
    if (stdData) {
      setStudents(stdData);
    }

    const { data: offData } = await supabase.from("branch_officers").select("*").order("id", { ascending: false });
    if (offData) setOfficers(offData);

    const { data: postData } = await supabase.from("posts").select("*").order("id", { ascending: false });
    if (postData) setPosts(postData);

    const { data: evData } = await supabase.from("events").select("*").order("created_at", { ascending: false });
    if (evData) setEvents(evData.map(eventWithImages));

    const { data: semData } = await supabase.from("drl_semesters").select("*").order("created_at", { ascending: false });
    if (semData) setSemesters(semData);

    const { data: supportData } = await supabase
      .from("student_support_requests")
      .select("*")
      .order("created_at", { ascending: false });
    if (supportData) setSupportRequests(supportData as SupportRequest[]);

    const { data: subData } = await supabase.from("drl_submissions").select("mssv,semester_id,status,final_score,self_score,scores_detail");
    if (subData) {
      const map: Record<string, any> = {};
      subData.forEach((sub: any) => {
        map[`${sub.mssv}_${sub.semester_id}`] = sub;
        map[sub.mssv] = sub;
      });
      setSubmissionsMap(map);
    }
  };

  const saveMediaStorage = async () => {
    if (currentUser?.role !== "super_admin") return;
    setSavingMediaStorage(true);
    const { error } = await supabase.from("site_settings").upsert({
      key: "proof_storage_provider",
      value: "google-drive",
      updated_at: new Date().toISOString(),
    }, { onConflict: "key" });
    setSavingMediaStorage(false);
    if (error) {
      setAdminNotice({ type: "error", title: "Không lưu được cấu hình Media", message: error.message });
      return;
    }
    setAdminNotice({
      type: "success",
      title: "Đã cập nhật nơi lưu minh chứng",
      message: "Toàn bộ tệp mới sẽ lưu qua media.khanhduy.id.vn.",
    });
  };

  const updateSupportStatus = async (id: number, status: SupportRequest["status"]) => {
    const { error } = await supabase
      .from("student_support_requests")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      alert("Không cập nhật được trạng thái: " + error.message);
      return;
    }
    setSupportRequests((requests) => requests.map((request) => request.id === id ? { ...request, status } : request));
  };

  const deleteSupportRequest = async (id: number) => {
    if (!confirm("Xóa câu hỏi hỗ trợ này?")) return;
    const { error } = await supabase.from("student_support_requests").delete().eq("id", id);
    if (error) {
      alert("Không xóa được câu hỏi: " + error.message);
      return;
    }
    setSupportRequests((requests) => requests.filter((request) => request.id !== id));
  };

  const openSupportReply = (request: SupportRequest, channel: "email" | "zalo") => {
    void updateSupportStatus(request.id, "processing");
    if (channel === "zalo" && request.zalo_phone) {
      const phone = request.zalo_phone.replace(/\D/g, "");
      window.open(`https://zalo.me/${phone}`, "_blank", "noopener,noreferrer");
      return;
    }
    if (channel === "email" && request.email) {
      const subject = encodeURIComponent(`[Hỗ trợ sinh viên] ${request.subject}`);
      const body = encodeURIComponent(`Chào ${request.full_name},\n\nĐoàn khoa phản hồi câu hỏi của bạn:\n\n\n\nTrân trọng,\nĐoàn khoa KTCK`);
      window.location.href = `mailto:${request.email}?subject=${subject}&body=${body}`;
    }
  };

  async function addClass(e: React.FormEvent) {
    e.preventDefault();
    const name = newClass.trim().replace(/\s+/g, " ").normalize("NFC");
    if (!name || addingClass) return;
    if (classNames.some(c => c.localeCompare(name, "vi", { sensitivity: "accent" }) === 0)) {
      alert("Lớp này đã có trong danh sách.");
      return;
    }
    setAddingClass(true);
    try {
      const { error } = await supabase.from("site_settings").insert({
        key: "class:" + name.toLocaleLowerCase("vi"), value: name, updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.code === "23505" ? "Lớp này đã tồn tại." : error.message);
      setSavedClasses(prev => [...prev, name]);
      // Giữ nguyên bộ lọc đang xem để các lớp hiện hữu không bị hiểu nhầm là đã mất sinh viên.
      setEnrollmentClass(name);
      setNewClass("");
    } catch (error) {
      alert(error instanceof Error ? error.message : "Không thêm được lớp.");
    } finally {
      setAddingClass(false);
    }
  }

  useEffect(() => {
    const userStr = localStorage.getItem("ctut_current_user");
    if (!userStr) {
      router.push("/dang-nhap?redirect=/admin");
      return;
    }
    const user = JSON.parse(userStr);
    const isFacultyRole = user.role === "faculty_secretary";
    if (entryMode === "faculty" && !isFacultyRole && user.role !== "super_admin" && user.role !== "admin") {
      router.replace("/");
      return;
    }
    if (entryMode !== "faculty" && isFacultyRole) {
      router.replace("/admin/doan-khoa");
      return;
    }
    if (user.role === "branch_admin") {
      router.replace("/admin/chi-doan");
      return;
    }
    if (user.role === "content_editor") {
      setCurrentUser(user);
      setActiveTab("posts");
      setAuthChecked(true);
      fetchAllData();
      return;
    }
    if (isFacultyRole) {
      setCurrentUser(user);
      setActiveTab("review");
      setReviewStatusFilter("Đã nộp");
      setAuthChecked(true);
      fetchAllData();
      return;
    }
    if (user.role !== "super_admin" && user.role !== "admin") {
      router.replace("/");
      return;
    }
    setCurrentUser(user);
    setAuthChecked(true);
    supabase.from("site_settings").select("value").like("key", "class:%").then(({ data, error }) => {
      if (error) alert("Không tải được danh sách lớp: " + error.message);
      if (data) setSavedClasses(prev => [...new Set([...prev, ...data.map(row => row.value)])]);
    });
    fetchAllData();
  }, [router, entryMode]);

  // Khi thay đổi tab Đoàn khoa / Liên chi hội thì load lại dữ liệu tương ứng
  useEffect(() => {
    if (activeTab !== "about") return;
    const controller = new AbortController();
    supabase.from("site_settings").select("value").eq("key", aboutTargetKey)
      .abortSignal(controller.signal).maybeSingle().then(({ data }) => {
        if (!controller.signal.aborted && aboutEditorRef.current) {
          aboutEditorRef.current.innerHTML = data?.value || (
            aboutTargetKey === "about_truyenthong_sukien" ? DEFAULT_TRUYEN_THONG_SU_KIEN_CONTENT : ""
          );
        }
      });
    return () => controller.abort();
  }, [activeTab, aboutTargetKey]);

  const handleSaveAboutUs = async () => {
    const html = await publishEditorImages(aboutEditorRef.current);
    
    const { data: existing } = await supabase.from("site_settings").select("*").eq("key", aboutTargetKey).maybeSingle();

    let error;
    if (existing) {
      const res = await supabase.from("site_settings").update({ value: html, updated_at: new Date().toISOString() }).eq("key", aboutTargetKey);
      error = res.error;
    } else {
      const res = await supabase.from("site_settings").insert([{ key: aboutTargetKey, value: html, updated_at: new Date().toISOString() }]);
      error = res.error;
    }

    if (error) {
      alert("Lỗi lưu nội dung: " + error.message);
    } else {
      alert(`Đã lưu nội dung ${getAboutLabel(aboutTargetKey)} thành công!`);
    }
  };

  useEffect(() => {
    async function loadBanners() {
      setLoadingBanners(true);
      try {
        const { data } = await supabase
          .from("site_settings")
          .select("value")
          .eq("key", "site:banners")
          .maybeSingle();

        if (data?.value) {
          const parsed = JSON.parse(data.value);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setBanners(parsed);
            return;
          }
        }
        setBanners([
          {
            id: "default-1",
            image: siteImages.banner,
            title: "Chương trình Chào đón Tân sinh viên Khóa 2026",
            link: "/dang-ky",
          },
        ]);
      } catch (e) {
        console.error("Lỗi tải banners:", e);
      } finally {
        setLoadingBanners(false);
      }
    }
    loadBanners();
  }, []);

  const handleSaveBannersToDb = async (newBanners: any[]) => {
    setSavingBanners(true);
    try {
      const payload = {
        key: "site:banners",
        value: JSON.stringify(newBanners),
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from("site_settings")
        .upsert([payload], { onConflict: "key" });
      if (error) throw new Error(error.message);
      setBanners(newBanners);
      alert("Đã cập nhật danh sách banner thành công!");
    } catch (err: any) {
      alert("Lỗi lưu banner: " + (err.message || "Thất bại"));
    } finally {
      setSavingBanners(false);
    }
  };

  const handleAddOrEditBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBannerImage.trim()) {
      alert("Vui lòng tải lên ảnh hoặc nhập URL hình ảnh.");
      return;
    }

    if (editingBannerId) {
      const updated = banners.map((b) =>
        b.id === editingBannerId
          ? {
              ...b,
              image: newBannerImage.trim(),
              title: newBannerTitle.trim(),
              link: newBannerLink.trim(),
            }
          : b
      );
      await handleSaveBannersToDb(updated);
      setEditingBannerId(null);
    } else {
      const item = {
        id: "banner_" + Date.now(),
        image: newBannerImage.trim(),
        title: newBannerTitle.trim(),
        link: newBannerLink.trim(),
      };
      await handleSaveBannersToDb([...banners, item]);
    }

    setNewBannerImage("");
    setNewBannerTitle("");
    setNewBannerLink("");
  };

  const handleDeleteBanner = async (id: string, title?: string) => {
    if (!confirm(`Bạn có chắc muốn xóa banner "${title || 'này'}" không?`)) return;
    const updated = banners.filter((b) => b.id !== id);
    await handleSaveBannersToDb(updated);
  };

  const handleMoveBanner = async (index: number, dir: "up" | "down") => {
    const targetIdx = dir === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= banners.length) return;
    const copy = [...banners];
    const temp = copy[index];
    copy[index] = copy[targetIdx];
    copy[targetIdx] = temp;
    await handleSaveBannersToDb(copy);
  };

  const handleBannerFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBannerFile(true);
    try {
      const url = await uploadMediaFile(file, "file", "website/banners");
      setNewBannerImage(url);
    } catch (err: any) {
      alert("Lỗi tải ảnh lên Media API: " + (err.message || "Thất bại"));
    } finally {
      setUploadingBannerFile(false);
      e.target.value = "";
    }
  };

  const handleCreateOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!officerUser.trim() || !officerPass.trim() || !officerName.trim() || (officerType === "branch" && !officerClass.trim())) {
      return alert("Vui lòng điền đầy đủ thông tin cán bộ và chọn lớp quản lý!");
    }

    const branchClass = officerType === "editor"
      ? OFFICER_SENTINELS.contentEditor
      : officerType === "faculty_secretary"
        ? OFFICER_SENTINELS.facultyBtv
        : officerClass.trim();
    const newOfficer = {
      username: officerUser.trim().toLowerCase(),
      full_name: officerName.trim(),
      branch_class: branchClass,
      password: officerPass.trim(),
    };

    const { error } = await supabase.from("branch_officers").insert([newOfficer]);
    if (error) {
      alert("Lỗi tạo tài khoản: " + error.message);
    } else {
      alert(`Đã cấp tài khoản cán bộ cho: ${newOfficer.full_name} (${getOfficerScopeLabel(newOfficer.branch_class)})`);
      fetchAllData();
      setOfficerUser("");
      setOfficerName("");
      setOfficerClass("");
      setOfficerType("branch");
      setOfficerPass("");
    }
  };

  const handleUpdateOfficerClass = async (id: number, newBranchClass: string) => {
    const trimmed = newBranchClass.trim();
    if (!trimmed) return;
    const { error } = await supabase.from("branch_officers").update({ branch_class: trimmed }).eq("id", id);
    if (error) {
      alert("Lỗi cập nhật lớp quản lý: " + error.message);
      return;
    }
    setOfficers(prev => prev.map(off => (off.id === id ? { ...off, branch_class: trimmed } : off)));
  };

  const handleDeleteOfficer = async (id: number, name: string) => {
    const target = officers.find((off) => off.id === id);
    if (currentUser?.role === "faculty_secretary" && !canRevokeFacultyBoard(currentUser.role, target?.branch_class)) {
      alert("BTV Đoàn khoa chỉ được hủy tài khoản BCH Đoàn khoa đã cũ.");
      return;
    }
    if (currentUser?.role !== "super_admin" && currentUser?.role !== "admin" && currentUser?.role !== "faculty_secretary") {
      alert("Bạn không có quyền hủy tài khoản cán bộ.");
      return;
    }
    if (confirm(`Xác nhận xóa tài khoản cán bộ: ${name}?`)) {
      const { error } = await supabase.from("branch_officers").delete().eq("id", id);
      if (error) {
        alert("Không thể hủy tài khoản: " + error.message);
        return;
      }
      fetchAllData();
    }
  };

  const handleCreateSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semId.trim() || !semTitle.trim()) return alert("Vui lòng nhập mã và tên học kỳ!");

    const newSem = {
      id: semId.trim(),
      title: semTitle.trim(),
      start_date: semStart || "2026-09-01",
      end_date: semEnd || "2027-01-01",
      is_active: true,
    };

    const { error } = await supabase.from("drl_semesters").upsert([newSem], { onConflict: "id" });
    if (error) {
      alert("Lỗi: " + error.message);
    } else {
      alert("Tạo học kỳ thành công!");
      fetchAllData();
      setSemId("");
      setSemTitle("");
    }
  };

  const handleToggleSemesterActive = async (id: string, currentStatus: boolean) => {
    await supabase.from("drl_semesters").update({ is_active: !currentStatus }).eq("id", id);
    fetchAllData();
  };

  const handleSelectStudentForReview = async (st: any) => {
    const request = ++reviewRequest.current;
    setSelectedStudent(null);
    try {
      const { data: proofs } = await supabase
        .from("proofs")
        .select("*")
        .eq("mssv", st.mssv)
        .eq("semester_id", reviewSemester);

      const { data: sub } = await supabase
        .from("drl_submissions")
        .select("*")
        .eq("mssv", st.mssv)
        .eq("semester_id", reviewSemester)
        .maybeSingle();

      if (request !== reviewRequest.current) return;
      setSelectedStudent(st);
      setStudentProofs(proofs || []);
      if (sub) {
        setStudentSubmission(sub);
        // Có phiếu SV thì lấy điểm tự chấm làm mặc định; chưa nộp thì lớp chấm = 0.
        setOfficerScores(getDRLStatus(sub) === "Chưa nộp" ? {} : (sub.scores_detail || {}));
      } else {
        setStudentSubmission(null);
        setOfficerScores({});
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleApproveProof = async (proofId: string, currentStatus: string) => {
    const request = reviewRequest.current;
    const nextStatus = currentStatus === "Đã duyệt" ? "Chờ duyệt" : "Đã duyệt";
    await supabase.from("proofs").update({ status: nextStatus }).eq("id", proofId);
    if (request === reviewRequest.current) handleSelectStudentForReview(selectedStudent);
  };

  const handleDeleteProof = async (proofId: string, title: string) => {
    if (!confirm(`Xác nhận xóa minh chứng "${title}" của sinh viên này?`)) return;
    const request = reviewRequest.current;
    await supabase.from("proofs").delete().eq("id", proofId);
    if (request === reviewRequest.current) handleSelectStudentForReview(selectedStudent);
  };

  const getOfficerSectionScore = (section: any) => {
    const rawSum = section.items.reduce((sum: number, it: any) => sum + (Number(officerScores[it.id]) || 0), 0);
    return Math.min(rawSum, section.maxPoints);
  };

  const grandOfficerTotalScore = DRL_SECTIONS_FULL.reduce((total, sec) => total + getOfficerSectionScore(sec), 0);

  const handleSendFinalScore = async () => {
    const request = reviewRequest.current;
    if (!canApproveFacultyDrl(currentUser?.role)) {
      alert("Chỉ tài khoản BTV Đoàn khoa hoặc quản trị viên mới có quyền duyệt điểm ĐRL.");
      return;
    }
    if (!selectedStudent) return;
    if (currentUser?.role === "faculty_secretary" && !isFacultyPendingSubmission(studentSubmission)) {
      alert("Phiếu này chưa được BCH Chi đoàn gửi lên BTV Đoàn khoa.");
      return;
    }
    if (!confirm(`Xác nhận gửi bảng điểm rèn luyện chính thức (${grandOfficerTotalScore} điểm) về cho sinh viên ${selectedStudent.full_name}?`)) return;

    try {
      const submissionData = {
        mssv: selectedStudent.mssv,
        student_name: selectedStudent.full_name,
        student_class: selectedStudent.student_class,
        semester_id: reviewSemester,
        self_score: studentSubmission?.self_score || 0,
        final_score: Number(grandOfficerTotalScore),
        scores_detail: officerScores,
        proofs_detail: studentSubmission?.proofs_detail || {},
        status: "Đã duyệt",
      };

      const { error } = await supabase.from("drl_submissions").upsert([submissionData], { onConflict: "mssv,semester_id" });
      if (error) {
        alert("Lỗi khi gửi điểm: " + error.message);
      } else {
        alert("Đã gửi điểm rèn luyện chính thức về cho sinh viên thành công!");
        if (request === reviewRequest.current) handleSelectStudentForReview(selectedStudent);
      }
    } catch (err: any) {
      alert("Lỗi: " + err.message);
    }
  };

  const handleApproveWholeClass = async () => {
    if (!canApproveFacultyDrl(currentUser?.role)) return;
    if (!reviewClass) {
      alert("Vui lòng chọn một lớp trước khi duyệt toàn lớp.");
      return;
    }

    const pendingStudents = reviewClassRoster.filter((st) => {
      const sub = submissionsMap[`${st.mssv}_${reviewSemester}`];
      return sub && getDRLStatus(sub) === "Đã nộp"
        && (currentUser?.role !== "faculty_secretary" || isFacultyPendingSubmission(sub));
    });
    if (!pendingStudents.length) {
      alert("Lớp này không có phiếu đang chờ duyệt.");
      return;
    }
    if (!confirm(`Duyệt nhanh ${pendingStudents.length} sinh viên của lớp ${reviewClass}? Điểm lớp chấm hiện tại sẽ được công bố.`)) return;

    try {
      const updates = pendingStudents.map(async (student) => {
        const key = `${student.mssv}_${reviewSemester}`;
        const sub = submissionsMap[key];
        let scoreDetail: Record<string, unknown> = {};
        if (sub.scores_detail && typeof sub.scores_detail === "object") {
          scoreDetail = sub.scores_detail;
        } else if (typeof sub.scores_detail === "string") {
          try {
            const parsed = JSON.parse(sub.scores_detail);
            scoreDetail = parsed && typeof parsed === "object" ? parsed : {};
          } catch {
            scoreDetail = {};
          }
        }
        const finalScore = DRL_SECTIONS_FULL.reduce((total, section) => {
          const sectionTotal = section.items.reduce((sum, item) => sum + (Number(scoreDetail[item.id]) || 0), 0);
          return total + Math.min(sectionTotal, section.maxPoints);
        }, 0);
        const { error } = await supabase
          .from("drl_submissions")
          .update({ status: "Đã duyệt", final_score: finalScore })
          .eq("mssv", student.mssv)
          .eq("semester_id", reviewSemester);
        if (error) throw new Error(`${student.full_name}: ${error.message}`);
        return { key, status: "Đã duyệt", final_score: finalScore };
      });

      const approved = await Promise.all(updates);
      setSubmissionsMap((previous) => {
        const next = { ...previous };
        approved.forEach(({ key, status, final_score }) => {
          next[key] = { ...next[key], status, final_score };
        });
        return next;
      });
      setSelectedStudent(null);
      setReviewStatusFilter("Đã duyệt");
      alert(`Đã duyệt ${approved.length} sinh viên của lớp ${reviewClass}.`);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Không thể duyệt toàn lớp.");
    }
  };

  const handleProcessPasteData = async () => {
    if (!enrollmentClass) return alert("Vui lòng chọn lớp trước khi thêm sinh viên.");
    if (!pasteData.trim()) return alert("Vui lòng dán dữ liệu!");
    const rows = pasteData.split(/\r\n|\n/).filter((r) => r.trim() !== "");
    const imported: any[] = [];

    for (const row of rows) {
      const cols = studentColumns(row, enrollmentClass);
      if (/^mssv\b/i.test(row.trim())) continue;
      if (!cols[0] || !cols[1]) return alert("Không đọc được MSSV và họ tên ở dòng: " + row);
      if (cols.length >= 2 && cols[0] && !cols[0].toLowerCase().includes("mssv")) {
        const mssv = cols[0].replace(/\s+/g, "").toUpperCase();
        const full_name = cols[1];
        const hasBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(cols[3] || "");
        const birth_date = hasBirthDate ? cols[3] : undefined;
        const offset = hasBirthDate ? 1 : 0;
        const fixedColumns = cols.length >= 9;
        const birth_place = cols[fixedColumns ? 4 : 3 + offset] || "Cần Thơ";
        const union_date = cols[fixedColumns ? 5 : 4 + offset] || "2020-03-26";
        const party_date = cols[fixedColumns ? 6 : 5 + offset] || "";
        const so_doan = cols[fixedColumns ? 7 : 6 + offset] || "Đã nộp";
        const rawUnionStatus = cols[fixedColumns ? 8 : 7 + offset] || "";
        const chua_ket_nap_doan = rawUnionStatus.toLowerCase() === "true";
        
        const password = mssv.slice(-3);
        const email = generateCtuetEmail(full_name, mssv);

        imported.push({
          mssv,
          full_name,
          email,
          student_class: enrollmentClass,
          password,
          ...(birth_date ? { birth_date } : {}),
          birth_place,
          union_date,
          party_date,
          so_doan,
          chua_ket_nap_doan,
        });
      }
    }

    if (imported.length > 0) {
      const { error } = await supabase.from("students").upsert(imported, { onConflict: "mssv" });
      if (error) {
        alert("Lỗi lưu dữ liệu: " + error.message);
      } else {
        alert(`Đã lưu thành công ${imported.length} sinh viên / Đoàn viên lên hệ thống.`);
        fetchAllData();
        setPasteData("");
      }
    }
  };

  const handleRenameClass = async (oldName: string) => {
    const nextName = window.prompt("Tên lớp mới:", oldName)?.trim().replace(/\s+/g, " ").normalize("NFC");
    if (!nextName || nextName === oldName) return;
    if (classNames.some((name) => name !== oldName && name.localeCompare(nextName, "vi", { sensitivity: "accent" }) === 0)) {
      return alert("Tên lớp này đã tồn tại.");
    }
    const oldKey = "class:" + oldName.toLocaleLowerCase("vi");
    const { error: settingError } = await supabase.from("site_settings").update({ key: "class:" + nextName.toLocaleLowerCase("vi"), value: nextName, updated_at: new Date().toISOString() }).eq("key", oldKey);
    if (settingError) return alert("Không sửa được lớp: " + settingError.message);
    const { error: studentError } = await supabase.from("students").update({ student_class: nextName }).eq("student_class", oldName);
    if (studentError) return alert("Không cập nhật được sinh viên trong lớp: " + studentError.message);
    // Đồng bộ luôn tài khoản BCH Chi đoàn đang quản lý lớp này để sau khi
    // đổi tên lớp, danh sách chấm ĐRL không bị rỗng.
    const { error: officerError } = await supabase.from("branch_officers").update({ branch_class: nextName }).eq("branch_class", oldName);
    if (officerError) return alert("Không cập nhật được tài khoản cán bộ của lớp: " + officerError.message);
    setSavedClasses((classes) => classes.map((name) => name === oldName ? nextName : name));
    if (enrollmentClass === oldName) setEnrollmentClass(nextName);
    await fetchAllData();
  };

  const handleAddManualStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollmentClass) return alert("Vui lòng chọn lớp trước khi thêm sinh viên.");
    if (!manualMssv.trim() || !manualFullName.trim()) return alert("Vui lòng nhập đầy đủ MSSV và Họ tên!");

    const mssv = manualMssv.trim().toUpperCase();
    const full_name = manualFullName.trim();
    const password = mssv.slice(-3);
    const email = generateCtuetEmail(full_name, mssv);

    const newStudent = {
      mssv,
      full_name,
      email,
      student_class: enrollmentClass,
      password,
      birth_place: manualBirthPlace || "Cần Thơ",
      union_date: manualUnionDate || "2020-03-26",
      party_date: manualPartyDate || "",
      so_doan: manualSoDoan,
      chua_ket_nap_doan: manualChuaKetNap,
    };

    const { error } = await supabase.from("students").upsert([newStudent], { onConflict: "mssv" });
    if (error) {
      alert("Lỗi thêm sinh viên: " + error.message);
    } else {
      alert(`Đã thêm sinh viên ${full_name} (${mssv})`);
      fetchAllData();
      setManualMssv("");
      setManualFullName("");
      setManualBirthPlace("");
      setManualUnionDate("");
      setManualPartyDate("");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!enrollmentClass) return alert("Vui lòng chọn lớp trước khi thêm sinh viên.");
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImportingStudents(true);
    setStudentImportReport(null);
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const isExcelFile = /\.xlsx?$/i.test(file.name);
        let rows: string[] = [];

        if (isExcelFile) {
          const result = event.target?.result;
          if (!(result instanceof ArrayBuffer)) throw new Error("Không đọc được dữ liệu Excel.");
          const XLSX = await import("xlsx");
          const workbook = XLSX.read(result, { type: "array", cellDates: false });
          const firstSheetName = workbook.SheetNames[0];
          if (!firstSheetName) throw new Error("File Excel không có trang tính nào.");
          const sheetRows = XLSX.utils.sheet_to_json<(string | number | boolean)[]>(workbook.Sheets[firstSheetName], {
            header: 1,
            raw: false,
            defval: "",
          });
          rows = sheetRows
            .map((cells) => cells.map((cell) => String(cell).trim()).join("\t"))
            .filter((row) => row.trim() !== "");
        } else {
          const text = event.target?.result as string;
          rows = text?.split(/\r\n|\n/).filter((row) => row.trim() !== "") || [];
        }

        if (!rows.length) throw new Error("File trống hoặc không đọc được nội dung.");
        const dataRows = rows.filter((row) => !/^mssv\b/i.test(row.trim()));
        const imported: any[] = [];
        const errors: string[] = [];
        const seenMssv = new Set<string>();

        rows.forEach((row, index) => {
          if (/^mssv\b/i.test(row.trim())) return;
          const cols = studentColumns(row, enrollmentClass);
          if (!cols[0] || !cols[1]) {
            errors.push(`Dòng ${index + 1}: thiếu hoặc không đọc được MSSV, họ tên.`);
            return;
          }

          const mssv = cols[0].replace(/\s+/g, "").toUpperCase();
          const full_name = cols[1].normalize("NFC").replace(/\s+/g, " ").trim();
          if (mssv.length < 4) {
            errors.push(`Dòng ${index + 1}: MSSV "${mssv}" không hợp lệ.`);
            return;
          }
          if (seenMssv.has(mssv)) {
            errors.push(`Dòng ${index + 1}: MSSV ${mssv} bị trùng trong file.`);
            return;
          }
          seenMssv.add(mssv);

          const password = mssv.slice(-3);
          const email = generateCtuetEmail(full_name, mssv);
          const hasBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(cols[3] || "");
          const birth_date = hasBirthDate ? cols[3] : undefined;
          const offset = hasBirthDate ? 1 : 0;
          const fixedColumns = cols.length >= 9;
          imported.push({
            mssv,
            full_name,
            email,
            student_class: enrollmentClass,
            password,
            ...(birth_date ? { birth_date } : {}),
            birth_place: cols[fixedColumns ? 4 : 3 + offset] || "Cần Thơ",
            union_date: cols[fixedColumns ? 5 : 4 + offset] || "2020-03-26",
            party_date: cols[fixedColumns ? 6 : 5 + offset] || "",
            so_doan: cols[fixedColumns ? 7 : 6 + offset] || "Đã nộp",
            chua_ket_nap_doan: String(cols[fixedColumns ? 8 : 7 + offset] || "").toLowerCase() === "true",
          });
        });

        if (!imported.length) {
          setStudentImportReport({ total: dataRows.length, success: 0, created: 0, updated: 0, errors });
          setAdminNotice({
            type: "error",
            title: "Không thể nhập danh sách",
            message: `Không có sinh viên hợp lệ. Phát hiện ${errors.length} dòng lỗi.`,
          });
          return;
        }

        const shouldReplace = window.confirm(
          `File có ${imported.length} sinh viên hợp lệ. Nhấn OK để XÓA danh sách hiện tại của lớp "${enrollmentClass}" và thay bằng file này.`,
        );
        if (!shouldReplace) {
          setAdminNotice({ type: "success", title: "Đã hủy nhập file", message: "Danh sách sinh viên hiện tại được giữ nguyên." });
          return;
        }

        const { error: deleteError } = await supabase.from("students").delete().eq("student_class", enrollmentClass);
        if (deleteError) throw new Error("Lỗi xóa danh sách cũ: " + deleteError.message);
        const { error } = await supabase.from("students").insert(imported);
        if (error) throw new Error("Lỗi lưu danh sách mới: " + error.message);

        const report = { total: dataRows.length, success: imported.length, created: imported.length, updated: 0, errors };
        setStudentImportReport(report);
        setAdminNotice({
          type: "success",
          title: "Nhập danh sách thành công",
          message: `${report.success}/${report.total} sinh viên mới đã thay thế danh sách lớp ${enrollmentClass}${report.errors.length ? ` • ${report.errors.length} dòng lỗi` : " • Không có lỗi"}`,
        });
        await fetchAllData();
      } catch (error) {
        const message = error instanceof Error ? error.message : "Không thể xử lý file.";
        setStudentImportReport({ total: 0, success: 0, created: 0, updated: 0, errors: [message] });
        setAdminNotice({ type: "error", title: "Nhập file thất bại", message });
      } finally {
        setImportingStudents(false);
      }
    };
    reader.onerror = () => {
      setImportingStudents(false);
      setStudentImportReport({ total: 0, success: 0, created: 0, updated: 0, errors: ["Không thể đọc file đã chọn."] });
      setAdminNotice({ type: "error", title: "Không đọc được file", message: "Vui lòng kiểm tra định dạng hoặc chọn lại file khác." });
    };
    if (/\.xlsx?$/i.test(file.name)) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file);
    }
  };

  const handleDownloadSampleTemplate = () => {
    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + 
      "MSSV,Họ và tên,Lớp,Ngày sinh,Nơi sinh,Ngày vào Đoàn,Ngày vào Đảng,Sổ Đoàn,Chưa kết nạp Đoàn\n" +
      "CNDT2411081,Phạm Thái Minh Đăng,CNKT Tự động hóa K2024,2006-01-15,Cần Thơ,2020-03-26,,Đã nộp,false\n" +
      "CNDT2411026,Nguyễn Huỳnh Bảo Châu,CNKT Tự động hóa K2024,2006-08-20,Vĩnh Long,2020-03-26,,Chưa nộp,false\n";
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "Mau_Danh_Sach_Doan_Vien_CTUT.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportStudentList = async () => {
    if (!visibleStudents.length) return alert("Không có sinh viên phù hợp để xuất file.");
    const XLSX = await import("xlsx");
    const headers = ["MSSV", "Họ và tên", "Tên", "Chữ cái tên", "Lớp", "Ngày sinh", "Nơi sinh", "Ngày vào Đoàn", "Ngày vào Đảng", "Sổ Đoàn", "Chưa kết nạp Đoàn"];
    const sortedStudents = [...visibleStudents].sort((a, b) => {
      const getGivenName = (student: any) => String(student.full_name || "").trim().split(/\s+/).filter(Boolean).pop() || "";
      const nameCompare = getGivenName(a).localeCompare(getGivenName(b), "vi", { sensitivity: "base" });
      return nameCompare || String(a.full_name || "").localeCompare(String(b.full_name || ""), "vi", { sensitivity: "base" });
    });
    const rows = sortedStudents.map((student) => {
      const fullName = String(student.full_name || "").trim();
      const givenName = fullName.split(/\s+/).filter(Boolean).pop() || "";
      return [
      String(student.mssv || ""),
      fullName,
      givenName,
      givenName.charAt(0).toLocaleUpperCase("vi-VN"),
      String(student.student_class || ""),
      formatStudentDateForExport(student.birth_date),
      String(student.birth_place || ""),
      formatStudentDateForExport(student.union_date),
      formatStudentDateForExport(student.party_date),
      String(student.so_doan || "Chưa nộp"),
      student.chua_ket_nap_doan ? "true" : "false",
      ];
    });
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    sheet["!cols"] = [
      { wch: 18 }, { wch: 30 }, { wch: 18 }, { wch: 12 }, { wch: 28 }, { wch: 13 }, { wch: 20 },
      { wch: 15 }, { wch: 15 }, { wch: 13 }, { wch: 22 },
    ];
    sheet["!autofilter"] = { ref: `A1:K${rows.length + 1}` };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Danh sach sinh vien");
    const scopeName = studentClassFilter || "tat-ca-lop";
    XLSX.writeFile(workbook, `danh-sach-sinh-vien-${safeExportName(scopeName)}.xlsx`);
  };

  const handleExportDrl = async () => {
    const getGivenName = (student: any) => String(student.full_name || "").trim().split(/\s+/).filter(Boolean).pop() || "";
    // BTV Đoàn khoa luôn xuất toàn bộ khoa; bộ lọc trên màn hình chỉ dùng để xem nhanh.
    const isFacultyExport = currentUser?.role === "faculty_secretary";
    const exportStudents = [...(isFacultyExport ? students : filteredReviewStudents)].sort((a, b) =>
      getGivenName(a).localeCompare(getGivenName(b), "vi", { sensitivity: "base" })
      || String(a.full_name || "").localeCompare(String(b.full_name || ""), "vi", { sensitivity: "base" }),
    );
    if (!exportStudents.length) return alert("Không có sinh viên phù hợp để xuất điểm ĐRL.");
    const XLSX = await import("xlsx");
    const semester = semesters.find((item) => item.id === reviewSemester);
    const semesterName = semester?.title || reviewSemester;
    const criteria = DRL_SECTIONS_FULL.flatMap((section) => section.items.map((item) => ({
      id: item.id,
      code: item.id.replace("_", "."),
    })));

    const parseScoreDetail = (submission: any): Record<string, unknown> => {
      if (submission?.scores_detail && typeof submission.scores_detail === "object") return submission.scores_detail;
      if (typeof submission?.scores_detail === "string") {
        try {
          const parsed = JSON.parse(submission.scores_detail);
          return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
          return {};
        }
      }
      return {};
    };
    const getClassScore = (submission: any) => {
      if (!submission || getDRLStatus(submission) === "Chưa nộp") return "";
      const rawStatus = String(submission.status || "").toLowerCase();
      const hasFinalScore = submission.final_score !== null && submission.final_score !== undefined && submission.final_score !== "";
      const hasOfficialScore = getDRLStatus(submission) === "Đã duyệt" && hasFinalScore;
      if (!isFacultyPendingSubmission(submission) && !hasOfficialScore && !rawStatus.includes("đã duyệt")) return "";
      const scoreDetail = parseScoreDetail(submission);
      return DRL_SECTIONS_FULL.reduce((total, section) => {
        const sectionTotal = section.items.reduce((sum, item) => sum + (Number(scoreDetail[item.id]) || 0), 0);
        return total + Math.min(sectionTotal, section.maxPoints);
      }, 0);
    };

    const summaryHeaders = ["STT", "MSSV", "Họ và tên", "Lớp", "Học kỳ", "Trạng thái", "Điểm tự chấm", "Điểm lớp chấm", "Điểm chính thức", "Xếp loại"];
    const toSummaryRow = (student: any, index: number) => {
      const submission = submissionsMap[`${student.mssv}_${reviewSemester}`];
      const status = isFacultyExport ? getFacultyStatusLabel(submission) : getDRLStatus(submission);
      const hasFinalScore = getDRLStatus(submission) === "Đã duyệt" && submission?.final_score !== null && submission?.final_score !== undefined && submission?.final_score !== "";
      const classScore = getClassScore(submission);
      const officialScore = hasFinalScore ? Number(submission.final_score) : "";
      return [
        index + 1,
        String(student.mssv || ""),
        String(student.full_name || ""),
        String(student.student_class || "Chưa phân lớp"),
        semesterName,
        status,
        submission?.self_score ?? "",
        classScore,
        officialScore,
        hasFinalScore ? getDrlClassification(submission.final_score) : "",
      ];
    };

    const summarySheet = XLSX.utils.aoa_to_sheet([summaryHeaders, ...exportStudents.map(toSummaryRow)]);
    summarySheet["!cols"] = [
      { wch: 6 }, { wch: 18 }, { wch: 30 }, { wch: 28 }, { wch: 24 },
      { wch: 18 }, { wch: 15 }, { wch: 15 }, { wch: 18 }, { wch: 15 },
    ];
    summarySheet["!autofilter"] = { ref: `A1:J${exportStudents.length + 1}` };

    const detailHeaders = ["STT", "MSSV", "Họ và tên", "Lớp", "Học kỳ", "Trạng thái", ...criteria.map((item) => item.code), "Tổng tự chấm", "Điểm lớp chấm", "Điểm chính thức", "Xếp loại"];
    const toDetailRow = (student: any, index: number) => {
      const submission = submissionsMap[`${student.mssv}_${reviewSemester}`];
      const status = isFacultyExport ? getFacultyStatusLabel(submission) : getDRLStatus(submission);
      const scoreDetail = parseScoreDetail(submission);
      const hasFinalScore = getDRLStatus(submission) === "Đã duyệt" && submission?.final_score !== null && submission?.final_score !== undefined && submission?.final_score !== "";
      return [
        index + 1,
        String(student.mssv || ""),
        String(student.full_name || ""),
        String(student.student_class || "Chưa phân lớp"),
        semesterName,
        status,
        ...criteria.map((item) => scoreDetail[item.id] ?? ""),
        submission?.self_score ?? "",
        getClassScore(submission),
        hasFinalScore ? Number(submission.final_score) : "",
        hasFinalScore ? getDrlClassification(submission.final_score) : "",
      ];
    };

    const detailCols = [
      { wch: 6 }, { wch: 18 }, { wch: 30 }, { wch: 28 }, { wch: 24 }, { wch: 18 },
      ...criteria.map(() => ({ wch: 7 })),
      { wch: 15 }, { wch: 15 }, { wch: 18 }, { wch: 15 },
    ];

    const workbook = XLSX.utils.book_new();
    if (isFacultyExport) {
      // Một workbook duy nhất: trang tổng hợp + một trang chi tiết cho từng chi đoàn.
      XLSX.utils.book_append_sheet(workbook, summarySheet, "Tong hop DRL");
      const groups = new Map<string, any[]>();
      exportStudents.forEach((student) => {
        const className = String(student.student_class || "Chưa phân lớp").trim() || "Chưa phân lớp";
        const current = groups.get(className) || [];
        current.push(student);
        groups.set(className, current);
      });
      const usedNames = new Set<string>(["Tong hop DRL"]);
      for (const [className, classRoster] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, "vi"))) {
        const baseName = className.replace(/[\\/*?:\[\]]/g, " ").trim().slice(0, 31) || "Chi doan";
        let sheetName = baseName;
        let suffix = 2;
        while (usedNames.has(sheetName)) {
          const suffixText = ` (${suffix++})`;
          sheetName = `${baseName.slice(0, 31 - suffixText.length)}${suffixText}`;
        }
        usedNames.add(sheetName);
        const sortedRoster = [...classRoster].sort((a, b) =>
          getGivenName(a).localeCompare(getGivenName(b), "vi", { sensitivity: "base" })
          || String(a.full_name || "").localeCompare(String(b.full_name || ""), "vi", { sensitivity: "base" }),
        );
        const sheet = XLSX.utils.aoa_to_sheet([detailHeaders, ...sortedRoster.map((student, index) => toDetailRow(student, index))]);
        sheet["!cols"] = detailCols;
        sheet["!autofilter"] = { ref: `A1:${XLSX.utils.encode_col(detailHeaders.length - 1)}${sortedRoster.length + 1}` };
        XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
      }
      XLSX.writeFile(workbook, `diem-drl-${safeExportName(reviewSemester)}-toan-khoa.xlsx`);
      return;
    }

    const detailRows = exportStudents.map(toDetailRow);
    const detailSheet = XLSX.utils.aoa_to_sheet([detailHeaders, ...detailRows]);
    detailSheet["!cols"] = detailCols;
    detailSheet["!autofilter"] = { ref: `A1:${XLSX.utils.encode_col(detailHeaders.length - 1)}${detailRows.length + 1}` };

    XLSX.utils.book_append_sheet(workbook, summarySheet, "Tong hop DRL");
    XLSX.utils.book_append_sheet(workbook, detailSheet, "Chi tiet DRL");
    const scopeName = reviewClass || "tat-ca-lop";
    XLSX.writeFile(workbook, `diem-drl-${safeExportName(reviewSemester)}-${safeExportName(scopeName)}.xlsx`);
  };

  const handleOpenEditStudent = (s: any) => {
    setEditingStudent(s);
    setEditFullName(s.full_name || "");
    setEditClass(s.student_class || "");
    setEditSoDoan(s.so_doan || "Đã nộp");
    setEditBirthPlace(s.birth_place || "");
    setEditUnionDate(s.union_date || "");
    setEditPartyDate(s.party_date || "");
    setEditChuaKetNap(Boolean(s.chua_ket_nap_doan));
    const sub = submissionsMap[`${s.mssv}_${reviewSemester}`];
    setEditDrlStatus(getDRLStatus(sub));
  };

  const handleStartInlineEdit = (s: any) => {
    setEditingMssv(s.mssv);
    setEditFullName(s.full_name || "");
    setEditClass(s.student_class || "");
    setEditSoDoan(s.so_doan || "Đã nộp");
    setEditBirthPlace(s.birth_place || "");
    setEditUnionDate(s.union_date || "");
    setEditPartyDate(s.party_date || "");
    setEditChuaKetNap(Boolean(s.chua_ket_nap_doan));
    const sub = submissionsMap[`${s.mssv}_${reviewSemester}`] || submissionsMap[s.mssv];
    setEditDrlStatus(getDRLStatus(sub));
  };

  const handleSaveStudentInlineOrModal = async (targetMssv?: string) => {
    const mssv = targetMssv || editingStudent?.mssv;
    if (!mssv) return;
    if (!editFullName.trim()) {
      alert("Vui lòng nhập họ và tên sinh viên.");
      return;
    }
    setEditSaving(true);
    try {
      const updateData = {
        full_name: editFullName.trim(),
        student_class: editClass.trim(),
        so_doan: editSoDoan,
        birth_place: editBirthPlace.trim(),
        union_date: editUnionDate,
        party_date: editPartyDate,
        chua_ket_nap_doan: editChuaKetNap,
      };

      const { error } = await supabase
        .from("students")
        .update(updateData)
        .eq("mssv", mssv);

      if (error) {
        alert("Lỗi khi cập nhật thông tin sinh viên: " + error.message);
        return;
      }

      // Cập nhật trạng thái phiếu ĐRL nếu thay đổi
      if (editDrlStatus) {
        const currentSub = submissionsMap[`${mssv}_${reviewSemester}`] || submissionsMap[mssv];
        if (editDrlStatus === "Chưa nộp") {
          await supabase.from("drl_submissions").delete().eq("mssv", mssv).eq("semester_id", reviewSemester);
          setSubmissionsMap(prev => {
            const next = { ...prev };
            delete next[`${mssv}_${reviewSemester}`];
            delete next[mssv];
            return next;
          });
        } else {
          const subData = {
            mssv,
            student_name: editFullName.trim(),
            student_class: editClass.trim(),
            semester_id: reviewSemester,
            status: editDrlStatus,
            self_score: currentSub?.self_score || 0,
            final_score: currentSub?.final_score || (editDrlStatus === "Đã duyệt" ? 80 : 0),
          };
          await supabase.from("drl_submissions").upsert([subData], { onConflict: "mssv,semester_id" });
          setSubmissionsMap(prev => ({
            ...prev,
            [`${mssv}_${reviewSemester}`]: subData,
            [mssv]: subData,
          }));
        }
      }

      setStudents(prev =>
        prev.map(s => s.mssv === mssv ? { ...s, ...updateData } : s)
      );
      setEditingStudent(null);
      setEditingMssv(null);
    } catch (err: any) {
      alert("Đã xảy ra lỗi: " + err.message);
    } finally {
      setEditSaving(false);
    }
  };

  const handleSaveEditStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSaveStudentInlineOrModal();
  };

  const handleDeleteSingleStudent = async (mssv: string, name: string) => {
    if (confirm(`Xác nhận xóa sinh viên: ${name} (MSSV: ${mssv})?`)) {
      await supabase.from("students").delete().eq("mssv", mssv);
      setStudents(students.filter((s) => s.mssv !== mssv));
    }
  };

  const handleDeleteAllStudents = async () => {
    if (confirm("CẢNH BÁO: XÓA TOÀN BỘ danh sách sinh viên?")) {
      await supabase.from("students").delete().neq("id", 0);
      setStudents([]);
      alert("Đã xóa sạch danh sách.");
    }
  };

  const handleSelectCriteria = (selectedCode: string) => {
    setEventCategoryCode(selectedCode);
    const item = EVENT_CRITERIA_OPTIONS.find((c) => c.code === selectedCode);
    if (item) setEventPoints(item.max);
  };

  const formatEventText = (cmd: string, value: string = "") => {
    document.execCommand(cmd, false, value);
  };

  const handleAddEvent = async () => {
    const criteriaItem = EVENT_CRITERIA_OPTIONS.find((c) => c.code === eventCategoryCode);
    const descHtml = await publishEditorImages(eventEditorRef.current);
    const coverUrl = await publishImage(eventCoverImage);
    setEventCoverImage(coverUrl);
    releasePreview(eventCoverImage);

    const newEvent = {
      id: "ev-" + Date.now().toString(),
      title: eventTitle,
      category: eventCategory,
      category_code: eventCategoryCode,
      category_label: criteriaItem?.label || eventCategoryCode,
      points: Number(eventPoints),
      time: eventTime || "07:30 - Ngày 30/08/2026",
      location: eventLocation,
      deadline: eventDeadline || "23:59 - Ngày 29/08/2026",
      description: packEventDescription(coverUrl, descHtml, eventDesc),
      lat: 10.0469,
      lng: 105.7681,
      gps_radius: "200",
    };

    const { error } = await supabase.from("events").insert([newEvent]);
    if (error) {
      alert("Lỗi: " + error.message);
    } else {
      alert("Đăng sự kiện thành công.");
      fetchAllData();
      setEventTitle("");
      setEventCoverImage("");
      setEventDesc("");
      if (eventEditorRef.current) eventEditorRef.current.innerHTML = "";
    }
  };

  const handleDeleteSingleEvent = async (id: string, title: string) => {
    if (confirm(`Xác nhận xóa sự kiện: "${title}"?`)) {
      await supabase.from("events").delete().eq("id", id);
      setEvents(events.filter((e) => e.id !== id));
    }
  };

  const handleDeleteAllEvents = async () => {
    if (confirm("Xóa tất cả sự kiện?")) {
      await supabase.from("events").delete().neq("id", "none");
      setEvents([]);
    }
  };

  const formatText = (cmd: string, value: string = "") => {
    document.execCommand(cmd, false, value);
  };

  const insertPostLink = () => {
    const url = window.prompt("Dán đường dẫn liên kết:", "https://");
    if (!url || !/^https?:\/\//i.test(url.trim())) return;
    formatText("createLink", url.trim());
  };

  const formatPostBlock = (tag: "h2" | "h3" | "p" | "blockquote") => {
    formatText("formatBlock", tag);
  };

  const handleAddPost = async () => {
    const contentHtml = await publishEditorImages(editorRef.current);
    const coverUrl = await publishImage(postCoverImage);
    setPostCoverImage(coverUrl);
    releasePreview(postCoverImage);
    const postData = {
      title: postTitle,
      category: postCategory,
      cover_image: coverUrl,
      content_html: contentHtml,
      content: editorRef.current ? editorRef.current.innerText : "",
      date: new Date().toLocaleDateString("vi-VN"),
    };

    if (editingPostId) {
      const { error } = await supabase.from("posts").update(postData).eq("id", editingPostId);
      if (error) {
        alert("Lỗi cập nhật: " + error.message);
      } else {
        alert("Cập nhật bài viết thành công!");
        setEditingPostId(null);
        setPostTitle("");
        setPostCoverImage("");
        if (editorRef.current) editorRef.current.innerHTML = "";
        fetchAllData();
      }
    } else {
      const { error } = await supabase.from("posts").insert([postData]);
      if (error) {
        alert("Lỗi xuất bản: " + error.message);
      } else {
        alert("Xuất bản bài viết thành công!");
        setPostTitle("");
        setPostCoverImage("");
        if (editorRef.current) editorRef.current.innerHTML = "";
        fetchAllData();
      }
    }
  };

  const handleStartEditPost = (p: any) => {
    setEditingPostId(p.id);
    setPostTitle(p.title || "");
    setPostCategory(p.category || "Xem gì hôm nay");
    setPostCoverImage(p.cover_image || "");
    if (editorRef.current) {
      editorRef.current.innerHTML = p.content_html || p.content || "";
    }
    const formEl = document.getElementById("post-form-section");
    if (formEl) {
      formEl.scrollIntoView({ behavior: "smooth" });
    }
  };

  const handleCancelEditPost = () => {
    setEditingPostId(null);
    setPostTitle("");
    setPostCoverImage("");
    if (editorRef.current) editorRef.current.innerHTML = "";
  };

  const handleDeleteSinglePost = async (id: number, title: string) => {
    if (confirm(`Xác nhận xóa bài viết: "${title}"?`)) {
      await supabase.from("posts").delete().eq("id", id);
      setPosts(posts.filter((p) => p.id !== id));
    }
  };

  const handleDeleteAllPosts = async () => {
    if (confirm("Xóa tất cả bài viết?")) {
      await supabase.from("posts").delete().neq("id", 0);
      setPosts([]);
    }
  };

  if (!currentUser) return null;

  return (
    <main className="min-h-screen bg-slate-100 py-3 sm:py-6 px-2 sm:px-4 lg:px-6 font-sans antialiased text-slate-800">
      <div className="max-w-[1480px] mx-auto">
        
        {/* HEADER TỐI GIẢN */}
        <div className="bg-white px-3.5 py-2.5 sm:px-5 sm:py-3.5 rounded-2xl shadow-xs border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 mb-4">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 w-full sm:w-auto sm:flex-1">
            {/* NÚT 3 GẠCH MỞ/THU MENU DỌC TRÊN MOBILE */}
            <button
              type="button"
              aria-label={isMobileNavOpen ? "Thu gọn menu quản trị" : "Mở menu quản trị"}
              aria-expanded={isMobileNavOpen}
              onClick={() => setIsMobileNavOpen((prev) => !prev)}
              className="lg:hidden flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#004A52] flex-shrink-0 transition cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {isMobileNavOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
            <Link href="/" className="min-w-0 flex-1 sm:flex-initial">
              <img
                src={siteImages.logo}
                alt="Logo Đoàn Khoa"
                className="h-7 sm:h-10 w-auto max-w-full object-contain object-left cursor-pointer"
              />
            </Link>
            <div className="hidden sm:block border-l border-slate-200 pl-3 min-w-0">
              <h1 className="text-base font-extrabold text-[#004A52] tracking-tight truncate">
                QUẢN TRỊ HỆ THỐNG
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                <span className="font-semibold text-slate-700">
                  {currentUser?.fullName?.replace(/\s*\([^)]*\)/g, "").trim() || "Ban Chấp hành Đoàn Khoa"}
                </span>
                <span className="mx-1 text-slate-300">•</span>
                <span className="text-[#007A87] font-medium">
                  {getAdminRoleLabel(currentUser?.role)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-2 border-t border-slate-100 sm:border-0 sm:pt-0 flex-shrink-0 whitespace-nowrap">
            <span className="sm:hidden text-[11px] font-bold text-[#004A52] truncate">
              Quản trị • {getAdminRoleLabel(currentUser?.role)}
            </span>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Link
                href="/"
                className="text-xs font-bold text-slate-600 hover:text-[#007A87] px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl hover:bg-slate-50 border border-slate-200 transition whitespace-nowrap"
              >
                Về trang chủ
              </Link>
              <button
                onClick={() => {
                  // Xóa phiên local trước để nút đăng xuất không bị kẹt khi server lỗi.
                  localStorage.removeItem("ctut_current_user");
                  sessionStorage.removeItem("ctut_current_user");
                  router.replace("/dang-nhap");
                  void supabase.auth.signOut({ scope: "local" });
                }}
                className="bg-red-50 text-red-600 hover:bg-red-100 text-xs font-bold px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border border-red-100 transition cursor-pointer whitespace-nowrap"
              >
                Đăng xuất
              </button>
            </div>
          </div>
        </div>

        <div className="lg:grid lg:grid-cols-[190px_minmax(0,1fr)] lg:items-start lg:gap-4">
        {/* BACKDROP MENU DỌC TRÊN MOBILE */}
        {isMobileNavOpen && (
          <div
            onClick={() => setIsMobileNavOpen(false)}
            className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          />
        )}

        {/* MENU DỌC: Ngăn kéo dọc bên trái trên mobile (nút 3 gạch), sidebar gọn cố định trên PC */}
        <nav data-content-editor={currentUser?.role === "content_editor" ? "true" : "false"}
          data-faculty-officer={isFacultyOfficerRole(currentUser?.role) ? "true" : "false"}
          inert={savingContent}
          aria-label="Menu quản trị"
          className={`${
            isMobileNavOpen
              ? "fixed inset-y-0 left-0 z-50 flex w-64 bg-white p-4 shadow-2xl overflow-y-auto"
              : "hidden"
          } lg:static lg:z-20 lg:flex lg:w-auto lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-white lg:p-2 lg:shadow-sm lg:sticky lg:top-3 flex-col gap-1`}
        >
          <div className="lg:hidden flex items-center justify-between pb-2.5 mb-2 border-b border-slate-100">
          <style>{`[data-content-editor="true"] > button:not([data-editor-visible]) { display: none; } [data-faculty-officer="true"] > button:not([data-faculty-visible]) { display: none; }`}</style>
            <span className="text-xs font-black text-[#004A52] uppercase">Menu quản trị</span>
            <button
              type="button"
              onClick={() => setIsMobileNavOpen(false)}
              className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-bold text-sm flex items-center justify-center"
            >
              ×
            </button>
          </div>
          <button data-faculty-visible="students"
            onClick={() => { setActiveTab("students"); setIsMobileNavOpen(false); }}
            className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
              activeTab === "students" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Quản lý Sinh viên & Lớp ({students.length})
          </button>

          <button
            onClick={() => { setActiveTab("about"); setIsMobileNavOpen(false); }}
            className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
              activeTab === "about" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Quản lý Giới thiệu
          </button>

          {currentUser?.role === "super_admin" && (
            <button
              data-faculty-visible="officers"
              onClick={() => { setActiveTab("officers"); setIsMobileNavOpen(false); }}
              className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
                activeTab === "officers" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Cán bộ BCH Chi đoàn ({officers.length})
            </button>
          )}

          {currentUser?.role === "super_admin" && (
            <button
              onClick={() => { setActiveTab("media"); setIsMobileNavOpen(false); }}
              className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
                activeTab === "media" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Media
            </button>
          )}

          <button
            onClick={() => { setActiveTab("semesters"); setIsMobileNavOpen(false); }}
            className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
              activeTab === "semesters" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Quản lý Học kỳ ĐRL
          </button>

          <button data-faculty-visible="review"
            onClick={() => { setActiveTab("review"); setIsMobileNavOpen(false); }}
            className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
              activeTab === "review" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            {isFacultyOfficerRole(currentUser?.role) ? "Duyệt ĐRL Đoàn khoa" : "Duyệt ĐRL Chi đoàn"}
          </button>

          <button
            onClick={() => { setActiveTab("events"); setIsMobileNavOpen(false); }}
            className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
              activeTab === "events" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Sự kiện & Điểm danh ({events.length})
          </button>

          <button data-editor-visible="posts"
            onClick={() => { setActiveTab("posts"); setIsMobileNavOpen(false); }}
            className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
              activeTab === "posts" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Bài viết & Chuyên mục ({posts.length})
          </button>

          <button
            onClick={() => { setActiveTab("support"); setIsMobileNavOpen(false); }}
            className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
              activeTab === "support" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Hỗ trợ sinh viên ({supportRequests.filter((request) => request.status === "new").length})
          </button>

          <button data-editor-visible="banners"
            onClick={() => { setActiveTab("banners"); setIsMobileNavOpen(false); }}
            className={`w-full px-2.5 py-2 rounded-xl font-bold text-[11px] text-left transition cursor-pointer ${
              activeTab === "banners" ? "bg-[#EE6425] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Quản lý Banner ({banners.length})
          </button>
        </nav>

        <section className="min-w-0">

        {/* TAB 1: SINH VIÊN */}
        {activeTab === "students" && (
          <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-4 items-start">
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <form onSubmit={addClass} className="space-y-1.5 border-b border-slate-100 pb-3">
                <label htmlFor="new-class" className="text-xs font-bold text-[#004A52]">Thêm lớp học</label>
                <div className="flex gap-1.5">
                  <input id="new-class" required value={newClass} onChange={e => setNewClass(e.target.value)} placeholder="Tên lớp học" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]" />
                  <button disabled={addingClass || !newClass.trim()} className="rounded-xl bg-[#007A87] px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50 whitespace-nowrap">{addingClass ? "Lưu…" : "Thêm"}</button>
                </div>
              </form>
              <div className="space-y-1.5 border-b border-slate-100 pb-3">
                <h3 className="text-xs font-bold text-[#004A52]">Danh sách lớp học ({classNames.length})</h3>
                {classNames.length === 0 ? <p className="text-[11px] text-slate-400">Chưa có lớp học.</p> : classNames.map((name) => (
                  <div key={name} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px]">
                    <span className="min-w-0 truncate font-semibold text-slate-700">{name}</span>
                    <button type="button" onClick={() => handleRenameClass(name)} className="shrink-0 font-bold text-[#007A87] hover:underline">Sửa</button>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 gap-2">
                <h3 className="text-xs font-bold text-[#004A52]">Thêm sinh viên</h3>
                <button
                  type="button"
                  onClick={handleDownloadSampleTemplate}
                  className="text-[11px] font-bold text-[#007A87] hover:underline bg-teal-50 px-2 py-1 rounded-md border border-teal-200 whitespace-nowrap"
                >
                  Form Excel mẫu
                </button>
              </div>

              <label className="block text-[11px] font-bold text-slate-700">
                Lớp nhận sinh viên *
                <select required value={enrollmentClass} onChange={e => setEnrollmentClass(e.target.value)} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                  <option value="">Chọn lớp học</option>
                  {classNames.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <fieldset disabled={!enrollmentClass} className="space-y-3 disabled:opacity-60">
              <div className="hidden grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl text-[11px] font-bold text-slate-600">
                <button type="button" onClick={() => setStudentInputMode("paste")} className={`py-1 rounded-lg transition ${studentInputMode === "paste" ? "bg-white text-[#EE6425] shadow-xs" : ""}`}>Excel</button>
                <button type="button" onClick={() => setStudentInputMode("manual")} className={`py-1 rounded-lg transition ${studentInputMode === "manual" ? "bg-white text-[#EE6425] shadow-xs" : ""}`}>Thủ công</button>
                <button type="button" onClick={() => setStudentInputMode("file")} className={`py-1 rounded-lg transition ${studentInputMode === "file" ? "bg-white text-[#EE6425] shadow-xs" : ""}`}>Tải file</button>
              </div>

              {studentInputMode === "paste" && (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-500 leading-snug">Chỉ nhập Excel theo đúng file mẫu vào lớp đã chọn.</p>
                  <textarea
                    rows={4}
                    value={pasteData}
                    onChange={(e) => setPasteData(e.target.value)}
                    placeholder="CNDT2411081	Phạm Thái Minh Đăng"
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-[11px] font-mono bg-white outline-none focus:border-[#EE6425]"
                  ></textarea>
                  <button type="button" onClick={handleProcessPasteData} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 rounded-xl transition text-[11px] uppercase shadow">
                    Lưu danh sách sinh viên
                  </button>
                </div>
              )}

              {studentInputMode === "manual" && (
                <form onSubmit={handleAddManualStudent} className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">MSSV *</label>
                      <input type="text" required value={manualMssv} onChange={(e) => setManualMssv(e.target.value)} placeholder="CNDT2411081" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono uppercase outline-none" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Họ và tên *</label>
                      <input type="text" required value={manualFullName} onChange={(e) => setManualFullName(e.target.value)} placeholder="Phạm Thái Minh Đăng" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Nơi sinh</label>
                      <input type="text" value={manualBirthPlace} onChange={(e) => setManualBirthPlace(e.target.value)} placeholder="Cần Thơ" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Sổ Đoàn</label>
                      <select value={manualSoDoan} onChange={(e) => setManualSoDoan(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white">
                        <option value="Đã nộp">Đã nộp</option>
                        <option value="Chưa nộp">Chưa nộp</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Ngày vào Đoàn</label>
                      <input type="date" value={manualUnionDate} onChange={(e) => setManualUnionDate(e.target.value)} className="w-full border border-slate-300 rounded-xl px-2 py-2 text-xs outline-none" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Ngày vào Đảng</label>
                      <input type="date" value={manualPartyDate} onChange={(e) => setManualPartyDate(e.target.value)} className="w-full border border-slate-300 rounded-xl px-2 py-2 text-xs outline-none" />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input type="checkbox" id="chuaDoan" checked={manualChuaKetNap} onChange={(e) => setManualChuaKetNap(e.target.checked)} className="rounded" />
                    <label htmlFor="chuaDoan" className="text-xs font-semibold text-slate-700 cursor-pointer">Chưa kết nạp Đoàn</label>
                  </div>

                  <button type="submit" className="w-full bg-[#007A87] hover:bg-[#005a63] text-white font-bold py-2.5 rounded-xl transition text-xs uppercase shadow mt-1">
                    Thêm sinh viên này
                  </button>
                </form>
              )}

              {studentInputMode === "file" && (
                <div className="space-y-3 p-4 bg-slate-50 border border-dashed border-slate-300 rounded-2xl text-center">
                  <p className="text-xs font-bold text-slate-700">Chỉ nhận file Excel (.xlsx, .xls) theo đúng file mẫu. Danh sách trong lớp đã chọn sẽ được thay thế bằng file mới.</p>
                  <input disabled={importingStudents} type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="w-full text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:font-bold file:bg-[#EE6425] file:text-white cursor-pointer disabled:opacity-50" />
                  {importingStudents && <p className="text-xs font-bold text-[#007A87]">Đang đọc và nhập danh sách...</p>}
                  {studentImportReport && !importingStudents && (
                    <div className={`rounded-xl border p-3 text-left text-[11px] ${studentImportReport.success > 0 ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>
                      <div className="font-black uppercase">Kết quả nhập file</div>
                      <div className="mt-1 grid grid-cols-2 gap-1">
                        <span>Tổng số dòng: <strong>{studentImportReport.total}</strong></span>
                        <span>Thành công: <strong>{studentImportReport.success}</strong></span>
                        <span>Thêm mới: <strong>{studentImportReport.created}</strong></span>
                        <span>Cập nhật: <strong>{studentImportReport.updated}</strong></span>
                        <span>Bỏ qua/lỗi: <strong>{studentImportReport.errors.length}</strong></span>
                      </div>
                      {studentImportReport.errors.length > 0 && (
                        <details className="mt-2">
                          <summary className="cursor-pointer font-bold">Xem chi tiết lỗi</summary>
                          <ul className="mt-1 list-disc space-y-1 pl-4">
                            {studentImportReport.errors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}
                          </ul>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              )}
              </fieldset>
            </div>

            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-sm min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5 pb-3 border-b border-slate-200">
                <h2 className="text-sm sm:text-base font-bold text-[#004A52]">
                  Danh sách sinh viên ({visibleStudents.length})
                </h2>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button type="button" disabled={!visibleStudents.length} onClick={handleExportStudentList} className="rounded-xl border border-[#007A87]/25 bg-teal-50 px-3 py-2 text-[11px] font-bold text-[#00636D] transition hover:bg-teal-100 disabled:opacity-40">
                    Xuất danh sách sinh viên
                  </button>
                  {students.length > 0 && !studentClassFilter && !studentSearch && (
                    <button onClick={handleDeleteAllStudents} className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow transition hover:bg-red-700">
                      Xóa tất cả danh sách
                    </button>
                  )}
                </div>
              </div>

              {/* BỘ LỌC LỚP, CHỌN TRẠNG THÁI PHIẾU ĐRL & TÌM KIẾM SINH VIÊN */}
              <div className="grid grid-cols-1 gap-2.5 mb-4 sm:grid-cols-2 xl:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Lọc theo lớp học</label>
                  <select
                    value={studentClassFilter}
                    onChange={e => setStudentClassFilter(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#EE6425]"
                  >
                    <option value="">Tất cả lớp ({students.length})</option>
                    {classNames.map(name => {
                      const count = students.filter(s => s.student_class?.trim() === name).length;
                      return <option key={name} value={name}>{name} ({count})</option>;
                    })}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Học kỳ xuất ĐRL</label>
                  <select
                    value={reviewSemester}
                    onChange={e => setReviewSemester(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#EE6425]"
                  >
                    {semesters.length ? semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.title}</option>) : <option value={reviewSemester}>{reviewSemester}</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Chọn phiếu ĐRL</label>
                  <select
                    value={studentDrlFilter}
                    onChange={e => setStudentDrlFilter(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#EE6425]"
                  >
                    <option value="Tất cả">Tất cả trạng thái</option>
                    <option value="Chưa nộp">Chưa nộp</option>
                    <option value="Đã nộp">Đã nộp phiếu</option>
                    <option value="Đã duyệt">Đã duyệt</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Tìm kiếm sinh viên</label>
                  <input
                    type="text"
                    placeholder="Tìm theo MSSV hoặc họ tên..."
                    value={studentSearch}
                    onChange={e => setStudentSearch(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#EE6425]"
                  />
                </div>
              </div>

              {visibleStudents.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  {students.length === 0 ? "Chưa có sinh viên nào." : "Không tìm thấy sinh viên nào phù hợp với bộ lọc."}
                </div>
              ) : (
                <>
                  {/* GIAO DIỆN THẺ GỌN TRÊN MOBILE (CUỘN RIÊNG PHẦN DANH SÁCH) */}
                  <div className="md:hidden space-y-2.5 max-h-[65vh] overflow-y-auto pr-1">
                    {visibleStudents.map((s, idx) => {
                      const isEditing = editingMssv === s.mssv;
                      const sub = submissionsMap[`${s.mssv}_${reviewSemester}`];
                      const drlStatus = getDRLStatus(sub);

                      if (isEditing) {
                        return (
                          <div key={s.mssv || idx} className="p-3 rounded-xl bg-orange-50/80 border border-[#EE6425]/50 space-y-2 text-xs">
                            <div className="flex justify-between items-center">
                              <span className="font-bold text-[#007A87]">{s.mssv}</span>
                              <div className="space-x-2">
                                <button type="button" disabled={editSaving} onClick={() => handleSaveStudentInlineOrModal(s.mssv)} className="text-emerald-700 font-bold">
                                  {editSaving ? "Đang lưu..." : "Lưu"}
                                </button>
                                <button type="button" onClick={() => setEditingMssv(null)} className="text-slate-500 font-bold">Hủy</button>
                              </div>
                            </div>
                            <input type="text" value={editFullName} onChange={e => setEditFullName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white font-bold" placeholder="Họ và tên" />
                            <div className="grid grid-cols-2 gap-2">
                              <select value={editClass} onChange={e => setEditClass(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white">
                                {classNames.map(name => <option key={name} value={name}>{name}</option>)}
                              </select>
                              <input type="text" value={editBirthPlace} onChange={e => setEditBirthPlace(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white" placeholder="Nơi sinh" />
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <select value={editSoDoan} onChange={e => setEditSoDoan(e.target.value)} className="border border-slate-300 rounded-lg px-1.5 py-1.5 text-xs bg-white">
                                <option value="Đã nộp">Đã nộp</option>
                                <option value="Chưa nộp">Chưa nộp</option>
                              </select>
                              <select value={editDrlStatus} onChange={e => setEditDrlStatus(e.target.value)} className="border border-slate-300 rounded-lg px-1.5 py-1.5 text-xs bg-white">
                                <option value="Chưa nộp">Chưa nộp</option>
                                <option value="Đã nộp">Đã nộp</option>
                                <option value="Đã duyệt">Đã duyệt</option>
                              </select>
                              <input type="date" value={editUnionDate} onChange={e => setEditUnionDate(e.target.value)} className="border border-slate-300 rounded-lg px-1 py-1.5 text-[11px] bg-white" />
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={s.mssv || idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800">{s.full_name}</div>
                              <div className="font-mono font-bold text-[#007A87] text-[11px]">{s.mssv} • <span className="font-sans font-normal text-slate-600">{s.student_class}</span></div>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <button type="button" onClick={() => handleStartInlineEdit(s)} className="text-[#007A87] font-bold">Sửa</button>
                              <button type="button" onClick={() => handleDeleteSingleStudent(s.mssv, s.full_name)} className="text-red-600 font-bold">Xóa</button>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-slate-600 pt-1 border-t border-slate-200/70">
                            <span>Nơi sinh: <strong className="text-slate-700">{s.birth_place || "—"}</strong></span>
                            <span>
                              Sổ Đoàn:{" "}
                              <span className={`inline-block whitespace-nowrap px-2 py-0.5 rounded font-bold text-[10px] ${s.so_doan === "Đã nộp" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
                                {s.so_doan || "Chưa nộp"}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              ĐRL: <DRLStatusBadge status={drlStatus} size="sm" />
                            </span>
                            <span>
                              {s.chua_ket_nap_doan ? <span className="text-red-600 font-bold">Chưa vào Đoàn</span> : `Đoàn: ${s.union_date || "Có"}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* GIAO DIỆN BẢNG ĐẦY ĐỦ TRÊN PC (HIỂN THỊ TRỌN VẸN KHÔNG KÉO NGANG, CUỘN RIÊNG DANH SÁCH) */}
                  <div className="hidden md:block max-h-[calc(100vh-260px)] min-h-[380px] overflow-y-auto pr-1">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 sticky top-0 z-10 shadow-2xs">
                        <tr>
                          <th className="py-2 px-1.5 whitespace-nowrap">MSSV</th>
                          <th className="py-2 px-1.5">Họ và tên</th>
                          <th className="py-2 px-1.5">Lớp</th>
                          <th className="py-2 px-1.5 whitespace-nowrap">Nơi sinh</th>
                          <th className="py-2 px-1.5 whitespace-nowrap">Sổ Đoàn</th>
                          <th className="py-2 px-1.5 whitespace-nowrap">Phiếu ĐRL</th>
                          <th className="py-2 px-1.5 whitespace-nowrap">Đoàn/Đảng</th>
                          <th className="py-2 px-1.5 text-center whitespace-nowrap">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleStudents.map((s, idx) => {
                          const isEditing = editingMssv === s.mssv;
                          const sub = submissionsMap[`${s.mssv}_${reviewSemester}`];
                          const drlStatus = getDRLStatus(sub);

                          if (isEditing) {
                            return (
                              <tr key={s.mssv || idx} className="bg-orange-50/80 border-2 border-[#EE6425]/50">
                                <td className="py-1.5 px-1.5 font-bold text-[#007A87] whitespace-nowrap">{s.mssv}</td>
                                <td className="py-1.5 px-1">
                                  <input
                                    type="text"
                                    required
                                    value={editFullName}
                                    onChange={e => setEditFullName(e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg px-1.5 py-1 text-[11px] outline-none focus:border-[#EE6425] bg-white font-bold text-slate-800"
                                    placeholder="Họ và tên..."
                                  />
                                </td>
                                <td className="py-1.5 px-1">
                                  <select
                                    value={editClass}
                                    onChange={e => setEditClass(e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg px-1 py-1 text-[11px] outline-none bg-white focus:border-[#EE6425]"
                                  >
                                    {classNames.map(name => (
                                      <option key={name} value={name}>{name}</option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-1.5 px-1">
                                  <input
                                    type="text"
                                    value={editBirthPlace}
                                    onChange={e => setEditBirthPlace(e.target.value)}
                                    className="w-20 border border-slate-300 rounded-lg px-1.5 py-1 text-[11px] outline-none bg-white focus:border-[#EE6425]"
                                    placeholder="Nơi sinh"
                                  />
                                </td>
                                <td className="py-1.5 px-1">
                                  <select
                                    value={editSoDoan}
                                    onChange={e => setEditSoDoan(e.target.value)}
                                    className="border border-slate-300 rounded-lg px-1 py-1 text-[11px] outline-none bg-white focus:border-[#EE6425]"
                                  >
                                    <option value="Đã nộp">Đã nộp</option>
                                    <option value="Chưa nộp">Chưa nộp</option>
                                  </select>
                                </td>
                                <td className="py-1.5 px-1">
                                  <select
                                    value={editDrlStatus}
                                    onChange={e => setEditDrlStatus(e.target.value)}
                                    className="border border-slate-300 rounded-lg px-1 py-1 text-[11px] outline-none bg-white focus:border-[#EE6425]"
                                  >
                                    <option value="Chưa nộp">Chưa nộp</option>
                                    <option value="Đã nộp">Đã nộp</option>
                                    <option value="Đã duyệt">Đã duyệt</option>
                                  </select>
                                </td>
                                <td className="py-1.5 px-1">
                                  <input
                                    type="date"
                                    value={editUnionDate}
                                    onChange={e => setEditUnionDate(e.target.value)}
                                    className="border border-slate-300 rounded-lg px-1 py-1 text-[11px] outline-none bg-white focus:border-[#EE6425]"
                                  />
                                </td>
                                <td className="py-1.5 px-1.5 text-center whitespace-nowrap space-x-1.5">
                                  <button
                                    type="button"
                                    disabled={editSaving}
                                    onClick={() => handleSaveStudentInlineOrModal(s.mssv)}
                                    className="text-emerald-700 hover:text-emerald-900 font-bold hover:underline cursor-pointer disabled:opacity-50"
                                  >
                                    {editSaving ? "Lưu..." : "Lưu"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMssv(null)}
                                    className="text-slate-500 hover:text-slate-700 font-bold hover:underline cursor-pointer"
                                  >
                                    Hủy
                                  </button>
                                </td>
                              </tr>
                            );
                          }

                          return (
                            <tr key={s.mssv || idx} className="hover:bg-slate-50">
                              <td className="py-2 px-1.5 font-bold text-[#007A87] whitespace-nowrap">{s.mssv}</td>
                              <td className="py-2 px-1.5 font-medium text-slate-800">{s.full_name}</td>
                              <td className="py-2 px-1.5 text-slate-600">{s.student_class}</td>
                              <td className="py-2 px-1.5 text-slate-600 whitespace-nowrap">{s.birth_place || "—"}</td>
                              <td className="py-2 px-1.5 whitespace-nowrap">
                                <span className={`inline-block whitespace-nowrap px-2 py-0.5 rounded font-bold text-[10px] ${s.so_doan === "Đã nộp" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
                                  {s.so_doan || "Chưa nộp"}
                                </span>
                              </td>
                              <td className="py-2 px-1.5 whitespace-nowrap">
                                <DRLStatusBadge status={drlStatus} size="sm" />
                              </td>
                              <td className="py-2 px-1.5 text-[11px] text-slate-500 whitespace-nowrap">
                                {s.chua_ket_nap_doan ? <span className="text-red-600 font-bold">Chưa vào Đoàn</span> : `${s.union_date || "Có"}`}
                              </td>
                              <td className="py-2 px-1.5 text-center whitespace-nowrap space-x-2">
                                <button
                                  type="button"
                                  onClick={() => handleStartInlineEdit(s)}
                                  className="text-[#007A87] hover:text-[#005a63] font-bold hover:underline cursor-pointer"
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSingleStudent(s.mssv, s.full_name)}
                                  className="text-red-600 hover:text-red-800 font-bold hover:underline cursor-pointer"
                                >
                                  Xóa
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* MODAL POPUP CHỈNH SỬA SINH VIÊN TRỰC TIẾP */}
            {editingStudent && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
                <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
                    <div>
                      <h3 className="font-extrabold text-sm sm:text-base text-slate-800">
                        Chỉnh sửa thông tin sinh viên
                      </h3>
                      <p className="text-xs text-[#007A87] font-bold mt-0.5">
                        MSSV: {editingStudent.mssv}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingStudent(null)}
                      className="text-slate-400 hover:text-slate-600 text-sm font-bold px-2.5 py-1 rounded-lg hover:bg-slate-200 transition"
                    >
                      Đóng
                    </button>
                  </div>

                  <form onSubmit={handleSaveEditStudent} className="p-5 space-y-3.5 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Họ và tên sinh viên *</label>
                      <input
                        type="text"
                        required
                        value={editFullName}
                        onChange={e => setEditFullName(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#EE6425]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Lớp học</label>
                        <select
                          value={editClass}
                          onChange={e => setEditClass(e.target.value)}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white focus:border-[#EE6425]"
                        >
                          <option value="">Chọn lớp</option>
                          {classNames.map(name => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Tình trạng Sổ Đoàn</label>
                        <select
                          value={editSoDoan}
                          onChange={e => setEditSoDoan(e.target.value)}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white focus:border-[#EE6425]"
                        >
                          <option value="Đã nộp">Đã nộp</option>
                          <option value="Chưa nộp">Chưa nộp</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Phiếu ĐRL</label>
                        <select
                          value={editDrlStatus}
                          onChange={e => setEditDrlStatus(e.target.value)}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white focus:border-[#EE6425]"
                        >
                          <option value="Chưa nộp">Chưa nộp</option>
                          <option value="Đã nộp">Đã nộp</option>
                          <option value="Đã duyệt">Đã duyệt</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Quê quán / Nơi sinh</label>
                      <input
                        type="text"
                        value={editBirthPlace}
                        onChange={e => setEditBirthPlace(e.target.value)}
                        placeholder="Cần Thơ"
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#EE6425]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Ngày vào Đoàn</label>
                        <input
                          type="date"
                          value={editUnionDate}
                          onChange={e => setEditUnionDate(e.target.value)}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#EE6425]"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Ngày vào Đảng</label>
                        <input
                          type="date"
                          value={editPartyDate}
                          onChange={e => setEditPartyDate(e.target.value)}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#EE6425]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="checkbox"
                        id="editChuaDoan"
                        checked={editChuaKetNap}
                        onChange={e => setEditChuaKetNap(e.target.checked)}
                        className="rounded"
                      />
                      <label htmlFor="editChuaDoan" className="text-xs font-semibold text-slate-700 cursor-pointer">
                        Chưa kết nạp Đoàn
                      </label>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setEditingStudent(null)}
                        className="px-4 py-2 rounded-xl font-bold text-slate-500 hover:bg-slate-100 transition cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={editSaving}
                        className="bg-[#007A87] hover:bg-[#005a63] text-white px-5 py-2 rounded-xl font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        {editSaving ? "Đang lưu..." : "Lưu thay đổi"}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MEDIA: chỉ Admin Tối Cao được cấu hình */}
        {activeTab === "media" && currentUser?.role === "super_admin" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
            <div className="max-w-3xl">
              <span className="rounded-full bg-teal-50 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#007A87]">Media</span>
              <h2 className="mt-3 text-xl font-black text-[#004A52]">Media Storage API</h2>
              <p className="mt-2 text-xs leading-5 text-slate-500">Toàn bộ ảnh đại diện, minh chứng, bài viết, sự kiện, banner và mã QR mới đều được lưu qua media.khanhduy.id.vn. Tệp cũ vẫn giữ nguyên đường dẫn hiện tại.</p>

              <div className="mt-6 grid gap-3">
                <button
                  type="button"
                  className="rounded-2xl border border-[#007A87] bg-teal-50 p-5 text-left ring-2 ring-teal-100"
                >
                  <div className="flex items-center justify-between gap-3">
                    <strong className="text-sm text-[#004A52]">media.khanhduy.id.vn</strong>
                    <span className="h-4 w-4 rounded-full border-4 border-[#007A87] bg-white" />
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-500">API v1 với các nhóm avatar, minhchung và web. API key chỉ được sử dụng phía máy chủ.</p>
                </button>
              </div>

              <div className="mt-5 flex flex-col gap-3 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-slate-600">Đang sử dụng: <strong className="text-[#004A52]">Media Storage API</strong></p>
                <button type="button" disabled={savingMediaStorage} onClick={saveMediaStorage} className="rounded-xl bg-[#EE6425] px-5 py-2.5 text-xs font-black text-white shadow transition hover:bg-[#d85216] disabled:opacity-50">
                  {savingMediaStorage ? "Đang lưu..." : "Lưu cấu hình Media"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: QUẢN LÝ GIỚI THIỆU (ĐOÀN KHOA & LIÊN CHI HỘI) */}
        {activeTab === "about" && (
          <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-[#004A52]">
                  SOẠN THẢO TRANG {getAboutLabel(aboutTargetKey).toUpperCase()}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Chọn phần muốn chỉnh sửa nội dung bên dưới.</p>
              </div>

              {/* Chuyển đổi nội dung các đơn vị */}
              <div inert={savingContent} className="flex flex-wrap gap-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setAboutTargetKey("about_doankhoa")}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                    aboutTargetKey === "about_doankhoa" ? "bg-[#EE6425] text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Đoàn khoa KTCK
                </button>
                <button
                  type="button"
                  onClick={() => setAboutTargetKey("about_lienchihoi")}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                    aboutTargetKey === "about_lienchihoi" ? "bg-[#EE6425] text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Liên chi hội KTCK
                </button>
                <button
                  type="button"
                  onClick={() => setAboutTargetKey("about_truyenthong_sukien")}
                  className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                    aboutTargetKey === "about_truyenthong_sukien" ? "bg-[#EE6425] text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Ban Truyền thông và Sự kiện
                </button>
              </div>
            </div>

            <form inert={savingContent} aria-busy={savingContent} onSubmit={e => saveContent(e, handleSaveAboutUs)} className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5 p-2 bg-slate-50 border border-slate-300 rounded-t-xl text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    const selection = window.getSelection();
                    if (!selection || selection.rangeCount === 0) return;
                    const range = selection.getRangeAt(0);
                    const b = document.createElement("strong");
                    b.appendChild(range.extractContents());
                    range.insertNode(b);
                  }}
                  className="px-3 py-1 bg-white border border-slate-200 rounded font-black hover:bg-slate-100"
                >
                  In đậm (B)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const selection = window.getSelection();
                    if (!selection || selection.rangeCount === 0) return;
                    const range = selection.getRangeAt(0);
                    const em = document.createElement("em");
                    em.appendChild(range.extractContents());
                    range.insertNode(em);
                  }}
                  className="px-3 py-1 bg-white border border-slate-200 rounded italic hover:bg-slate-100"
                >
                  In nghiêng (I)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (aboutEditorRef.current) {
                      const h2 = document.createElement("h2");
                      h2.style.fontSize = "20px";
                      h2.style.fontWeight = "bold";
                      h2.style.color = "#004A52";
                      h2.style.margin = "12px 0";
                      h2.textContent = "Tiêu đề lớn";
                      aboutEditorRef.current.appendChild(h2);
                    }
                  }}
                  className="px-3 py-1 bg-white border border-slate-200 rounded font-bold hover:bg-slate-100"
                >
                  + Tiêu đề lớn
                </button>
                <label className="px-3 py-1 bg-orange-50 text-[#EE6425] border border-orange-200 rounded cursor-pointer font-bold hover:bg-orange-100">
                  Chèn hình ảnh
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => insertImage(e.currentTarget, aboutEditorRef.current)}
                    className="hidden"
                  />
                </label>
              </div>

              <div
                ref={aboutEditorRef}
                contentEditable
                className="w-full min-h-[350px] border border-t-0 border-slate-300 rounded-b-xl p-5 text-sm outline-none bg-white leading-relaxed"
              ></div>

              <button
                type="submit"
                className="bg-[#EE6425] hover:bg-[#d85216] text-white font-bold px-8 py-3 rounded-xl text-xs uppercase shadow transition"
              >
                {savingContent ? "Đang lưu…" : `Lưu nội dung (${getAboutLabel(aboutTargetKey)})`}
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: CÁN BỘ BCH */}
        {activeTab === "officers" && currentUser?.role === "super_admin" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {currentUser?.role === "super_admin" && <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                  <h2 className="text-base font-bold text-[#004A52]">Tạo tài khoản riêng</h2>
                  <p className="text-xs text-slate-500">Tài khoản BTV Đoàn khoa độc lập với tài khoản cán bộ Chi đoàn và có quyền duyệt ĐRL toàn khoa.</p>
              <form onSubmit={handleCreateOfficer} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOfficerType("branch")}
                    className={`rounded-xl border px-3 py-2 text-left text-[11px] font-bold transition ${officerType === "branch" ? "border-[#EE6425] bg-orange-50 text-[#EE6425]" : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-white"}`}
                  >
                    Cán bộ Chi đoàn
                    <span className="mt-0.5 block text-[10px] font-medium opacity-75">Quản lý một lớp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfficerType("faculty_secretary")}
                    className={`rounded-xl border px-3 py-2 text-left text-[11px] font-bold transition ${officerType === "faculty_secretary" ? "border-[#007A87] bg-teal-50 text-[#007A87]" : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-white"}`}
                  >
                    BTV Đoàn khoa
                    <span className="mt-0.5 block text-[10px] font-medium opacity-75">Duyệt ĐRL toàn khoa</span>
                  </button>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tên tài khoản đăng nhập *</label>
                  <input type="text" required value={officerUser} onChange={(e) => setOfficerUser(e.target.value)} placeholder="VD: bch_tdhk24..." className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#004A52]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Họ tên Cán bộ / Chức vụ *</label>
                  <input type="text" required value={officerName} onChange={(e) => setOfficerName(e.target.value)} placeholder="VD: Nguyễn Văn A (Bí thư)" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#004A52]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Loại tài khoản *</label>
                  <select value={officerType} onChange={(e) => setOfficerType(e.target.value as "branch" | "faculty_secretary" | "editor")} className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#004A52] bg-white">
                    <option value="branch">Bí thư / BCH Chi đoàn (quản lý một lớp)</option>
                    <option value="faculty_secretary">BTV Đoàn khoa (quản lý toàn khoa, duyệt ĐRL)</option>
                    <option value="editor">Ban biên tập (chỉ đăng bài viết)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Gán lớp / Chi đoàn quản lý {officerType === "branch" ? "*" : "(không áp dụng)"}</label>
                  <select
                    required={officerType === "branch"}
                    disabled={officerType !== "branch"}
                    value={officerClass}
                    onChange={(e) => setOfficerClass(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#004A52] bg-white"
                  >
                    <option value="">-- Chọn lớp cho cán bộ quản lý --</option>
                    {classNames.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {officerType === "editor"
                      ? "Tài khoản không gắn với chi đoàn, chỉ quản lý bài viết."
                      : officerType === "faculty_secretary"
                        ? "BTV Đoàn khoa xem minh chứng, duyệt từng sinh viên hoặc duyệt nhanh toàn bộ chi đoàn."
                        : "Cán bộ này chỉ thấy và chấm điểm rèn luyện cho sinh viên thuộc lớp được chọn."}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mật khẩu cấp *</label>
                  <input type="password" required value={officerPass} onChange={(e) => setOfficerPass(e.target.value)} placeholder="Mật khẩu cán bộ" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#004A52]" />
                </div>
                <button type="submit" className="w-full bg-[#004A52] hover:bg-[#00343a] text-white font-bold py-2.5 rounded-xl transition text-xs uppercase shadow">
                  {officerType === "editor" ? "Cấp tài khoản Ban biên tập" : officerType === "faculty_secretary" ? "Cấp tài khoản BTV Đoàn khoa" : "Cấp tài khoản Chi đoàn"}
                </button>
              </form>
            </div>}

            <div className={currentUser?.role === "super_admin" ? "lg:col-span-7 bg-white p-3.5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm" : "lg:col-span-12 bg-white p-3.5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm"}>
              <h2 className="text-base font-bold text-[#004A52] mb-4">Danh sách tài khoản cán bộ Đoàn ({officers.length})</h2>
              {officers.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">Chưa có tài khoản cán bộ nào.</p>
              ) : (
                <div className="overflow-x-auto -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
                  <table className="w-full text-left text-xs min-w-[520px]">
                    <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                      <tr>
                        <th className="p-2.5">Tài khoản</th>
                        <th className="p-2.5">Cán bộ</th>
                        <th className="p-2.5">Phạm vi / chức năng</th>
                        <th className="p-2.5">Mật khẩu</th>
                        <th className="p-2.5 text-center">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {officers.map((off) => (
                        <tr key={off.id} className="hover:bg-slate-50">
                          <td className="p-2.5 font-bold text-[#007A87]">{off.username}</td>
                          <td className="p-2.5 font-medium text-slate-800">{off.full_name}</td>
                          <td className="p-2.5 text-slate-600">
                            {getOfficerAccountType(off.branch_class) !== "branch" ? <span className="rounded-lg bg-purple-50 px-2 py-1 font-bold text-purple-700">{getOfficerScopeLabel(off.branch_class)}</span> :
                            <select
                              aria-label={`Lớp quản lý của ${off.full_name}`}
                              value={off.branch_class || ""}
                              onChange={(e) => handleUpdateOfficerClass(off.id, e.target.value)}
                              className="border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white outline-none focus:border-[#004A52] max-w-[200px]"
                            >
                              {off.branch_class && !classNames.includes(off.branch_class) && (
                                <option value={off.branch_class}>{off.branch_class} (chưa khớp tên lớp)</option>
                              )}
                              {classNames.map((name) => (
                                <option key={name} value={name}>{name}</option>
                              ))}
                            </select>}
                          </td>
                          <td className="p-2.5 font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded inline-block my-1">{off.password}</td>
                          <td className="p-2.5 text-center">
                            <button onClick={() => handleDeleteOfficer(off.id, off.full_name)} className="text-red-600 hover:text-red-800 font-bold hover:underline">Xóa</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: HỌC KỲ */}
        {activeTab === "semesters" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-[#004A52]">Mở đợt / Học kỳ đánh giá mới</h2>
              <form onSubmit={handleCreateSemester} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mã học kỳ (ID) *</label>
                  <input type="text" required value={semId} onChange={(e) => setSemId(e.target.value)} placeholder="VD: hk1_2026_2027" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-[#004A52]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tên hiển thị học kỳ *</label>
                  <input type="text" required value={semTitle} onChange={(e) => setSemTitle(e.target.value)} placeholder="VD: Học kỳ 1 (Năm học 2026 - 2027)" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#004A52]" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Ngày bắt đầu</label>
                    <input type="date" value={semStart} onChange={(e) => setSemStart(e.target.value)} className="w-full border border-slate-300 rounded-xl px-2 py-2 text-xs outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Ngày kết thúc (Đóng cổng)</label>
                    <input type="date" value={semEnd} onChange={(e) => setSemEnd(e.target.value)} className="w-full border border-slate-300 rounded-xl px-2 py-2 text-xs outline-none" />
                  </div>
                </div>
                <button type="submit" className="w-full bg-[#004A52] hover:bg-[#00343a] text-white font-bold py-2.5 rounded-xl transition text-xs uppercase shadow">
                  Tạo học kỳ mới
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 bg-white p-3.5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
              <h2 className="text-base font-bold text-[#004A52] mb-4">Danh sách các học kỳ ({semesters.length})</h2>
              {semesters.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">Chưa có học kỳ nào.</p>
              ) : (
                <div className="overflow-x-auto -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
                  <table className="w-full text-left text-xs min-w-[480px]">
                    <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                      <tr>
                        <th className="p-2.5">Tên học kỳ</th>
                        <th className="p-2.5">Thời gian</th>
                        <th className="p-2.5 text-center">Trạng thái cổng</th>
                        <th className="p-2.5 text-center">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {semesters.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="p-2.5 font-bold text-slate-800">{s.title}</td>
                          <td className="p-2.5 text-slate-500 font-mono text-[11px]">{s.start_date} đến {s.end_date}</td>
                          <td className="p-2.5 text-center">
                            <span className={`px-2.5 py-1 rounded-full font-bold text-[10px] ${s.is_active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                              {s.is_active ? "ĐANG MỞ" : "ĐÃ ĐÓNG"}
                            </span>
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              onClick={() => handleToggleSemesterActive(s.id, s.is_active)}
                              className={`px-3 py-1.5 rounded-lg font-bold text-[11px] text-white ${s.is_active ? "bg-red-500 hover:bg-red-600" : "bg-emerald-600 hover:bg-emerald-700"}`}
                            >
                              {s.is_active ? "Khóa cổng" : "Mở cổng"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: DUYỆT ĐRL */}
        {activeTab === "review" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <h3 className="text-sm font-black text-[#004A52] uppercase">{isFacultyOfficerRole(currentUser?.role) ? "Duyệt ĐRL sinh viên toàn khoa" : "Danh sách sinh viên lớp"}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={reviewSemester}
                    onChange={e => { reviewRequest.current++; setSelectedStudent(null); setReviewSemester(e.target.value); }}
                    className="border border-slate-300 rounded-lg px-2 py-1.5 text-[11px] font-bold text-[#EE6425] outline-none bg-white"
                  >
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>{s.title}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={currentUser?.role === "faculty_secretary" ? !students.length : !filteredReviewStudents.length}
                    onClick={handleExportDrl}
                    className="rounded-lg bg-[#F9C846] px-3 py-1.5 text-[11px] font-black text-[#004A52] transition hover:bg-[#EAB52D] disabled:opacity-40"
                  >
                    {currentUser?.role === "faculty_secretary" ? "Xuất ĐRL toàn khoa" : "Xuất ĐRL"}
                  </button>
                  {canApproveFacultyDrl(currentUser?.role) && (
                    <button
                      type="button"
                      disabled={!reviewClass || pendingFacultyApprovalCount === 0}
                      onClick={handleApproveWholeClass}
                      className="rounded-lg bg-[#007A87] px-3 py-1.5 text-[11px] font-black text-white transition hover:bg-[#005e68] disabled:opacity-40"
                    >
                      Duyệt toàn lớp {reviewClass ? `(${pendingFacultyApprovalCount})` : ""}
                    </button>
                  )}
                </div>
              </div>

              {/* CHỌN LỚP HỌC & TRẠNG THÁI PHIẾU */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Lớp học</label>
                  <select
                    value={reviewClass}
                    onChange={e => { reviewRequest.current++; setSelectedStudent(null); setReviewClass(e.target.value); }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-[#EE6425]"
                  >
                    <option value="">Tất cả lớp ({students.length})</option>
                    {classNames.map(name => {
                      const count = students.filter(s => s.student_class?.trim() === name).length;
                      return <option key={name} value={name}>{name} ({count})</option>;
                    })}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Trạng thái phiếu</label>
                  <select
                    value={reviewStatusFilter}
                    onChange={e => { reviewRequest.current++; setSelectedStudent(null); setReviewStatusFilter(e.target.value); }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-[#EE6425]"
                  >
                    <option value="Tất cả">Tất cả ({isFacultyOfficerRole(currentUser?.role) ? facultyReviewableCount : classStudents.length})</option>
                    {isFacultyOfficerRole(currentUser?.role) ? (
                      <>
                        <option value="Đã nộp">BCH Chi đoàn đã duyệt ({daNopReviewCount})</option>
                        <option value="Đã duyệt">BTV Đoàn khoa đã duyệt ({daDuyetReviewCount})</option>
                      </>
                    ) : (
                      <>
                        <option value="Chưa nộp">Chưa nộp ({chuaNopReviewCount})</option>
                        <option value="Đã nộp">Đã nộp phiếu ({daNopReviewCount})</option>
                        <option value="Đã duyệt">Đã duyệt ({daDuyetReviewCount})</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* NÚT LỌC NHANH TRẠNG THÁI */}
              <div className="flex flex-wrap gap-1.5">
                {(isFacultyOfficerRole(currentUser?.role) ? [
                  { id: "Tất cả", label: "Tất cả", count: facultyReviewableCount },
                  { id: "Đã nộp", label: "BCH Chi đoàn đã duyệt", count: daNopReviewCount },
                  { id: "Đã duyệt", label: "BTV Đoàn khoa đã duyệt", count: daDuyetReviewCount },
                ] : [
                  { id: "Tất cả", label: "Tất cả", count: classStudents.length },
                  { id: "Chưa nộp", label: "Chưa nộp", count: chuaNopReviewCount },
                  { id: "Đã nộp", label: "Đã nộp", count: daNopReviewCount },
                  { id: "Đã duyệt", label: "Đã duyệt", count: daDuyetReviewCount },
                ]).map(item => (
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
              <div className="space-y-2 max-h-[580px] overflow-y-auto pr-1">
                {!filteredReviewStudents.length && (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    {reviewSearch.trim() || reviewStatusFilter !== "Tất cả" ? "Không tìm thấy sinh viên phù hợp." : "Chưa có sinh viên trong danh sách này."}
                  </p>
                )}
                {filteredReviewStudents.map(st => {
                  const sub = submissionsMap[`${st.mssv}_${reviewSemester}`];
                  const stStatus = isFacultyOfficerRole(currentUser?.role) ? getFacultyStatusLabel(sub) : getDRLStatus(sub);
                  return (
                    <div
                      key={st.mssv}
                      onClick={() => handleSelectStudentForReview(st)}
                      className={`p-3 rounded-2xl border cursor-pointer transition text-xs flex justify-between items-center gap-2 ${
                        selectedStudent?.mssv === st.mssv
                          ? "bg-orange-50 border-[#EE6425] shadow-xs"
                          : "bg-slate-50 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-800 truncate">{st.full_name}</div>
                        <div className="text-slate-500 font-mono text-[11px] mt-0.5">{st.mssv} - {st.student_class}</div>
                      </div>
                        <DRLStatusBadge status={stStatus} size="sm" />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-8 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
              {selectedStudent ? (
                <>
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3 gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-black text-[#004A52] uppercase">
                          Chấm điểm cho: {selectedStudent.full_name}
                        </h2>
                        <DRLStatusBadge status={isFacultyOfficerRole(currentUser?.role) ? getFacultyStatusLabel(studentSubmission) : getDRLStatus(studentSubmission)} size="sm" />
                      </div>
                      <span className="text-xs text-slate-500 font-mono">{selectedStudent.mssv} | {selectedStudent.student_class}</span>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className="text-xs text-slate-400 block">Điểm SV tự chấm:</span>
                      <span className="text-lg font-black text-[#EE6425]">{studentSubmission?.self_score || 0} đ</span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold text-slate-700 uppercase mb-2">Minh chứng sinh viên nộp ({studentProofs.length})</h3>
                    {studentProofs.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">Sinh viên chưa nộp minh chứng nào trong học kỳ này.</p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {studentProofs.map((p, pIdx) => (
                          <div key={pIdx} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                            <div>
                              <span className="font-bold text-slate-800 block">{p.title}</span>
                              <span className="text-[11px] text-slate-500">{p.category_code} (+{p.points}đ)</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <ProofLinks value={p.image} />
                              <button
                                onClick={() => handleApproveProof(p.id, p.status)}
                                className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition ${
                                  p.status === "Đã duyệt" ? "bg-green-100 text-green-700 hover:bg-green-200" : "bg-amber-100 text-amber-700 hover:bg-amber-200"
                                }`}
                              >
                                {p.status || "Chờ duyệt"}
                              </button>
                              <button
                                onClick={() => handleDeleteProof(p.id, p.title)}
                                className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition"
                                title="Xóa minh chứng"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4 pt-2">
                    <h3 className="text-xs font-bold text-[#004A52] uppercase">Bảng chấm điểm chi tiết (BCH Chi đoàn / Lớp chấm):</h3>
                    
                    <div className="space-y-6 max-h-[500px] overflow-y-auto pr-2">
                      {DRL_SECTIONS_FULL.map((section) => {
                        const secScore = getOfficerSectionScore(section);
                        return (
                          <div key={section.id} className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                            <div className="bg-slate-100 p-3 sm:p-3.5 flex flex-col sm:flex-row justify-between sm:items-center gap-2 text-xs font-black text-[#004A52]">
                              <span>{section.title} (Tối đa {section.maxPoints} đ)</span>
                              <span className="bg-white px-3 py-1 rounded-xl border border-slate-200 text-[#EE6425] self-start sm:self-auto">
                                Lớp chấm phần này: {secScore} / {section.maxPoints} đ
                              </span>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs min-w-[500px]">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-[11px]">
                                    <th className="py-2.5 px-3 w-7/12">Nội dung đánh giá</th>
                                    <th className="py-2.5 px-2 text-center w-20">SV tự chấm</th>
                                    <th className="py-2.5 px-3 text-center w-28 text-[#EE6425]">Lớp chấm (đ)</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {section.items.map((item) => {
                                    const svVal = studentSubmission?.scores_detail?.[item.id] || 0;
                                    const hasSubmitted = ["Đã nộp", "Đã duyệt"].includes(getDRLStatus(studentSubmission));
                                    const classVal = officerScores[item.id] !== undefined ? officerScores[item.id] : (hasSubmitted ? svVal : 0);

                                    return (
                                      <tr key={item.id} className="hover:bg-slate-50">
                                        <td className="py-3 px-3 text-slate-700">
                                          <span className="font-bold block text-slate-800 leading-snug">{item.title}</span>
                                          <span className="block text-[11px] italic text-slate-500 mt-1 leading-relaxed">{item.subtext}</span>
                                        </td>
                                        <td className="py-3 px-2 text-center font-mono font-bold text-slate-600 align-top pt-4">
                                          {svVal} đ
                                        </td>
                                        <td className="py-3 px-3 text-center align-top pt-3">
                                          <div className="flex flex-col items-center">
                                            <input
                                              type="number"
                                              min="0"
                                              max={item.max}
                                              value={classVal}
                                              onChange={(e) => {
                                                const val = Math.max(0, Number(e.target.value) || 0);
                                                setOfficerScores((prev) => ({ ...prev, [item.id]: val }));
                                              }}
                                              className="w-16 border border-slate-300 rounded-lg py-1.5 text-center font-bold text-[#EE6425] outline-none"
                                            />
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

                  <div className="sticky bottom-2 z-30 flex flex-col items-stretch justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/95 p-2.5 shadow-lg backdrop-blur sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <span className="block text-[9px] font-bold uppercase leading-tight text-slate-500">Tổng điểm lớp chấm chính thức</span>
                      <span className="text-lg font-black leading-tight text-[#EE6425]">{grandOfficerTotalScore} / 100 điểm</span>
                    </div>

                    {canApproveFacultyDrl(currentUser?.role) && (
                      <button
                        onClick={handleSendFinalScore}
                        disabled={currentUser?.role === "faculty_secretary" && !isFacultyPendingSubmission(studentSubmission)}
                        className="w-full rounded-lg bg-[#004A52] px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-white shadow transition hover:bg-[#00343a] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                      >
                        {currentUser?.role === "faculty_secretary" && !isFacultyPendingSubmission(studentSubmission) ? "Chờ BCH Chi đoàn gửi điểm" : "Duyệt và công bố điểm cho sinh viên"}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="py-24 text-center text-xs text-slate-400">
                  Vui lòng chọn một sinh viên ở danh sách bên trái để xem phiếu điểm và chấm điểm chi tiết.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 6: SỰ KIỆN */}
        {activeTab === "events" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <h2 className="text-base font-bold text-[#004A52] mb-4">Tạo Sự Kiện Mới</h2>
              <form inert={savingContent} aria-busy={savingContent} onSubmit={e => saveContent(e, handleAddEvent)} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tên sự kiện *</label>
                  <input type="text" required value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} placeholder="VD: Hội thảo..." className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-[#EE6425]" />
                </div>
                
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Chuyên mục</label>
                    <select value={eventCategory} onChange={(e) => setEventCategory(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none">
                      <option value="Phong trào">Phong trào</option>
                      <option value="Học thuật - NCKH">Học thuật - NCKH</option>
                      <option value="Tình nguyện">Tình nguyện</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Mục ĐRL (QĐ 147)</label>
                    <select value={eventCategoryCode} onChange={(e) => handleSelectCriteria(e.target.value)} className="w-full border border-slate-300 rounded-xl px-2 py-2 text-xs outline-none">
                      {EVENT_CRITERIA_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>{c.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Điểm rèn luyện cộng *</label>
                  <input type="number" min="1" max="10" required value={eventPoints} onChange={(e) => setEventPoints(Number(e.target.value))} className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold text-[#EE6425] outline-none" />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Hình ảnh bìa sự kiện</label>
                  <input type="file" accept="image/*" onChange={(e) => pickImage(e.currentTarget, url => { releasePreview(eventCoverImage); setEventCoverImage(url); })} className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-500" />
                  {eventCoverImage && <img src={eventCoverImage} alt="Cover Preview" className="mt-2 h-24 rounded-xl object-cover" />}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nội dung chi tiết sự kiện</label>
                  <div className="flex flex-wrap items-center gap-1.5 p-2 bg-slate-50 border border-slate-300 rounded-t-xl text-xs font-bold">
                    <button type="button" onClick={() => formatEventText("bold")} className="px-2.5 py-1 bg-white border border-slate-200 rounded font-black">B</button>
                    <button type="button" onClick={() => formatEventText("italic")} className="px-2.5 py-1 bg-white border border-slate-200 rounded italic">I</button>
                    <label className="px-2.5 py-1 bg-orange-50 text-[#EE6425] border border-orange-200 rounded cursor-pointer">
                      Chèn hình
                      <input type="file" accept="image/*" onChange={(e) => insertImage(e.currentTarget, eventEditorRef.current)} className="hidden" />
                    </label>
                  </div>
                  <div ref={eventEditorRef} contentEditable className="w-full min-h-[120px] border border-t-0 border-slate-300 rounded-b-xl p-3 text-xs outline-none bg-white"></div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Thời gian *</label>
                  <input type="text" required value={eventTime} onChange={(e) => setEventTime(e.target.value)} placeholder="07:30 - Ngày 30/08/2026" className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Địa điểm *</label>
                  <input type="text" required value={eventLocation} onChange={(e) => setEventLocation(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none" />
                </div>

                <button type="submit" className="w-full bg-[#EE6425] hover:bg-[#d85216] text-white font-bold py-3 rounded-xl transition text-xs uppercase shadow">
                  {savingContent ? "Đang lưu…" : "Đăng sự kiện lên hệ thống"}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                <div className="flex justify-between items-center mb-3 pb-2 border-b border-slate-200">
                  <h2 className="text-base font-bold text-[#004A52]">Sự kiện ({events.length})</h2>
                  {events.length > 0 && (
                    <button onClick={handleDeleteAllEvents} className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg">Xóa tất cả</button>
                  )}
                </div>
                {events.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">Chưa có sự kiện nào.</p>
                ) : (
                  <div className="divide-y divide-slate-100 space-y-4">
                    {events.map((ev) => (
                      <div key={ev.id} className="pt-4 first:pt-0 flex justify-between items-center">
                        <div className="flex items-center gap-3">
                          {ev.cover_image && <img src={ev.cover_image} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />}
                          <div>
                            <span className="text-[10px] font-bold text-[#007A87] bg-teal-50 px-2 py-0.5 rounded">{ev.category} (+{ev.points} đ)</span>
                            <h3 className="text-sm font-bold text-slate-800 mt-1">{ev.title}</h3>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button onClick={async () => {
                            try {
                              const result = await getEventQr(String(ev.id));
                              if ("error" in result) return alert(result.error);
                              setActiveQrEvent({ ...ev, qrUrl: result.url });
                            } catch {
                              alert("Không tải được mã QR. Vui lòng thử lại.");
                            }
                          }} className="bg-[#007A87] text-white font-bold text-xs px-3 py-1.5 rounded-xl">Mã QR</button>
                          <button onClick={() => handleDeleteSingleEvent(ev.id, ev.title)} className="text-red-600 text-xs font-bold hover:underline">Xóa</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: BÀI VIẾT & CHUYÊN MỤC */}
        {activeTab === "posts" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* CỘT TRÁI: FORM ĐĂNG / SỬA BÀI VIẾT */}
            <div id="post-form-section" className="lg:col-span-7 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-[#004A52]">
                    {editingPostId ? "Chỉnh sửa bài viết" : "Tạo bài viết & chuyên mục mới"}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {editingPostId
                      ? `Đang chỉnh sửa bài viết ID #${editingPostId}`
                      : "Đăng tải bài viết vào 'Xem gì hôm nay', 'Bản tin học thuật', 'Gương sáng FME'..."}
                  </p>
                </div>
                {editingPostId && (
                  <button
                    type="button"
                    onClick={handleCancelEditPost}
                    className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-1.5 rounded-lg transition cursor-pointer"
                  >
                    Hủy sửa
                  </button>
                )}
              </div>

              <form inert={savingContent} aria-busy={savingContent} onSubmit={e => saveContent(e, handleAddPost)} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tiêu đề bài viết *</label>
                  <input
                    type="text"
                    required
                    value={postTitle}
                    onChange={(e) => setPostTitle(e.target.value)}
                    placeholder="Nhập tiêu đề bài viết..."
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm outline-none focus:border-[#EE6425]"
                  />
                </div>
                
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Chuyên mục hiển thị *</label>
                  <select
                    value={postCategory}
                    onChange={(e) => setPostCategory(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm outline-none bg-white font-medium focus:border-[#EE6425]"
                  >
                    <option value="Xem gì hôm nay">Xem gì hôm nay</option>
                    <option value="Bản tin học thuật">Bản tin học thuật</option>
                    <option value="Gương sáng FME">Gương sáng FME</option>
                    <option value="Phong trào">Phong trào</option>
                    <option value="Học thuật - NCKH">Học thuật - NCKH</option>
                    <option value="Tổ chức - Đoàn thể">Tổ chức - Đoàn thể</option>
                    <option value="Tình nguyện">Tình nguyện</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ảnh bìa bài viết</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      placeholder="Dán link ảnh trực tiếp (hoặc bấm chọn tệp) ->"
                      value={postCoverImage}
                      onChange={(e) => setPostCoverImage(e.target.value)}
                      className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#EE6425]"
                    />
                    <label className={`px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 text-center whitespace-nowrap ${imageUploadStatus === "uploading" ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
                      {imageUploadStatus === "uploading" ? "Đang tải ảnh lên Media..." : "Chọn tệp ảnh"}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => pickImage(e.currentTarget, url => { releasePreview(postCoverImage); setPostCoverImage(url); })}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {postCoverImage && (
                    <div className="relative mt-2 inline-block">
                      <img src={postCoverImage} alt="" className="h-24 rounded-xl object-cover border border-slate-200" />
                      <button
                        type="button"
                        onClick={() => { releasePreview(postCoverImage); setPostCoverImage(""); }}
                        className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center font-bold shadow"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                  {imageUploadStatus === "uploading" && <p className="mt-1 text-xs font-semibold text-[#007A87]">Ảnh đang được tải trực tiếp lên máy chủ Media...</p>}
                  {imageUploadStatus === "success" && <p className="mt-1 text-xs font-semibold text-emerald-600">Ảnh đã tải lên Media thành công.</p>}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nội dung chi tiết</label>
                  <div className="flex flex-wrap items-center gap-1.5 p-2 bg-slate-50 border border-slate-300 rounded-t-xl text-xs font-bold">
                    <select onChange={(e) => { if (e.target.value) formatPostBlock(e.target.value as "h2" | "h3" | "p" | "blockquote"); e.currentTarget.value = ""; }} defaultValue="" className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700" aria-label="Kiểu đoạn văn">
                      <option value="">Kiểu chữ</option>
                      <option value="h2">Tiêu đề lớn</option>
                      <option value="h3">Tiêu đề phụ</option>
                      <option value="p">Đoạn văn</option>
                      <option value="blockquote">Trích dẫn</option>
                    </select>
                    <button type="button" title="In đậm" onClick={() => formatText("bold")} className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-black hover:bg-slate-100">B</button>
                    <button type="button" title="In nghiêng" onClick={() => formatText("italic")} className="px-2.5 py-1 bg-white border border-slate-300 rounded-md italic hover:bg-slate-100">I</button>
                    <button type="button" title="Danh sách" onClick={() => formatText("insertUnorderedList")} className="px-2.5 py-1 bg-white border border-slate-300 rounded-md hover:bg-slate-100">☷</button>
                    <button type="button" title="Danh sách đánh số" onClick={() => formatText("insertOrderedList")} className="px-2.5 py-1 bg-white border border-slate-300 rounded-md hover:bg-slate-100">1.</button>
                    <button type="button" title="Căn giữa" onClick={() => formatText("justifyCenter")} className="px-2.5 py-1 bg-white border border-slate-300 rounded-md hover:bg-slate-100">≡</button>
                    <button type="button" title="Chèn liên kết" onClick={insertPostLink} className="px-2.5 py-1 bg-white border border-slate-300 rounded-md text-[#007A87] hover:bg-slate-100">🔗</button>
                    <label className={`px-2.5 py-1 bg-orange-50 text-[#EE6425] border border-orange-200 rounded-md hover:bg-orange-100 ${imageUploadStatus === "uploading" ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
                      {imageUploadStatus === "uploading" ? "Đang tải ảnh lên Media..." : "Chèn hình vào nội dung"}
                      <input type="file" accept="image/*" onChange={(e) => insertImage(e.currentTarget, editorRef.current)} className="hidden" />
                    </label>
                  </div>
                  <div
                    ref={editorRef}
                    contentEditable
                    data-placeholder="Bắt đầu viết nội dung bài báo... Bạn có thể tạo tiêu đề phụ, đoạn văn, danh sách, trích dẫn và chèn ảnh."
                    className="w-full min-h-[220px] max-h-[420px] overflow-y-auto border border-t-0 border-slate-300 rounded-b-xl p-3 text-sm outline-none bg-white focus:ring-1 focus:ring-[#EE6425] [&_img]:my-2 [&_img]:max-h-72 [&_img]:w-auto [&_img]:object-contain"
                  ></div>
                </div>

                <div className="flex gap-2 pt-2">
                  {editingPostId && (
                    <button
                      type="button"
                      onClick={handleCancelEditPost}
                      className="w-1/3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3 rounded-xl text-xs uppercase transition cursor-pointer"
                    >
                      Hủy sửa
                    </button>
                  )}
                  <button
                    type="submit"
                    className="flex-1 bg-[#EE6425] hover:bg-[#d85216] text-white font-bold py-3 rounded-xl text-xs uppercase shadow transition cursor-pointer"
                  >
                    {savingContent ? "Đang lưu..." : editingPostId ? "Cập nhật bài viết" : "Xuất bản bài viết"}
                  </button>
                </div>
              </form>
            </div>

            {/* CỘT PHẢI: BỘ LỌC VÀ DANH SÁCH BÀI VIẾT ĐÃ XUẤT BẢN */}
            <div className="lg:col-span-5 lg:col-start-8 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#004A52]">
                    Danh sách bài viết đã xuất bản ({posts.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Quản lý, chỉnh sửa hoặc xóa các bài viết theo chuyên mục.
                  </p>
                </div>
                {posts.length > 0 && (
                  <button
                    onClick={handleDeleteAllPosts}
                    className="bg-red-50 text-red-600 hover:bg-red-100 text-xs font-bold px-3 py-1.5 rounded-lg transition self-start sm:self-auto cursor-pointer"
                  >
                    Xóa tất cả bài
                  </button>
                )}
              </div>

              <div className="rounded-2xl border border-teal-100 bg-teal-50/40 p-4">
                <div className="mb-3">
                  <h3 className="text-sm font-extrabold text-[#004A52]">Quản lý riêng 3 chuyên mục trang chủ</h3>
                  <p className="mt-1 text-xs text-slate-500">Chọn một mục để lọc bài viết và đặt chuyên mục đó cho bài mới.</p>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {[
                    { name: "Xem gì hôm nay", tone: "border-teal-200 bg-teal-50 text-[#007A87]" },
                    { name: "Bản tin học thuật", tone: "border-blue-200 bg-blue-50 text-blue-700" },
                    { name: "Gương sáng FME", tone: "border-purple-200 bg-purple-50 text-purple-700" },
                  ].map((category) => {
                    const count = posts.filter((post) => post.category === category.name).length;
                    const selected = postFilterCategory === category.name;

                    return (
                      <button
                        key={category.name}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setPostFilterCategory(category.name);
                          setPostCategory(category.name);
                        }}
                        className={`rounded-xl border p-3 text-left transition ${category.tone} ${selected ? "ring-2 ring-[#004A52] ring-offset-1" : "hover:shadow-sm"}`}
                      >
                        <span className="block text-xs font-extrabold">{category.name}</span>
                        <span className="mt-1 block text-[11px] font-semibold opacity-80">{count} bài viết · Quản lý riêng</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* BỘ LỌC CHUYÊN MỤC */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  "Tất cả",
                  "Phong trào",
                  "Học thuật - NCKH",
                  "Tổ chức - Đoàn thể",
                ].map((cat) => {
                  const count = cat === "Tất cả" ? posts.length : posts.filter((p) => p.category === cat).length;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPostFilterCategory(cat)}
                      className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer text-xs ${
                        postFilterCategory === cat
                          ? "bg-[#007A87] text-white shadow-xs"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>

              {/* TÌM KIẾM THEO TIÊU ĐỀ */}
              <div>
                <input
                  type="text"
                  placeholder="Tìm nhanh bài viết theo tiêu đề..."
                  value={postSearch}
                  onChange={(e) => setPostSearch(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-[#007A87]"
                />
              </div>

              {/* DANH SÁCH BÀI VIẾT ĐÃ LỌC */}
              {(() => {
                const displayPosts = posts.filter((p) => {
                  const matchCat = postFilterCategory === "Tất cả" || p.category === postFilterCategory;
                  const matchSearch = !postSearch.trim() || p.title?.toLowerCase().includes(postSearch.toLowerCase());
                  return matchCat && matchSearch;
                });

                if (displayPosts.length === 0) {
                  return (
                    <div className="text-center py-12 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400 text-xs">
                      {posts.length === 0
                        ? "Chưa có bài viết nào được đăng. Hãy dùng biểu mẫu bên trái để xuất bản bài viết đầu tiên!"
                        : "Không tìm thấy bài viết nào phù hợp với bộ lọc này."}
                    </div>
                  );
                }

                return (
                  <div className="divide-y divide-slate-100 space-y-3">
                    {displayPosts.map((p) => (
                      <div key={p.id} className="pt-3 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 p-2 rounded-xl transition">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {p.cover_image ? (
                            <img
                              src={p.cover_image}
                              alt=""
                              className="w-16 h-12 rounded-lg object-cover flex-shrink-0 border border-slate-200"
                            />
                          ) : (
                            <div className="w-16 h-12 rounded-lg bg-teal-50 border border-teal-100 flex items-center justify-center text-[10px] font-black text-[#007A87] flex-shrink-0">
                              FME
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  p.category === "Xem gì hôm nay"
                                    ? "bg-teal-50 text-[#007A87] border border-teal-200"
                                    : p.category === "Bản tin học thuật"
                                    ? "bg-blue-50 text-blue-700 border border-blue-200"
                                    : p.category === "Gương sáng FME"
                                    ? "bg-purple-50 text-purple-700 border border-purple-200"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {p.category || "Chưa phân loại"}
                              </span>
                              {p.date && <span className="text-[10px] text-slate-400 font-medium">{p.date}</span>}
                            </div>
                            <h3 className="text-xs sm:text-sm font-bold text-slate-800 mt-1 line-clamp-2 leading-snug">
                              {p.title}
                            </h3>
                          </div>
                        </div>

                        {/* CÁC NÚT THAO TÁC */}
                        <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-center">
                          <Link
                            href={`/tin-tuc/${p.id}`}
                            target="_blank"
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-2.5 py-1.5 rounded-lg transition"
                            title="Xem trước bài viết trên trang"
                          >
                            Xem
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleStartEditPost(p)}
                            className="bg-orange-50 hover:bg-orange-100 text-[#EE6425] text-xs font-bold px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSinglePost(p.id, p.title)}
                            className="bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* TAB: HỖ TRỢ SINH VIÊN */}
        {activeTab === "support" && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-black text-[#004A52]">Câu hỏi hỗ trợ sinh viên</h2>
                <p className="mt-0.5 text-xs text-slate-500">Xem nội dung và liên hệ sinh viên qua Zalo hoặc email.</p>
              </div>
              <select
                value={supportFilter}
                onChange={(event) => setSupportFilter(event.target.value as typeof supportFilter)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-[#007A87]"
              >
                <option value="all">Tất cả ({supportRequests.length})</option>
                <option value="new">Mới</option>
                <option value="processing">Đang xử lý</option>
                <option value="resolved">Đã xử lý</option>
              </select>
            </div>

            {supportRequests.filter((request) => supportFilter === "all" || request.status === supportFilter).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-400">Chưa có câu hỏi hỗ trợ phù hợp.</div>
            ) : (
              <div className="grid gap-4 xl:grid-cols-2">
                {supportRequests
                  .filter((request) => supportFilter === "all" || request.status === supportFilter)
                  .map((request) => {
                    const statusStyle = request.status === "new"
                      ? "bg-orange-100 text-orange-700"
                      : request.status === "processing"
                        ? "bg-blue-100 text-blue-700"
                        : "bg-emerald-100 text-emerald-700";
                    const statusLabel = request.status === "new" ? "Mới" : request.status === "processing" ? "Đang xử lý" : "Đã xử lý";
                    return (
                      <article key={request.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                          <div className="min-w-0">
                            <div className="text-[10px] font-black uppercase tracking-wide text-[#007A87]">{request.category}</div>
                            <h3 className="mt-1 text-sm font-black text-slate-800">{request.subject}</h3>
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${statusStyle}`}>{statusLabel}</span>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                          <strong className="text-slate-800">{request.full_name}</strong>
                          {request.mssv && <span>MSSV: {request.mssv}</span>}
                          {request.student_class && <span>Lớp: {request.student_class}</span>}
                          <span>{new Date(request.created_at).toLocaleString("vi-VN")}</span>
                        </div>
                        <p className="mt-4 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">{request.message}</p>

                        <div className="mt-4 flex flex-wrap items-center gap-2">
                          {request.zalo_phone && (
                            <button onClick={() => openSupportReply(request, "zalo")} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-700">
                              Phản hồi Zalo
                            </button>
                          )}
                          {request.email && (
                            <button onClick={() => openSupportReply(request, "email")} className="rounded-lg bg-[#007A87] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#005f68]">
                              Gửi email
                            </button>
                          )}
                          <select
                            aria-label="Trạng thái xử lý"
                            value={request.status}
                            onChange={(event) => updateSupportStatus(request.id, event.target.value as SupportRequest["status"])}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-600"
                          >
                            <option value="new">Mới</option>
                            <option value="processing">Đang xử lý</option>
                            <option value="resolved">Đã xử lý</option>
                          </select>
                          <button onClick={() => deleteSupportRequest(request.id)} className="ml-auto rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-600 transition hover:bg-red-100">Xóa</button>
                        </div>
                      </article>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* TAB: QUẢN LÝ BANNER TRANG CHỦ */}
        {activeTab === "banners" && (
          <div className="space-y-6">
            {/* FORM THÊM / SỬA BANNER */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-black text-[#004A52] uppercase">
                    {editingBannerId ? "Chỉnh sửa Banner" : "Thêm Banner mới cho Trang chủ"}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ảnh banner sẽ được hiển thị dạng slider chuyển đổi qua lại ở đầu Trang chủ.
                  </p>
                </div>
                {editingBannerId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBannerId(null);
                      setNewBannerImage("");
                      setNewBannerTitle("");
                      setNewBannerLink("");
                    }}
                    className="text-xs text-slate-500 hover:text-slate-800 font-bold px-3 py-1.5 rounded-lg border border-slate-200"
                  >
                    Hủy sửa
                  </button>
                )}
              </div>

              <form onSubmit={handleAddOrEditBanner} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* HÌNH ẢNH BANNER */}
                  <div className="md:col-span-2 space-y-2">
                    <label className="block font-bold text-slate-700">
                      Hình ảnh Banner * <span className="font-normal text-slate-500">(Khuyến nghị tỉ lệ ngang 16:9 hoặc khoảng 1200x500px)</span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        placeholder="Dán link ảnh trực tiếp (hoặc bấm nút tải ảnh bên phải) ->"
                        value={newBannerImage}
                        onChange={(e) => setNewBannerImage(e.target.value)}
                        required
                        className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#EE6425]"
                      />
                      <label className="cursor-pointer bg-[#004A52] hover:bg-[#00343a] text-white font-bold px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition text-xs whitespace-nowrap">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                        </svg>
                        <span>{uploadingBannerFile ? "Đang tải ảnh lên Media API..." : "Tải ảnh từ máy"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingBannerFile}
                          onChange={handleBannerFileUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {uploadingBannerFile && <p className="text-xs font-semibold text-[#007A87]">Banner đang được tải trực tiếp lên máy chủ Media...</p>}
                    {!uploadingBannerFile && newBannerImage && <p className="text-xs font-semibold text-emerald-600">Ảnh Banner đã tải lên Media thành công.</p>}

                    {/* PREVIEW ẢNH */}
                    {newBannerImage && (
                      <div className="mt-3 relative max-w-xl rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 shadow-sm">
                        <img
                          src={newBannerImage}
                          alt="Xem trước banner"
                          className="w-full h-44 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setNewBannerImage("")}
                          className="absolute top-2 right-2 bg-red-600 hover:bg-red-700 text-white w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shadow"
                          title="Xóa ảnh này"
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex gap-3 justify-end pt-2">
                  <button
                    type="submit"
                    disabled={uploadingBannerFile || savingBanners}
                    className="bg-[#EE6425] hover:bg-[#d85216] text-white px-6 py-2.5 rounded-xl font-bold text-xs transition shadow cursor-pointer disabled:opacity-50"
                  >
                    {savingBanners
                      ? "Đang lưu..."
                      : editingBannerId
                      ? "Lưu thay đổi Banner"
                      : "+ Thêm Banner vào Slider"}
                  </button>
                </div>
              </form>
            </div>

            {/* DANH SÁCH BANNERS HIỆN TẠI */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <h2 className="text-sm font-black text-[#004A52] uppercase">
                Danh sách Banner đang hiển thị trên Trang chủ ({banners.length})
              </h2>

              {loadingBanners ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  Đang tải danh sách banner...
                </div>
              ) : banners.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  Chưa có banner nào. Hãy thêm banner mới ở khung phía trên!
                </div>
              ) : (
                <div className="space-y-3">
                  {banners.map((banner, index) => (
                    <div
                      key={banner.id || index}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100/70 transition flex flex-col sm:flex-row items-center gap-4 text-xs"
                    >
                      {/* VỊ TRÍ & ẢNH */}
                      <span className="font-bold text-slate-400 w-6 text-center text-sm font-mono">
                        #{index + 1}
                      </span>

                      <div className="w-full sm:w-48 h-24 rounded-xl overflow-hidden bg-slate-900 border border-slate-200 flex-shrink-0">
                        <img
                          src={banner.image}
                          alt={banner.title || "Banner"}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      {/* CHI TIẾT */}
                      <div className="flex-1 min-w-0 space-y-1 text-center sm:text-left">
                        <div className="font-bold text-slate-800 text-sm truncate">
                          Banner #{index + 1}
                        </div>
                        <div className="text-slate-400 text-[10px] truncate">
                          URL: {banner.image}
                        </div>
                      </div>

                      {/* THAO TÁC SẮP XẾP & XÓA / SỬA */}
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => handleMoveBanner(index, "up")}
                          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 transition cursor-pointer"
                          title="Đưa banner lên trước"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          disabled={index === banners.length - 1}
                          onClick={() => handleMoveBanner(index, "down")}
                          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 transition cursor-pointer"
                          title="Đưa banner xuống sau"
                        >
                          ▼
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBannerId(banner.id);
                            setNewBannerImage(banner.image);
                            setNewBannerTitle(banner.title || "");
                            setNewBannerLink(banner.link || "");
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="px-3 py-2 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold transition cursor-pointer"
                          title="Chỉnh sửa thông tin banner này"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBanner(banner.id, banner.title)}
                          className="px-3 py-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 font-bold transition cursor-pointer"
                          title="Xóa banner này"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        </section>
        </div>

      </div>

      {adminNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-3 top-3 z-[70] w-[calc(100%-1.5rem)] max-w-md sm:right-5 sm:top-5"
        >
          <div className={`overflow-hidden rounded-2xl border bg-white shadow-2xl ${adminNotice.type === "success" ? "border-emerald-200" : "border-red-200"}`}>
            <div className="flex items-start gap-3 p-4">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${adminNotice.type === "success" ? "bg-emerald-100 text-emerald-600" : "bg-red-100 text-red-600"}`}>
                {adminNotice.type === "success" ? (
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m5 12 4 4L19 6" />
                  </svg>
                ) : (
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <path strokeLinecap="round" d="M12 8v5m0 3h.01" />
                    <circle cx="12" cy="12" r="9" />
                  </svg>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className={`text-sm font-black ${adminNotice.type === "success" ? "text-emerald-800" : "text-red-800"}`}>{adminNotice.title}</h3>
                <p className="mt-1 text-xs leading-5 text-slate-600">{adminNotice.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setAdminNotice(null)}
                aria-label="Đóng thông báo"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                ×
              </button>
            </div>
            <div className={`h-1 w-full ${adminNotice.type === "success" ? "bg-emerald-500" : "bg-red-500"}`} />
          </div>
        </div>
      )}

      {activeQrEvent && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-8 shadow-2xl border-4 border-[#EE6425] text-center">
            <div className="flex justify-between items-center mb-4">
              <span className="bg-orange-100 text-[#EE6425] font-black text-xs px-3 py-1 rounded-full uppercase">MÀN HÌNH QR</span>
              <button onClick={() => setActiveQrEvent(null)} className="text-slate-400 hover:text-slate-700 text-xl font-bold">✕</button>
            </div>
            <h2 className="text-xl font-black text-[#004A52]">{activeQrEvent.title}</h2>
            <div className="my-6 p-4 bg-slate-50 rounded-2xl inline-block">
              <img src={activeQrEvent.qrUrl} alt="QR" className="w-56 h-56 mx-auto rounded-xl" />
            </div>
            <p className="text-xs text-[#007A87] font-bold">Mã Check-in: <code className="text-[#EE6425]">{activeQrEvent.id}</code></p>
          </div>
        </div>
      )}
    </main>
  );
}

