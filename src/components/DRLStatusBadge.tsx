import React from "react";

export type DRLStatusType = "Chưa nộp" | "Đã nộp" | "Đã duyệt";

export function getDRLStatus(submission: any): DRLStatusType {
  if (!submission) return "Chưa nộp";
  const st = String(submission.status || "").toLowerCase().trim();
  // Điểm lớp chấm được lưu tạm trong final_score khi BCH Chi đoàn gửi lên
  // BTV. Trạng thái chờ duyệt phải được ưu tiên hơn việc final_score có giá trị.
  if (st.includes("chờ duyệt") || st.includes("cho duyet")) return "Đã nộp";
  // Khi sinh viên nộp lại, trạng thái Đã nộp luôn thắng final_score cũ
  // (tránh hiển thị lại điểm đã duyệt trước đó).
  if (st === "đã nộp" || st.includes("đã nộp")) return "Đã nộp";
  if (
    st === "đã duyệt" ||
    st.includes("đã duyệt") ||
    st.includes("công bố") ||
    (submission.final_score !== null &&
      submission.final_score !== undefined &&
      submission.final_score !== "")
  ) {
    return "Đã duyệt";
  }
  if (!st || st === "chưa nộp") return "Chưa nộp";
  return "Đã nộp";
}

export function getDRLWorkflowStatus(submission: { status?: unknown; final_score?: unknown } | null | undefined, branchSent = false) {
  const rawStatus = String(submission?.status || "").toLowerCase();
  const status = getDRLStatus(submission);
  if (rawStatus.includes("chờ duyệt") || rawStatus.includes("cho duyet") || (branchSent && status === "Đã nộp")) {
    return "BCH Chi đoàn đã duyệt";
  }
  return status === "Đã duyệt" ? "BTV Đoàn khoa đã duyệt" : status;
}

export function matchesDRLStatus(submission: any, expected: string) {
  if (expected === "Tất cả") return true;
  const actual = getDRLStatus(submission);
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  return normalize(actual) === normalize(expected)
    || (normalize(expected).includes("da nop") && normalize(actual).includes("da nop"))
    || (normalize(expected).includes("da duyet") && normalize(actual).includes("da duyet"));
}

export function DRLStatusBadge({
  status,
  size = "md",
}: {
  status: DRLStatusType | string;
  size?: "sm" | "md" | "lg";
}) {
  const rawLabel = String(status || "");
  const isBranchApproved = rawLabel.toLowerCase().includes("bch") && rawLabel.toLowerCase().includes("duyệt");
  const isFacultyApproved = rawLabel.toLowerCase().includes("btv") && rawLabel.toLowerCase().includes("duyệt");
  const norm =
    isBranchApproved || isFacultyApproved || status === "Đã duyệt" || String(status).toLowerCase().includes("duyệt")
      ? "Đã duyệt"
      : status === "Chưa nộp" || String(status).toLowerCase().includes("chưa nộp")
      ? "Chưa nộp"
      : status === "Đã nộp" || String(status).toLowerCase().includes("nộp")
      ? "Đã nộp"
      : "Chưa nộp";

  const sizeClasses = {
    sm: "px-2 py-0.5 text-[10px]",
    md: "px-3 py-1 text-xs",
    lg: "px-3.5 py-1.5 text-xs sm:text-sm",
  }[size];

  if (norm === "Đã duyệt") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-bold ${isBranchApproved ? "bg-amber-100 text-amber-800 border-amber-300" : "bg-emerald-100 text-emerald-800 border-emerald-300"} border shadow-2xs whitespace-nowrap ${sizeClasses}`}
      >
        <span className={`w-2 h-2 rounded-full ${isBranchApproved ? "bg-amber-500" : "bg-emerald-500"}`}></span>
        {isBranchApproved ? "BCH Chi đoàn đã duyệt" : isFacultyApproved ? "BTV Đoàn khoa đã duyệt" : "Đã duyệt"}
      </span>
    );
  }

  if (norm === "Đã nộp") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-amber-100 text-amber-800 border border-amber-300 shadow-2xs whitespace-nowrap ${sizeClasses}`}
      >
        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
        Đã nộp
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-slate-100 text-slate-600 border border-slate-300 shadow-2xs whitespace-nowrap ${sizeClasses}`}
    >
      <span className="w-2 h-2 rounded-full bg-slate-400"></span>
      Chưa nộp
    </span>
  );
}

