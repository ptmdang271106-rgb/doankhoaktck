import React from "react";

import type { DRLStatusType } from "@/lib/drl-status";

export { getDRLStatus, getDRLWorkflowStatus, matchesDRLStatus } from "@/lib/drl-status";
export type { DRLStatusType } from "@/lib/drl-status";

export function DRLStatusBadge({
  status,
  size = "md",
}: {
  status: DRLStatusType | string;
  size?: "sm" | "md" | "lg";
}) {
  const isBranchGraded = status === "Chi đoàn đã chấm";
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

  if (isBranchGraded) {
    return (
      <span className={`inline-flex items-center rounded-full border border-teal-200 bg-teal-50 font-bold whitespace-nowrap text-teal-800 ${sizeClasses}`}>
        Chi đoàn đã chấm
      </span>
    );
  }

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

