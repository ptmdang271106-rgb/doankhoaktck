"use client";

import { siteImages } from "@/lib/site-images";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { storeRemoteImage, uploadProofFile } from "@/lib/cloudinary";
import { ProofLinks, proofUrls } from "@/components/ProofLinks";
import { DRLStatusBadge, getDRLStatus } from "@/components/DRLStatusBadge";
import Footer from "@/components/Footer";
import { deleteProofFromStorage, ProofStorage, uploadProofToGoogleDrive } from "@/lib/proof-storage";

async function uploadProofFiles(files: File[], storage: ProofStorage, folder: string, onError?: (message: string) => void) {
  const urls: string[] = [];
  const errors: string[] = [];
  for (const file of files) {
    try {
      urls.push(storage === "google-drive"
        ? await uploadProofToGoogleDrive(file, folder)
        : await uploadProofFile(file));
    } catch (error) {
      errors.push(`${file.name}: ${error instanceof Error ? error.message : "Tải thất bại"}`);
    }
  }
  if (errors.length) onError?.(errors.join("\n"));
  return urls.join("\n");
}

function combineProofs(...values: string[]) {
  return proofUrls(values.filter(Boolean).join("\n")).join("\n");
}

async function storeProofImages(value: string) {
  const links = await Promise.all(proofUrls(value).map(url =>
    /^https?:\/\//i.test(url) && /\.(?:jpe?g|png|webp|gif|avif|heic|heif|bmp|tiff?|ico)(?:[?#]|$)/i.test(url)
      ? storeRemoteImage(url) : url
  ));
  return links.join("\n");
}

// Dữ liệu tiêu chí đầy đủ chuẩn Quyết định 147/QĐ-ĐHKTCN
const DRL_SECTIONS = [
  {
    id: "sec1",
    title: "I. Đánh giá về ý thức tham gia học tập",
    maxPoints: 20,
    items: [
      { id: "1_1", title: "1. Điểm trung bình học tập tích lũy thang điểm 4", subtext: "Loại Trung bình: 2đ | Khá: 3đ | Giỏi: 4đ | Xuất sắc: 5đ", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "1_2", title: "2. Giấy chứng nhận tham gia lớp chuyên đề kỹ năng học tập", subtext: "Có giấy xác nhận, chứng nhận, giấy khen", max: 3, maxLabel: "Tối đa 3 đ" },
      { id: "1_3", title: "3. Hội thảo hoặc Tọa đàm do Khoa hoặc Trường tổ chức", subtext: "Trực tiếp: 3 đ/lần | Trực tuyến: 1 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
      { id: "1_4", title: "4. Các cuộc thi học thuật cấp Khoa hoặc Trường tổ chức", subtext: "Cổ vũ: 1đ | BTC: 2đ | Tham gia: 3đ | Giải: 4 đến 7 đ/lần", max: 7, maxLabel: "Tối đa 7 đ" },
      { id: "1_5", title: "5. Các cuộc thi học thuật do đơn vị bên ngoài trường tổ chức", subtext: "Cổ vũ: 2đ | BTC: 3đ | Tham gia: 4đ | Giải: 5 đến 8 đ/lần", max: 8, maxLabel: "Tối đa 8 đ" },
      { id: "1_6", title: "6. Báo cáo khoa học cấp Khoa", subtext: "Trung bình: 3đ | Khá: 4đ | Tốt: 6đ | Xuất sắc: 8 đ/lần", max: 8, maxLabel: "Tối đa 8 đ" },
      { id: "1_7", title: "7. Tham gia đề tài Nghiên cứu khoa học Trường", subtext: "Trung bình: 5đ | Khá: 6đ | Tốt: 8đ | Xuất sắc: 10 đ/lần", max: 10, maxLabel: "Tối đa 10 đ" },
      { id: "1_8", title: "8. Viết bài báo khoa học trong và ngoài Trường", subtext: "Kỷ yếu: 5đ | Tạp chí khoa học: 8 đ/lần", max: 8, maxLabel: "Tối đa 8 đ" },
      { id: "1_9", title: "9. Các cuộc thi khởi nghiệp do Trường tổ chức", subtext: "Cổ vũ: 1đ | BTC: 2đ | Tham gia: 3đ | Giải: 4 đến 7 đ/lần", max: 7, maxLabel: "Tối đa 7 đ" },
      { id: "1_10", title: "10. Các cuộc thi khởi nghiệp do đơn vị ngoài Trường tổ chức", subtext: "Cổ vũ: 2đ | BTC: 3đ | Tham gia: 4đ | Giải: 5 đến 8 đ/lần", max: 8, maxLabel: "Tối đa 8 đ" },
      { id: "1_11", title: "11. Thành viên các câu lạc bộ học thuật cấp Khoa, Trường", subtext: "Minh chứng thành viên CLB", max: 2, maxLabel: "Tối đa 2 đ" },
      { id: "1_12", title: "12. Các hoạt động học tập khác", subtext: "Tham gia trực tiếp: 3 đ/lần | Tham gia trực tuyến: 1 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
    ],
  },
  {
    id: "sec2",
    title: "II. Đánh giá về ý thức chấp hành nội quy, quy chế và các quy định của Nhà trường",
    maxPoints: 25,
    items: [
      { id: "2_1", title: "1. Sinh viên có ý thức, thái độ trong học tập", subtext: "Đi học đủ (+5đ); Nghỉ không phép (-3đ); Muộn/Bỏ tiết (-1đ); Cấm thi (-5đ)", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "2_2", title: "2. Chấp hành tốt nội quy, quy chế và các quy định của Nhà trường", subtext: "Chấp hành tốt (+5đ); Có quyết định kỷ luật (-5đ)", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "2_3", title: "3. Thực hiện tốt quy chế khi tham gia các kỳ thi, cuộc thi", subtext: "Thực hiện tốt (+5đ); Vi phạm quy chế (-5đ)", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "2_4", title: "4. Chấp hành quy định của thư viện", subtext: "Chấp hành tốt (+5đ); Vi phạm quy định (-5đ)", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "2_5", title: "5. Chấp hành quy định phòng học, phòng máy, phòng thực hành", subtext: "Chấp hành tốt (+5đ); Vi phạm quy định (-5đ)", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "2_6", title: "6. Thực hiện đăng ký ngoại trú", subtext: "Đăng ký đầy đủ, đúng hạn (+5đ); Không thực hiện (-5đ)", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "2_7", title: "7. Mặc đồng phục đúng quy định", subtext: "Mặc đúng quy định (+5đ); Vi phạm (-5đ)", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "2_8", title: "8. Sinh hoạt lớp với Cố vấn học tập", subtext: "Tham gia đầy đủ (+5đ); Vắng không lý do (-5đ)", max: 5, maxLabel: "Tối đa 5 đ" },
    ],
  },
  {
    id: "sec3",
    title: "III. Đánh giá về ý thức tham gia các hoạt động chính trị, xã hội, văn hóa, văn nghệ, thể thao...",
    maxPoints: 20,
    items: [
      { id: "3_1", title: "1. Hoạt động bắt buộc do Khoa hoặc Trường tổ chức", subtext: "Tham gia: +3 đ/lần | Vắng không lý do: -3 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
      { id: "3_2", title: "2. Đại hội Chi Đoàn/Chi Hội; sinh hoạt Chi Đoàn/Chi Hội", subtext: "Tham gia: +3 đ/lần | Vắng không lý do: -3 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
      { id: "3_3", title: "3. Báo cáo chuyên đề do Trường tổ chức trực tiếp hoặc trực tuyến", subtext: "Cổ vũ: 1đ | BTC: 2đ | Tham gia: 4 đ/lần", max: 4, maxLabel: "Tối đa 4 đ" },
      { id: "3_4", title: "4. Hoạt động ngoại khóa hoặc các cuộc thi do CLB, Khoa, Trường tổ chức", subtext: "Cổ vũ: 1đ | BTC: 2đ | Tham gia: 3đ | Giải: 4 đến 7 đ/lần", max: 7, maxLabel: "Tối đa 7 đ" },
      { id: "3_5", title: "5. Hoạt động ngoại khóa hoặc các cuộc thi từ cấp Thành phố trở lên", subtext: "Cổ vũ: 1đ | BTC: 3đ | Tham gia: 4đ | Giải: 5 đến 8 đ/lần", max: 8, maxLabel: "Tối đa 8 đ" },
      { id: "3_6", title: "6. Được kết nạp Đoàn", subtext: "Cộng 1 lần duy nhất vào học kỳ kết nạp: 5 điểm", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "3_7", title: "7. Được kết nạp Đảng", subtext: "Cộng 1 lần duy nhất vào học kỳ kết nạp: 8 điểm", max: 8, maxLabel: "Tối đa 8 đ" },
      { id: "3_8", title: "8. Các hoạt động, phong trào do các đơn vị, Đoàn, Hội điều động", subtext: "Tham gia: 2 đ/lần | Ban tổ chức: 4 đ/lần", max: 4, maxLabel: "Tối đa 4 đ" },
      { id: "3_9", title: "9. Thành viên các Câu lạc bộ, đội, nhóm thuộc Đoàn - Hội", subtext: "Cộng 2 điểm mỗi học kỳ", max: 2, maxLabel: "Tối đa 2 đ" },
      { id: "3_10", title: "10. Hoạt động 'Học tập các bài lý luận chính trị'", subtext: "Hoàn thành học tập và bài kiểm tra: 4 đ/lần", max: 4, maxLabel: "Tối đa 4 đ" },
      { id: "3_11", title: "11. Hoạt động đền ơn đáp nghĩa, Thắp nến tri ân", subtext: "Tham gia hoạt động: 3 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
      { id: "3_12", title: "12. Hoạt động lao động tình nguyện tại Trường", subtext: "Dọn dẹp vệ sinh, giảng đường, xưởng: 3 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
      { id: "3_13", title: "13. Được khen thưởng trong các hoạt động phong trào", subtext: "Giấy khen: 5đ | Bằng khen: 7 đ/lần", max: 7, maxLabel: "Tối đa 7 đ" },
      { id: "3_14", title: "14. Tập thể được khen thưởng trong các hoạt động phong trào", subtext: "Mỗi sinh viên trong tập thể được 1 điểm: 1 đ/lần", max: 1, maxLabel: "Tối đa 1 đ" },
      { id: "3_15", title: "15. Các hoạt động phong trào khác", subtext: "Trực tiếp: 3 đ/lần | Trực tuyến: 1 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
    ],
  },
  {
    id: "sec4",
    title: "IV. Đánh giá về ý thức công dân trong quan hệ cộng đồng",
    maxPoints: 25,
    items: [
      { id: "4_1", title: "1. Chấp hành luật pháp, quy định Nhà nước và không có thông báo công an", subtext: "Chấp hành tốt: +10đ | Có văn bản thông báo vi phạm từ công an: -5 đ/lần", max: 10, maxLabel: "Tối đa 10 đ" },
      { id: "4_2", title: "2. Giúp đỡ người yếu thế được ghi nhận bằng văn bản", subtext: "Cấp xã, phường hoặc cấp trường trở lên: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_3", title: "3. Khen thưởng về tham gia các hoạt động xã hội ngoài trường", subtext: "Ghi nhận bằng văn bản từ cấp xã/trường trở lên: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_4", title: "4. Giao lưu chương trình 'Giao lưu các câu lạc bộ, đội, nhóm trực thuộc'", subtext: "Tham gia: 3đ | Ban tổ chức: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_5", title: "5. Chương trình 'Tư vấn tuyển sinh'", subtext: "Hỗ trợ ban tư vấn tuyển sinh: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_6", title: "6. Công tác nhập học", subtext: "Hỗ trợ làm thủ tục nhập học tân sinh viên: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_7", title: "7. Công tác khám sức khỏe sinh viên đầu khóa", subtext: "Hỗ trợ khám sức khỏe: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_8", title: "8. Công tác Ngày hội việc làm", subtext: "Hỗ trợ tổ chức ngày hội việc làm: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_9", title: "9. Công tác tổ chức Lễ Tốt nghiệp", subtext: "Hỗ trợ phục vụ Lễ tốt nghiệp: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_10", title: "10. Công tác kiểm tra hồ sơ sinh viên", subtext: "Hỗ trợ rà soát hồ sơ: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_11", title: "11. Tham gia các phiên giao dịch việc làm", subtext: "Góc việc làm tại Trường: 1đ | Cà phê việc làm: 2đ | Khu vực: 3 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
      { id: "4_12", title: "12. Hiến máu tình nguyện", subtext: "Trực tiếp hiến máu: 10đ | Ban tổ chức: 5 đ/lần", max: 10, maxLabel: "Tối đa 10 đ" },
      { id: "4_13", title: "13. Chương trình 'Xuân tình nguyện'", subtext: "Tham gia: 4đ | Ban tổ chức: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_14", title: "14. Chiến dịch tình nguyện 'Mùa hè xanh'", subtext: "Tham gia: 5đ | Ban tổ chức: 7 đ/lần", max: 7, maxLabel: "Tối đa 7 đ" },
      { id: "4_15", title: "15. Chương trình 'Ngày Chủ nhật xanh'", subtext: "Tham gia: 3đ | Ban tổ chức: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_16", title: "16. Chương trình 'Thứ Bảy tình nguyện'", subtext: "Tham gia: 3đ | Ban tổ chức: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_17", title: "17. Chương trình 'Chào đón tân sinh viên'", subtext: "Tham gia: 3đ | Ban tổ chức: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "4_18", title: "18. Hoạt động trách nhiệm xã hội và phát triển bền vững", subtext: "Trực tiếp: 3 đ/lần | Trực tuyến: 1 đ/lần", max: 3, maxLabel: "Tối đa 3 đ" },
    ],
  },
  {
    id: "sec5",
    title: "V. Ý thức và kết quả khi tham gia công tác cán bộ lớp, các đoàn thể hoặc thành tích đặc biệt",
    maxPoints: 10,
    items: [
      { id: "5_1", title: "1. Tham gia tích cực vào phong trào của Lớp, Đoàn, Hội", subtext: "+1 điểm/hoạt động (Tối đa 3 điểm)", max: 3, maxLabel: "Tối đa 3 đ" },
      { id: "5_2", title: "2. Phát huy vai trò và hoàn thành tốt nhiệm vụ người cán bộ Lớp, Chi đoàn, CLB", subtext: "Lớp trưởng/Chủ nhiệm: 5đ | Phó: 4đ | UVBCH/Tổ: 3 đ/học kỳ", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "5_3", title: "3. Sinh viên đạt giải về học tập, Nghiên cứu khoa học", subtext: "Cấp TP: 3-6đ | Toàn quốc: 4-7 đ/lần", max: 7, maxLabel: "Tối đa 7 đ" },
      { id: "5_4", title: "4. Bằng khen UBND Tỉnh, Thành phố hoặc tương đương", subtext: "Hoạt động chính trị, cứu người: 5 đ/lần", max: 5, maxLabel: "Tối đa 5 đ" },
      { id: "5_5", title: "5. Sinh viên 5 tốt cấp Trường, Đoàn viên tiêu biểu", subtext: "Minh chứng công nhận: 6 đ/lần", max: 6, maxLabel: "Tối đa 6 đ" },
      { id: "5_6", title: "6. Sinh viên 5 tốt cấp Thành/Trung ương, Sao Tháng Giêng", subtext: "Minh chứng công nhận: 10 đ/lần", max: 10, maxLabel: "Tối đa 10 đ" },
      { id: "5_7", title: "7. Đạt danh hiệu Đoàn viên ưu tú", subtext: "Được công nhận trong kỳ: 6 đ/lần", max: 6, maxLabel: "Tối đa 6 đ" },
      { id: "5_8", title: "8. Giấy khen tập thể của Đoàn", subtext: "Mỗi sinh viên trong tập thể được 2 điểm: 2 đ/SV", max: 2, maxLabel: "Tối đa 2 đ" },
    ],
  },
];

function criterionCode(itemId: string) {
  const [section, item] = itemId.split("_");
  return `${["I", "II", "III", "IV", "V"][Number(section) - 1]}.${item}`;
}

const itemIdsByCode = new Map(DRL_SECTIONS.flatMap(section =>
  section.items.map(item => [criterionCode(item.id), item.id] as const)
));

const PROOF_CATEGORY_SECTIONS = DRL_SECTIONS.map((section) => ({
  id: section.id,
  label: section.title,
  items: section.items.map((item) => ({
    id: item.id,
    label: `${criterionCode(item.id)}. ${item.title.replace(/^\d+\.\s*/, "")}`,
    subtext: item.subtext,
    max: item.max,
  })),
}));

export default function CongDRLPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"proof" | "form" | "result">("proof");

  const [semesters, setSemesters] = useState<any[]>([]);
  const [selectedSemester, setSelectedSemester] = useState<string>("hk1_2026_2027");
  const [isSemesterOpen, setIsSemesterOpen] = useState<boolean>(true);

  const [proofs, setProofs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [proofTitle, setProofTitle] = useState("");
  const [proofCategory, setProofCategory] = useState(PROOF_CATEGORY_SECTIONS[0].items[0].label);
  const [proofPoints, setProofPoints] = useState<number>(PROOF_CATEGORY_SECTIONS[0].items[0].max);
  const [proofUrl, setProofUrl] = useState("");
  const [proofStorage, setProofStorage] = useState<ProofStorage>("cloudinary");
  const [submittingProof, setSubmittingProof] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const selectedProofCriterion = PROOF_CATEGORY_SECTIONS
    .flatMap((section) => section.items)
    .find((item) => item.label === proofCategory) || PROOF_CATEGORY_SECTIONS[0].items[0];
  const uploadedProofCount = proofUrls(proofUrl).filter((url) =>
    /^https?:\/\/(?:res\.cloudinary\.com|media\.khanhduy\.id\.vn)\//i.test(url),
  ).length;

  const [itemProofs, setItemProofs] = useState<{ [key: string]: string }>({});
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [deletingProofId, setDeletingProofId] = useState<string | number | null>(null);
  const [pendingProofToDelete, setPendingProofToDelete] = useState<string | null>(null);
  const [deletingPendingProof, setDeletingPendingProof] = useState(false);
  const [pendingSavedProof, setPendingSavedProof] = useState<any>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // Sinh viên tự nhập trực tiếp số điểm đạt được
  const [scores, setScores] = useState<{ [key: string]: number }>({
    "1_1": 3, "2_1": 5, "2_2": 5, "2_3": 5, "2_4": 5, "2_5": 5, "2_6": 5, "2_7": 5, "2_8": 5,
    "3_1": 3, "3_2": 3, "4_1": 10, "5_1": 3,
  });

  const [drlStatus, setDrlStatus] = useState<string>("Chưa nộp");
  const [finalScore, setFinalScore] = useState<number | null>(null);

  useEffect(() => {
    const fetchSemesters = async () => {
      const { data } = await supabase.from("drl_semesters").select("*").order("created_at", { ascending: false });
      if (data && data.length > 0) {
        setSemesters(data);
        const active = data.find((s) => s.is_active) || data[0];
        setSelectedSemester(active.id);
        checkSemesterStatus(active);
      }
    };
    fetchSemesters();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    supabase.from("site_settings").select("value").eq("key", "proof_storage_provider").maybeSingle()
      .then(({ data }) => {
        if (data?.value === "google-drive" || data?.value === "cloudinary") setProofStorage(data.value);
      });
  }, []);

  const checkSemesterStatus = (sem: any) => {
    if (!sem) return;
    const now = new Date();
    const start = new Date(sem.start_date);
    const end = new Date(sem.end_date);
    const isOpen = sem.is_active && now >= start && now <= end;
    setIsSemesterOpen(isOpen);
  };

  useEffect(() => {
    const saved = localStorage.getItem("ctut_current_user");
    if (!saved) {
      router.push("/dang-nhap?redirect=/tra-cuu");
      return;
    }
    const user = JSON.parse(saved);
    setCurrentUser(user);
    if (selectedSemester) {
      loadData(user.mssv, selectedSemester);
    }
  }, [selectedSemester, router]);

  const loadData = async (mssv: string, semesterId: string) => {
    setLoading(true);
    try {
      const { data: proofData } = await supabase
        .from("proofs")
        .select("*")
        .eq("mssv", mssv)
        .eq("semester_id", semesterId)
        .order("created_at", { ascending: false });

      const proofMap: Record<string, string> = {};
      if (proofData) {
        setProofs(proofData);
        proofData.forEach((p) => {
          const itemId = itemIdsByCode.get(p.category_code);
          if (p.source === "Phiếu đánh giá ĐRL" && itemId && p.image) {
            proofMap[itemId] = combineProofs(proofMap[itemId], p.image);
          }
        });
        setItemProofs(proofMap);
      }

      const { data: drlData } = await supabase
        .from("drl_submissions")
        .select("*")
        .eq("mssv", mssv)
        .eq("semester_id", semesterId)
        .maybeSingle();

      if (drlData) {
        setDrlStatus(getDRLStatus(drlData));
        setFinalScore(drlData.final_score);
        if (drlData.scores_detail) setScores(drlData.scores_detail);
        for (const [item, value] of Object.entries(drlData.proofs_detail || {})) {
          if (typeof value === "string") proofMap[item] = combineProofs(proofMap[item], value);
        }
        setItemProofs({ ...proofMap });
      } else {
        setDrlStatus("Chưa nộp");
        setFinalScore(null);
      }
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  const handleSelectSemester = (semId: string) => {
    setSelectedSemester(semId);
    const sem = semesters.find((s) => s.id === semId);
    checkSemesterStatus(sem);
  };

  // Cho phép sinh viên tự nhập điểm trực tiếp
  const handleDirectScoreChange = (itemId: string, val: number) => {
    if (!isSemesterOpen) return;
    const safeVal = Math.max(0, val || 0);
    setScores((prev) => ({ ...prev, [itemId]: safeVal }));
  };

  const handleFileUploadTab1 = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    e.currentTarget.value = "";
    if (!files.length) return;
    setUploadingFile(true);
    try {
      const uploaded = await uploadProofFiles(files, proofStorage, `${selectedSemester}/${currentUser.mssv}`, (message) => setNotice({ type: "error", title: "Có tệp tải lên thất bại", message }));
      setProofUrl(prev => combineProofs(prev, uploaded));
    } catch (error) {
      setNotice({ type: "error", title: "Tải minh chứng thất bại", message: error instanceof Error ? error.message : "Vui lòng thử lại." });
    } finally {
      setUploadingFile(false);
    }
  };

  const handleFileUploadItem = async (itemId: string, itemTitle: string, itemMax: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    e.currentTarget.value = "";
    if (!files.length) return;

    setUploadingItemId(itemId);
    try {
      const uploadedUrl = await uploadProofFiles(files, proofStorage, `${selectedSemester}/${currentUser.mssv}`, (message) => setNotice({ type: "error", title: "Có tệp tải lên thất bại", message }));
      if (!uploadedUrl) return;
      const record = {
        mssv: currentUser.mssv,
        full_name: currentUser.fullName,
        title: itemTitle,
        category_code: criterionCode(itemId),
        semester_id: selectedSemester,
        points: scores[itemId] || itemMax,
        image: uploadedUrl,
        source: "Phiếu đánh giá ĐRL",
        status: "Đã nạp theo phiếu",
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from("proofs").insert([record]);
      if (error) throw new Error(error.message);
      setProofs(prev => [record, ...prev]);
      setItemProofs(prev => ({ ...prev, [itemId]: combineProofs(prev[itemId], uploadedUrl) }));
      setNotice({ type: "success", title: "Tải minh chứng thành công", message: "Tệp đã được lưu và ghi nhận vào tiêu chí đã chọn." });
    } catch (error) {
      setNotice({ type: "error", title: "Tải minh chứng thất bại", message: error instanceof Error ? error.message : "Vui lòng thử lại." });
    } finally {
      setUploadingItemId(null);
    }
  };

  const getSectionScore = (section: any) => {
    const rawSum = section.items.reduce((sum: number, it: any) => sum + (Number(scores[it.id]) || 0), 0);
    return Math.min(rawSum, section.maxPoints);
  };

  const grandTotalScore = DRL_SECTIONS.reduce((total, sec) => total + getSectionScore(sec), 0);

  const handleDeleteProof = (proof: any) => setPendingSavedProof(proof);

  const confirmDeleteSavedProof = async () => {
    const proof = pendingSavedProof;
    if (!proof) return;
    setDeletingProofId(proof.id);
    try {
      for (const url of proofUrls(proof.image)) await deleteProofFromStorage(url);
      const { error } = await supabase.from("proofs").delete().eq("id", proof.id);
      if (error) throw new Error(error.message);

      setProofs((prev) => prev.filter((item) => item.id !== proof.id));

      const itemId = itemIdsByCode.get(proof.category_code);
      if (itemId && itemProofs[itemId]) {
        const remainingUrls = proofUrls(itemProofs[itemId]).filter((u) => !proofUrls(proof.image).includes(u));
        setItemProofs((prev) => ({ ...prev, [itemId]: remainingUrls.join("\n") }));
      }

      setPendingSavedProof(null);
      setNotice({ type: "success", title: "Đã xóa minh chứng", message: "Tệp và dữ liệu minh chứng đã được xóa thành công." });
      if (currentUser?.mssv) {
        loadData(currentUser.mssv, selectedSemester);
      }
    } catch (err: any) {
      setNotice({ type: "error", title: "Không xóa được minh chứng", message: err.message || "Vui lòng thử lại." });
    } finally {
      setDeletingProofId(null);
    }
  };

  const handleRemovePendingProof = async (url: string) => {
    setPendingProofToDelete(url);
  };

  const confirmRemovePendingProof = async () => {
    if (!pendingProofToDelete) return;
    setDeletingPendingProof(true);
    try {
      await deleteProofFromStorage(pendingProofToDelete);
      setProofUrl((current) => proofUrls(current).filter((item) => item !== pendingProofToDelete).join("\n"));
      setPendingProofToDelete(null);
    } catch (error) {
      setNotice({ type: "error", title: "Không xóa được tệp", message: error instanceof Error ? error.message : "Vui lòng thử lại." });
    } finally {
      setDeletingPendingProof(false);
    }
  };

  const handleUploadProofTab1 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSemesterOpen) return;

    if (!proofUrls(proofUrl).length || proofUrls(proofUrl).some(url => !/^https?:\/\//i.test(url))) {
      setNotice({ type: "error", title: "Liên kết chưa hợp lệ", message: "Vui lòng nhập một liên kết http hoặc https trên mỗi dòng." });
      return;
    }
    setSubmittingProof(true);
    try {
      const newProof = {
        mssv: currentUser.mssv,
        full_name: currentUser.fullName,
        title: proofTitle,
        category_code: proofCategory.split(". ")[0],
        semester_id: selectedSemester,
        points: Number(proofPoints),
        image: await storeProofImages(proofUrl),
        source: "Hoạt động ngoài khoa",
        status: "Chờ duyệt",
        created_at: new Date().toISOString(),
      };

      const { error } = await supabase.from("proofs").insert([newProof]);
      if (error) throw new Error(error.message);
      setNotice({ type: "success", title: "Nộp minh chứng thành công", message: "Minh chứng đã được gửi đến BCH Chi đoàn để kiểm tra." });
      setProofTitle("");
      setProofUrl("");
      loadData(currentUser.mssv, selectedSemester);
    } catch (err: any) {
      setNotice({ type: "error", title: "Không nộp được minh chứng", message: err.message || "Vui lòng thử lại." });
    }
    setSubmittingProof(false);
  };

  const handleSubmitDRLForm = async () => {
    if (!isSemesterOpen) return;

    try {
      const submission = {
        mssv: currentUser.mssv,
        student_name: currentUser.fullName,
        student_class: currentUser.studentClass,
        semester_id: selectedSemester,
        self_score: grandTotalScore,
        scores_detail: scores,
        proofs_detail: Object.fromEntries(await Promise.all(Object.entries(itemProofs).map(
          async ([id, links]) => [id, await storeProofImages(links)]
        ))),
        status: "Đã nộp",
        submitted_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from("drl_submissions")
        .upsert([submission], { onConflict: "mssv,semester_id" });

      if (error) {
        setNotice({ type: "error", title: "Không lưu được phiếu ĐRL", message: error.message });
        console.error(error);
      } else {
        setDrlStatus("Đã nộp");
        setNotice({ type: "success", title: "Nộp phiếu ĐRL thành công", message: "BCH Chi đoàn sẽ sớm kiểm tra và duyệt điểm của bạn." });
        loadData(currentUser.mssv, selectedSemester);
      }
    } catch (err: any) {
      setNotice({ type: "error", title: "Lỗi hệ thống", message: err.message || "Vui lòng thử lại." });
    }
  };

  if (!currentUser) return null;

  return (
    <div className="min-h-screen bg-slate-50 py-4 sm:py-8 px-2.5 sm:px-6 lg:px-8 font-sans text-slate-800">
      <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6">

        {/* HEADER */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm border border-slate-200">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3 sm:gap-4">
            <div className="w-full md:w-auto flex items-center justify-between gap-2">
              <Link href="/" aria-label="Về trang chủ" className="inline-block shrink-0">
                <img
                  src={siteImages.logo}
                  alt="Logo Đoàn Khoa Kỹ thuật Cơ khí"
                  className="h-9 sm:h-12 w-auto max-w-[210px] sm:max-w-none object-contain object-left transition-transform hover:scale-[1.02]"
                />
              </Link>
              <Link
                href="/"
                className="md:hidden px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition whitespace-nowrap flex-shrink-0"
              >
                Về trang chủ
              </Link>
            </div>

            <div className="text-center md:text-left">
              <h1 className="text-base sm:text-xl md:text-2xl font-black text-[#004A52] tracking-tight uppercase">
                CỔNG ĐIỂM RÈN LUYỆN
              </h1>
            </div>

            <Link
              href="/"
              className="hidden md:inline-block px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition whitespace-nowrap"
            >
              Về trang chủ
            </Link>
          </div>
        </div>

        {/* HỌC KỲ */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 shadow-sm border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="text-xs font-bold text-slate-700 whitespace-nowrap">Đang xem học kỳ:</span>
            <select
              value={selectedSemester}
              disabled={uploadingFile || uploadingItemId !== null}
              onChange={(e) => handleSelectSemester(e.target.value)}
              className="w-full sm:w-auto min-w-0 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-[#004A52] outline-none bg-slate-50"
            >
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} {s.is_active ? "(Đang mở)" : "(Đã đóng)"}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-shrink-0">
            {isSemesterOpen ? (
              <span className="px-3 py-1.5 rounded-xl bg-green-50 border border-green-200 text-green-700 text-[11px] sm:text-xs font-bold flex items-center justify-center sm:justify-start gap-1.5">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse flex-shrink-0"></span>
                <span>Cổng đang mở nộp minh chứng & đánh giá</span>
              </span>
            ) : (
              <span className="px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] sm:text-xs font-bold flex items-center justify-center sm:justify-start gap-1.5">
                Học kỳ đã đóng cổng (Chỉ xem lịch sử điểm)
              </span>
            )}
          </div>
        </div>

        {/* THÔNG TIN */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
          <div className="md:col-span-2 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200 space-y-2.5">
            <div className="flex justify-between items-center gap-2 border-b border-slate-100 pb-2">
              <span className="text-xs text-slate-500 font-medium flex-shrink-0">Họ và tên:</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 text-right">{currentUser.fullName}</span>
            </div>
            <div className="flex justify-between items-center gap-2 border-b border-slate-100 pb-2">
              <span className="text-xs text-slate-500 font-medium flex-shrink-0">Mã số sinh viên:</span>
              <span className="text-xs sm:text-sm font-bold text-[#EE6425] font-mono text-right">{currentUser.mssv}</span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-xs text-slate-500 font-medium flex-shrink-0">Lớp sinh hoạt:</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 text-right">{currentUser.studentClass}</span>
            </div>
          </div>

          <div className="bg-[#004A52] text-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm flex flex-col justify-center items-center text-center">
            <span className="text-xs font-semibold text-teal-100 uppercase tracking-wider">
              Điểm rèn luyện kỳ này
            </span>
            <span className="text-3xl sm:text-4xl font-black my-1 text-white">
              {finalScore !== null ? finalScore : "--"}
            </span>
            <div className="mt-1.5 flex flex-col items-center gap-1">
              <span className="text-[10px] text-teal-200">Trạng thái ĐRL:</span>
              <DRLStatusBadge status={drlStatus} size="sm" />
            </div>
          </div>
        </div>

        {/* TABS */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-1.5 sm:p-2 shadow-sm border border-slate-200">
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center text-[11px] sm:text-xs font-bold">
            <button
              onClick={() => setActiveTab("proof")}
              className={`py-2.5 px-1.5 sm:py-3 sm:px-2 rounded-xl sm:rounded-2xl transition flex items-center justify-center leading-tight cursor-pointer ${
                activeTab === "proof" ? "bg-[#EE6425] text-white shadow" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              1. Minh chứng
            </button>
            <button
              onClick={() => setActiveTab("form")}
              className={`py-2.5 px-1.5 sm:py-3 sm:px-2 rounded-xl sm:rounded-2xl transition flex items-center justify-center leading-tight cursor-pointer ${
                activeTab === "form" ? "bg-[#EE6425] text-white shadow" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              2. Nộp Phiếu ĐRL
            </button>
            <button
              onClick={() => setActiveTab("result")}
              className={`py-2.5 px-1.5 sm:py-3 sm:px-2 rounded-xl sm:rounded-2xl transition flex items-center justify-center leading-tight cursor-pointer ${
                activeTab === "result" ? "bg-[#EE6425] text-white shadow" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              3. Kết quả ĐRL
            </button>
          </div>
        </div>

        {isSemesterOpen && activeTab !== "result" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-xs font-black uppercase text-[#004A52]">Nơi lưu trữ minh chứng</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">Nơi lưu được Admin Tối Cao thiết lập cho toàn hệ thống.</p>
              </div>
              <span className={`inline-flex rounded-xl border px-4 py-2.5 text-xs font-black ${proofStorage === "google-drive" ? "border-[#007A87] bg-teal-50 text-[#00636d]" : "border-[#EE6425] bg-orange-50 text-[#d85216]"}`}>
                {proofStorage === "google-drive" ? "Drive" : "Cloudinary"}
              </span>
            </div>
          </div>
        )}

        {/* TAB 1 */}
        {activeTab === "proof" && (
          <div className="space-y-4 sm:space-y-6">
            {isSemesterOpen && (
              <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200">
                <h2 className="text-sm font-black text-[#004A52] uppercase mb-3 sm:mb-4">
                  Nộp minh chứng hoạt động ngoài khoa
                </h2>
                <form onSubmit={handleUploadProofTab1} className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tên hoạt động / Sự kiện *</label>
                    <input
                      type="text"
                      required
                      value={proofTitle}
                      onChange={(e) => setProofTitle(e.target.value)}
                      placeholder="VD: Hiến máu tình nguyện..."
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:border-[#EE6425]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Thuộc hạng mục tiêu chí *</label>
                    <select
                      value={proofCategory}
                      onChange={(e) => {
                        setProofCategory(e.target.value);
                        const selected = PROOF_CATEGORY_SECTIONS
                          .flatMap((section) => section.items)
                          .find((item) => item.label === e.target.value);
                        if (selected) setProofPoints(selected.max);
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:border-[#EE6425] bg-white text-slate-700"
                    >
                      {PROOF_CATEGORY_SECTIONS.map((section) => (
                        <optgroup key={section.id} label={section.label}>
                          {section.items.map((item) => (
                            <option key={item.id} value={item.label}>
                              {item.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[11px] leading-5 text-amber-900">
                      <div className="font-black uppercase tracking-wide text-[#EE6425]">Hướng dẫn chấm điểm</div>
                      <p className="mt-0.5">{selectedProofCriterion.subtext}</p>
                      <p className="mt-1 font-bold">Điểm tối đa của tiêu chí: {selectedProofCriterion.max} điểm</p>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Điểm cộng đề xuất</label>
                    <input
                      type="number"
                      min="0"
                      max={selectedProofCriterion.max}
                      value={proofPoints}
                      onChange={(e) => setProofPoints(Number(e.target.value))}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 font-bold text-[#EE6425] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Link hình ảnh hoặc Tải file *</label>
                    <div className="flex items-center gap-2">
                      {uploadedProofCount > 0 ? (
                        <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] text-white">✓</span>
                          <span className="truncate">Đã tải {uploadedProofCount} tệp minh chứng</span>
                        </div>
                      ) : (
                        <input
                          type="text"
                          required
                          value={proofUrl}
                          onChange={(e) => setProofUrl(e.target.value)}
                          placeholder="Dán link minh chứng hoặc tải tệp..."
                          className="flex-1 h-9 border border-slate-300 rounded-xl px-3 text-xs outline-none focus:border-[#EE6425]"
                        />
                      )}
                      <label className="cursor-pointer h-9 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold px-3 rounded-xl flex items-center justify-center transition flex-shrink-0 text-xs">
                        <span>{uploadingFile ? "Đang tải..." : "Tải tệp"}</span>
                        <input type="file" multiple disabled={uploadingFile || submittingProof} accept="image/*,.pdf" onChange={handleFileUploadTab1} className="hidden" />
                      </label>
                    </div>
                    <ProofLinks value={proofUrl} onRemove={handleRemovePendingProof} />
                  </div>

                  <div className="md:col-span-2 pt-1">
                    <button
                      type="submit"
                      disabled={submittingProof || uploadingFile}
                      className="w-full bg-[#EE6425] hover:bg-[#d85216] text-white font-bold py-3 rounded-xl transition shadow"
                    >
                      {submittingProof ? "Đang gửi..." : "Tải lên & Gửi minh chứng"}
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200">
              <h2 className="text-sm font-black text-[#004A52] uppercase mb-3 sm:mb-4">
                Danh sách minh chứng ({proofs.length})
              </h2>
              {proofs.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">Học kỳ này chưa có minh chứng nào.</div>
              ) : (
                <>
                  {/* MOBILE CARDS (KHÔNG KÉO NGANG) */}
                  <div className="md:hidden space-y-2.5">
                    {proofs.map((p, idx) => (
                      <div key={p.id || idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-slate-800 leading-snug">{p.title}</div>
                          <span className="font-black text-[#EE6425] flex-shrink-0">+{p.points}đ</span>
                        </div>
                        <div className="text-[11px] text-slate-600">{p.category_code}</div>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                          <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] whitespace-nowrap ${
                            p.status === "Đã duyệt" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
                          }`}>
                            {p.status || "Đã ghi nhận"}
                          </span>
                          <div className="flex items-center gap-2">
                            <ProofLinks value={p.image} />
                            <button
                              type="button"
                              disabled={deletingProofId === p.id}
                              onClick={() => handleDeleteProof(p)}
                              className="text-red-500 hover:text-red-700 px-2 py-1 rounded-lg text-[11px] font-bold"
                            >
                              {deletingProofId === p.id ? "..." : "Xóa"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* PC TABLE */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                          <th className="py-2.5">Hoạt động / Sự kiện</th>
                          <th className="py-2.5">Hạng mục</th>
                          <th className="py-2.5">Điểm</th>
                          <th className="py-2.5">Trạng thái</th>
                          <th className="py-2.5 text-center">Minh chứng</th>
                          <th className="py-2.5 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {proofs.map((p, idx) => (
                          <tr key={p.id || idx} className="hover:bg-slate-50">
                            <td className="py-3 font-semibold text-slate-800">{p.title}</td>
                            <td className="py-3 text-slate-600">{p.category_code}</td>
                            <td className="py-3 font-bold text-[#EE6425]">+{p.points}</td>
                            <td className="py-3">
                              <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] whitespace-nowrap ${
                                p.status === "Đã duyệt" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
                              }`}>
                                {p.status || "Đã ghi nhận"}
                              </span>
                            </td>
                            <td className="py-3 text-center">
                              <ProofLinks value={p.image} />
                            </td>
                            <td className="py-3 text-right">
                              <button
                                type="button"
                                disabled={deletingProofId === p.id}
                                onClick={() => handleDeleteProof(p)}
                                className="text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1 disabled:opacity-50"
                                title="Xóa minh chứng này"
                              >
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                                <span>{deletingProofId === p.id ? "..." : "Xóa"}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: PHIẾU ĐRL (CHO PHÉP NHẬP TRỰC TIẾP SỐ ĐIỂM) */}
        {activeTab === "form" && (
          <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-sm border border-slate-200 space-y-3 sm:space-y-4">
            <div className="border-b border-slate-100 pb-2.5 sm:pb-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-black text-[#004A52] uppercase">
                  PHIẾU ĐÁNH GIÁ ĐIỂM RÈN LUYỆN
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                  Nhập trực tiếp số điểm cho từng mục và đính kèm minh chứng nếu có.
                </p>
              </div>
              <div className="flex-shrink-0">
                <DRLStatusBadge status={drlStatus} size="sm" />
              </div>
            </div>

            {drlStatus === "Đã duyệt" && (
              <div className="p-2.5 sm:p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <svg className="w-4 h-4 flex-shrink-0 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>Phiếu ĐRL đã được phê duyệt chính thức (<strong>{finalScore} điểm</strong>).</span>
              </div>
            )}

            <div className="space-y-3 sm:space-y-4">
              {DRL_SECTIONS.map((section) => {
                const sectionScore = getSectionScore(section);
                return (
                  <div key={section.id} className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                    <div className="bg-slate-100 px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-black text-[#004A52]">
                      <span className="leading-snug">{section.title}</span>
                      <span className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 text-[#EE6425] whitespace-nowrap flex-shrink-0 text-[11px]">
                        {sectionScore} / {section.maxPoints} đ
                      </span>
                    </div>

                    {/* MOBILE: GỌN GÀNG, KHÔNG KHOẢNG TRỐNG THỪA */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {section.items.map((item) => {
                        const currentScore = scores[item.id] ?? 0;

                        return (
                          <div key={item.id} className="p-2.5 space-y-1.5 text-xs">
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="min-w-0 flex-1">
                                <span className="font-bold block text-slate-800 leading-snug">{item.title}</span>
                                <span className="block text-[11px] text-slate-500 mt-0.5 leading-snug">{item.subtext}</span>
                              </div>
                              <div className="flex flex-col items-end flex-shrink-0">
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  disabled={!isSemesterOpen}
                                  min="0"
                                  placeholder="0"
                                  value={currentScore === 0 ? "" : currentScore}
                                  onChange={(e) => handleDirectScoreChange(item.id, e.target.value === "" ? 0 : Number(e.target.value))}
                                  className="w-14 h-8 border border-slate-300 rounded-lg text-center font-bold text-sm text-[#EE6425] placeholder:text-slate-300 outline-none bg-white focus:border-[#EE6425] disabled:bg-slate-100"
                                />
                                <span className="text-[10px] text-slate-400 mt-0.5 whitespace-nowrap">{item.maxLabel}</span>
                              </div>
                            </div>

                            {(isSemesterOpen || itemProofs[item.id]) && (
                              <div className="space-y-1">
                                {isSemesterOpen && (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={itemProofs[item.id] || ""}
                                      onChange={(e) => setItemProofs((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                      placeholder="Link minh chứng..."
                                      className="flex-1 min-w-0 h-8 border border-slate-200 rounded-lg px-2.5 text-[11px] outline-none focus:border-[#EE6425] bg-slate-50/70"
                                    />
                                    <label className="cursor-pointer h-8 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 px-2.5 rounded-lg flex items-center justify-center text-[11px] font-bold transition flex-shrink-0 whitespace-nowrap">
                                      <span>{uploadingItemId === item.id ? "..." : "Tải tệp"}</span>
                                      <input
                                        type="file"
                                        multiple
                                        accept="image/*,.pdf"
                                        disabled={uploadingItemId !== null}
                                        onChange={(e) => handleFileUploadItem(item.id, item.title, item.max, e)}
                                        className="hidden"
                                      />
                                    </label>
                                  </div>
                                )}
                                <ProofLinks value={itemProofs[item.id]} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* PC TABLE */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-[11px]">
                            <th className="py-2 px-3 w-5/12">Nội dung đánh giá</th>
                            <th className="py-2 px-2 text-center w-24">Quy định</th>
                            <th className="py-2 px-2 text-center w-24">Số điểm</th>
                            <th className="py-2 px-3 text-center w-4/12">Minh chứng đính kèm</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {section.items.map((item) => {
                            const currentScore = scores[item.id] ?? 0;

                            return (
                              <tr key={item.id} className="hover:bg-slate-50/80">
                                <td className="py-2.5 px-3 text-slate-700">
                                  <span className="font-bold block text-slate-800 leading-snug">{item.title}</span>
                                  <span className="block text-[11px] italic text-slate-500 mt-0.5 leading-snug">{item.subtext}</span>
                                </td>
                                <td className="py-2.5 px-2 text-center font-bold text-slate-600 whitespace-nowrap">
                                  {item.maxLabel}
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    disabled={!isSemesterOpen}
                                    min="0"
                                    placeholder="0"
                                    value={currentScore === 0 ? "" : currentScore}
                                    onChange={(e) => handleDirectScoreChange(item.id, e.target.value === "" ? 0 : Number(e.target.value))}
                                    className="w-14 h-8 border border-slate-300 rounded-lg px-1.5 text-center font-bold text-[#EE6425] placeholder:text-slate-300 outline-none focus:border-[#EE6425] disabled:bg-slate-100"
                                  />
                                </td>
                                <td className="py-2.5 px-3">
                                  {isSemesterOpen ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        value={itemProofs[item.id] || ""}
                                        onChange={(e) => setItemProofs((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                        placeholder="Link minh chứng..."
                                        className="flex-1 min-w-0 h-8 border border-slate-300 rounded-lg px-2 text-[11px] outline-none focus:border-[#EE6425]"
                                      />
                                      <label className="cursor-pointer h-8 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 rounded-lg flex items-center justify-center text-[11px] font-bold transition flex-shrink-0 whitespace-nowrap">
                                        <span>{uploadingItemId === item.id ? "..." : "Tải tệp"}</span>
                                        <input
                                          type="file"
                                          multiple
                                          accept="image/*,.pdf"
                                          disabled={uploadingItemId !== null}
                                          onChange={(e) => handleFileUploadItem(item.id, item.title, item.max, e)}
                                          className="hidden"
                                        />
                                      </label>
                                    </div>
                                  ) : null}
                                  <ProofLinks value={itemProofs[item.id]} />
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

            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 bg-orange-50/50 p-3.5 rounded-2xl text-center sm:text-left">
              <div>
                <span className="text-xs text-slate-500 block">TỔNG ĐIỂM TỰ CHẤM:</span>
                <span className="text-2xl font-black text-[#EE6425]">{grandTotalScore} / 100 điểm</span>
              </div>

              {isSemesterOpen ? (
                <button
                  disabled={uploadingItemId !== null}
                  onClick={handleSubmitDRLForm}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#004A52] hover:bg-[#00343a] text-white font-bold text-xs shadow-md transition uppercase tracking-wider"
                >
                  NỘP PHIẾU ĐIỂM RÈN LUYỆN VỀ BCH CHI ĐOÀN
                </button>
              ) : (
                <span className="text-xs font-bold text-slate-500">Học kỳ này đã kết thúc đợt nộp</span>
              )}
            </div>
          </div>
        )}

        {/* TAB 3 */}
        {activeTab === "result" && (
          <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 shadow-sm border border-slate-200 text-center space-y-4">
            <h2 className="text-base font-black text-[#004A52] uppercase">
              KẾT QUẢ ĐIỂM RÈN LUYỆN ({selectedSemester})
            </h2>

            <div className="py-6">
              <span className="text-5xl font-black text-[#EE6425]">
                {finalScore !== null ? finalScore : grandTotalScore}
              </span>
              <span className="block text-xs font-bold text-slate-500 mt-2">
                Xếp loại: { (finalScore || grandTotalScore) >= 90 ? "Xuất sắc" : (finalScore || grandTotalScore) >= 80 ? "Tốt" : (finalScore || grandTotalScore) >= 65 ? "Khá" : (finalScore || grandTotalScore) >= 50 ? "Trung bình" : "Yếu" }
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 max-w-md mx-auto text-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-slate-600 font-bold">Trạng thái hồ sơ:</span>
                <DRLStatusBadge status={drlStatus} size="sm" />
              </div>
              <div className="text-[11px] text-slate-600 leading-relaxed text-left">
                {drlStatus === "Chưa nộp" && "Bạn chưa gửi phiếu tự chấm điểm rèn luyện cho học kỳ này. Vui lòng chuyển sang Tab 2 để hoàn thành phiếu và nộp minh chứng."}
                {drlStatus === "Đã nộp" && "Phiếu tự chấm ĐRL của bạn đã được gửi thành công và đang trong danh sách chờ BCH Chi đoàn / Ban Quản trị chấm điểm và phê duyệt."}
                {drlStatus === "Đã duyệt" && `Điểm rèn luyện chính thức của bạn đã được công bố: ${finalScore} điểm.`}
              </div>
            </div>
          </div>
        )}

      </div>

      {notice && (
        <div role="status" aria-live="polite" className="fixed right-3 top-3 z-[90] w-[calc(100%-1.5rem)] max-w-md sm:right-5 sm:top-5">
          <div className={`overflow-hidden rounded-2xl border bg-white shadow-2xl ${notice.type === "success" ? "border-emerald-200" : "border-red-200"}`}>
            <div className="flex items-start gap-3 p-4">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${notice.type === "success" ? "bg-emerald-100 text-emerald-600" : "bg-red-100 text-red-600"}`}>
                {notice.type === "success" ? (
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m5 12 4 4L19 6" /></svg>
                ) : (
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path strokeLinecap="round" d="M12 8v5m0 3h.01" /><circle cx="12" cy="12" r="9" /></svg>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className={`text-sm font-black ${notice.type === "success" ? "text-emerald-800" : "text-red-800"}`}>{notice.title}</h3>
                <p className="mt-1 whitespace-pre-line text-xs leading-5 text-slate-600">{notice.message}</p>
              </div>
              <button type="button" onClick={() => setNotice(null)} aria-label="Đóng thông báo" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">×</button>
            </div>
            <div className={`h-1 ${notice.type === "success" ? "bg-emerald-500" : "bg-red-500"}`} />
          </div>
        </div>
      )}

      {(pendingProofToDelete || pendingSavedProof) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-proof-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingPendingProof && !deletingProofId) {
              setPendingProofToDelete(null);
              setPendingSavedProof(null);
            }
          }}
        >
          <div className="w-full max-w-[40rem] overflow-hidden rounded-2xl border-2 border-[#007A87]/20 bg-white shadow-2xl">
            <div className="grid sm:min-h-[20rem] sm:grid-cols-[12rem_1fr]">
              <div className="flex flex-col items-center justify-center bg-[#007A87] px-6 py-7 text-center text-white">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F9C846] text-[#004A52] shadow-lg shadow-[#004A52]/20">
                  <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16m-10 4v6m4-6v6m1-10V4H9v3m-2 0 1 14h8l1-14" />
                  </svg>
                </div>
                <span className="mt-4 text-xs font-black uppercase tracking-[0.18em] text-[#F9C846]">Xác nhận thao tác</span>
              </div>

              <div className="flex flex-col justify-center p-6 sm:p-8">
                <h2 id="delete-proof-title" className="text-xl font-black text-[#004A52]">Xóa tệp minh chứng?</h2>
                <p className="mt-3 text-sm leading-6 text-slate-600">{pendingSavedProof ? `Minh chứng “${pendingSavedProof.title}” và tệp lưu trữ sẽ bị xóa.` : "Tệp sẽ bị xóa khỏi kho lưu trữ. Sau đó bạn có thể tải lên một tệp khác."}</p>

                <div className="mt-7 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={deletingPendingProof || Boolean(deletingProofId)}
                  onClick={() => { setPendingProofToDelete(null); setPendingSavedProof(null); }}
                  className="rounded-xl border border-[#007A87]/25 bg-white px-4 py-2.5 text-sm font-bold text-[#00636D] transition hover:bg-teal-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={deletingPendingProof || Boolean(deletingProofId)}
                  onClick={pendingSavedProof ? confirmDeleteSavedProof : confirmRemovePendingProof}
                  className="rounded-xl bg-[#F9C846] px-4 py-2.5 text-sm font-black text-[#004A52] shadow-sm transition hover:bg-[#EAB52D] disabled:cursor-wait disabled:opacity-60"
                >
                  {(deletingPendingProof || deletingProofId) ? "Đang xóa..." : "Xóa tệp"}
                </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
