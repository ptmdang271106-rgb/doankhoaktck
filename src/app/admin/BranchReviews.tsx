"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { endImageSession } from "@/app/dang-nhap/actions";
import { changeBranchReview, getApprovedBranchScores, getBranchReviews } from "./branch-actions";
import FacultyMembers from "./FacultyMembers";
import FacultySubmissionDialog from "./FacultySubmissionDialog";
import type { BranchSubmittedScore as Score } from "@/lib/branch-workflow";

type Review = NonNullable<Awaited<ReturnType<typeof getBranchReviews>>["data"]>[number];

export async function approvedScoreFile(semester: string) {
  const { data: review, error } = await getApprovedBranchScores(semester);
  if (!review) throw new Error(error);
  const xlsx = await import("xlsx");
  const rows = (review.scores as Score[]).map((score) => ({
    "MSSV": score.mssv, "Họ tên": score.name, "Chi đoàn": review.branch_class,
    "Trạng thái phiếu": score.submitted === false ? "Chưa nộp" : "Đã nộp",
    "Điểm tự chấm": score.selfScore, "Điểm BTV duyệt": score.score, ...score.details,
  }));
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(rows), "Điểm rèn luyện");
  const filename = [semester, review.branch_class].join("-").replace(/[<>:"/\\|?*]/g, "-");
  xlsx.writeFile(workbook, "diem-ren-luyen-" + filename + ".xlsx");
}

export function useBranchReviews(semester: string, refresh = 0) {
  const [result, setResult] = useState<{ semester: string; data?: Review[]; error?: string }>();
  useEffect(() => {
    if (!semester) return;
    let active = true;
    const load = () => getBranchReviews(semester).then((value) => {
      if (active) setResult({ semester, ...value });
    }).catch((err: Error) => { if (active) setResult({ semester, error: err.message }); });
    void load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [semester, refresh]);
  return result?.semester === semester ? result : undefined;
}

export function FacultyReviews({ semester, onApproved }: {
  semester: string; onApproved?: () => void;
}) {
  const [refresh, setRefresh] = useState(0);
  const result = useBranchReviews(semester, refresh);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState<{ branch: string; mssv: string } | null>(null);

  async function approve(branch: string, member?: Score) {
    const message = member
      ? `Duyệt và công bố điểm cho ${member.name} (${member.mssv})?`
      : `Duyệt và công bố toàn bộ điểm trong bảng đã gửi của chi đoàn ${branch}?`;
    if (!confirm(message)) return;
    setPending(true);
    setError("");
    try {
      const response = await changeBranchReview({
        semester, branch, action: member ? "approve_student" : "approve", mssv: member?.mssv,
      });
      if (response.error) setError(response.error);
      else {
        setRefresh((value) => value + 1);
        onApproved?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể duyệt bảng điểm.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mb-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-800">
      <h2 className="text-sm font-bold text-[#004A52]">Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa</h2>
      {(error || result?.error) && <p role="alert" className="text-xs text-red-700">{error || result?.error}</p>}
      {result?.data?.length === 0 && <p className="text-xs text-slate-500">Học kỳ này chưa có chi đoàn gửi bảng điểm.</p>}
      {result?.data?.map((review) => {
        const scores = review.scores as Score[];
        const approved = new Set<string>(review.approved_mssvs);
        const approvedCount = review.approved_at ? scores.length : approved.size;
        return (
          <details key={review.branch_class} className="rounded-xl border border-slate-200 p-3 text-xs">
            <summary className="cursor-pointer font-bold text-[#004A52]">
              {review.branch_class} · Đã duyệt {approvedCount}/{scores.length} phiếu
            </summary>
            <div className="mt-2 max-h-64 overflow-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-700"><tr><th className="p-2">MSSV</th><th className="p-2">Họ tên</th><th className="p-2">Phiếu ĐRL</th><th className="p-2">Tự chấm</th><th className="p-2">Chi đoàn chấm</th><th className="p-2">BTV duyệt</th><th className="p-2">Chi tiết</th></tr></thead>
                <tbody>{scores.map((score) => (
                  <tr key={score.mssv} className="border-t border-slate-100">
                    <td className="p-2">{score.mssv}</td>
                    <td className="p-2">{score.name}</td>
                    <td className="p-2">{score.submitted === false ? "Chưa nộp" : "Đã nộp"}</td>
                    <td className="p-2">{score.selfScore}</td>
                    <td className="p-2">{score.score}</td>
                    <td className="p-2">
                      {review.approved_at || approved.has(score.mssv)
                        ? <span className="font-semibold text-teal-700">Đã duyệt</span>
                        : <button type="button" disabled={pending} aria-label={`Duyệt điểm cho ${score.name} (${score.mssv})`} onClick={() => approve(review.branch_class, score)} className="rounded-lg border border-teal-200 px-2 py-1 font-bold text-teal-800 disabled:opacity-50">Duyệt</button>}
                    </td>
                    <td className="whitespace-nowrap p-2">
                      <button type="button" aria-label={`Xem phiếu của ${score.name} (${score.mssv})`} onClick={() => setSelected({ branch: review.branch_class, mssv: score.mssv })} className="rounded-lg border border-slate-200 px-2 py-1 font-bold text-[#007A87] hover:bg-teal-50">Xem phiếu</button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {!review.approved_at && <button type="button" disabled={pending} onClick={() => approve(review.branch_class)} className="mt-3 rounded-lg bg-[#007A87] px-3 py-2 font-bold text-white disabled:opacity-50">Duyệt cả lớp</button>}
          </details>
        );
      })}
      {selected && <FacultySubmissionDialog semester={semester} branch={selected.branch} mssv={selected.mssv} onClose={() => setSelected(null)} />}
    </section>
  );
}

export function FacultyReviewWorkspace({ semesters, loadError }: {
  semesters: { id: string; title: string }[]; loadError?: string;
}) {
  const router = useRouter();
  const [section, setSection] = useState<"review" | "members">("review");
  const [semester, setSemester] = useState(semesters[0]?.id ?? "");
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      await endImageSession();
      localStorage.removeItem("ctut_current_user");
      sessionStorage.removeItem("ctut_current_user");
      router.replace("/dang-nhap");
    } catch {
      setLogoutError("Không thể đăng xuất. Vui lòng thử lại.");
      setLoggingOut(false);
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="Chức năng BTV Đoàn khoa" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={section === "review"} onClick={() => setSection("review")} className={`rounded-lg px-3 py-2 text-xs font-bold ${section === "review" ? "bg-[#007A87] text-white" : "bg-white text-[#007A87]"}`}>Duyệt điểm</button>
          <button type="button" aria-pressed={section === "members"} onClick={() => setSection("members")} className={`rounded-lg px-3 py-2 text-xs font-bold ${section === "members" ? "bg-[#007A87] text-white" : "bg-white text-[#007A87]"}`}>Quản lý đoàn viên</button>
        </nav>
        <button type="button" disabled={loggingOut} onClick={logout} className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">Đăng xuất</button>
      </div>
      {logoutError && <p role="alert" className="mb-3 text-sm text-red-700">{logoutError}</p>}
      {section === "members" ? <FacultyMembers /> : (
        <>
          <label className="mb-4 flex items-center gap-2 text-xs font-bold text-[#004A52]">
            Học kỳ
            <select value={semester} onChange={(event) => setSemester(event.target.value)} disabled={!semesters.length} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
              {semesters.length ? semesters.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)
                : <option value="">Chưa có học kỳ</option>}
            </select>
          </label>
          {loadError && <p role="alert" className="mb-3 text-sm text-red-700">{loadError}</p>}
          {semester && <FacultyReviews key={semester} semester={semester} />}
        </>
      )}
    </>
  );
}
