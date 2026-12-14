"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { endImageSession } from "@/app/dang-nhap/actions";
import {
  changeBranchReview, getApprovedBranchScores, getBranchReviews,
  listLegacyFacultyBoardAccounts, revokeLegacyFacultyBoardAccount,
} from "./branch-actions";
import FacultyMembers from "./FacultyMembers";
import FacultySubmissionDialog from "./FacultySubmissionDialog";
import StaffWorkspace, { WorkspaceStats } from "./StaffWorkspace";
import { facultyNavigation, type FacultySection } from "./faculty-navigation";
import type { BranchSubmittedScore as Score } from "@/lib/branch-workflow";
import { criterionCode, DRL_SECTIONS_FULL } from "@/lib/drl-criteria";

type Review = NonNullable<Awaited<ReturnType<typeof getBranchReviews>>["data"]>[number];
const exportedCriteria = DRL_SECTIONS_FULL.flatMap((section) => section.items);

function exportedBranchDetails(details: Score["details"]) {
  return Object.fromEntries(exportedCriteria.map((item) => [
    `Chi đoàn ${criterionCode(item.id)}`, details?.[item.id] ?? "",
  ]));
}

function publishedScoreFor(review: Review, mssv: string) {
  return "published_scores" in review ? review.published_scores[mssv] ?? null : null;
}

export async function approvedScoreFile(semester: string) {
  const { data: review, error } = await getApprovedBranchScores(semester);
  if (!review) throw new Error(error);
  const xlsx = await import("xlsx");
  const rows = (review.scores as Score[]).map((score) => ({
    "MSSV": score.mssv, "Họ tên": score.name, "Chi đoàn": review.branch_class,
    "Trạng thái phiếu": score.submitted === false ? "Chưa nộp" : "Đã nộp",
    "Điểm tự chấm đã nộp": score.submitted === false ? "" : score.selfScore,
    "Điểm chi đoàn chấm": score.score, "Điểm BTV duyệt": review.published_scores?.[score.mssv] ?? "",
    ...exportedBranchDetails(score.details),
  }));
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(rows), "Điểm rèn luyện");
  const filename = [semester, review.branch_class].join("-").replace(/[<>:"/\\|?*]/g, "-");
  xlsx.writeFile(workbook, "diem-ren-luyen-" + filename + ".xlsx");
}

async function exportFacultyScores(reviews: Review[], semester: string) {
  const xlsx = await import("xlsx");
  const workbook = xlsx.utils.book_new();
  const groups = reviews.map((review) => {
    const approved = new Set<string>(review.approved_mssvs);
    const roster = [...review.scores as Score[]].sort((a, b) => {
      const aName = a.name?.trim().split(/\s+/).at(-1) ?? "";
      const bName = b.name?.trim().split(/\s+/).at(-1) ?? "";
      return aName.localeCompare(bName, "vi", { sensitivity: "base" }) || a.name.localeCompare(b.name, "vi");
    });
    return {
      branch: review.branch_class,
      rows: roster.map((score) => ({
        "MSSV": score.mssv,
        "Họ tên": score.name,
        "Chi đoàn": review.branch_class,
        "Trạng thái phiếu": score.submitted === false ? "Chưa nộp" : "Đã nộp",
        "Điểm tự chấm đã nộp": score.submitted === false ? "" : score.selfScore,
        "Điểm chi đoàn chấm": score.score,
        "Điểm BTV duyệt": review.approved_at || approved.has(score.mssv) ? publishedScoreFor(review, score.mssv) ?? "" : "",
        "Chi tiết": score.details ?? {},
      })),
    };
  });

  const overview = groups.flatMap(({ rows }) => rows.map(({ "Chi tiết": details, ...row }) => row));
  xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(overview), "Tổng hợp ĐRL");
  const usedNames = new Set(["tổng hợp đrl"]);
  for (const { branch, rows } of groups) {
    const base = branch.replace(/[\\/?:*\[\]]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 31) || "Chi đoàn";
    let name = base;
    for (let index = 2; usedNames.has(name.toLowerCase()); index++) {
      const suffix = ` (${index})`;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    usedNames.add(name.toLowerCase());
    const sheet = xlsx.utils.json_to_sheet(rows.map(({ "Chi tiết": details, ...row }) => ({ ...row, ...exportedBranchDetails(details) })));
    xlsx.utils.book_append_sheet(workbook, sheet, name);
  }
  const filename = semester.replace(/[<>:"/\\|?*]/g, "-");
  xlsx.writeFile(workbook, `diem-drl-${filename}-toan-khoa.xlsx`);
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
  const [exporting, setExporting] = useState(false);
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

  async function exportAll() {
    if (!result?.data?.length) return;
    setExporting(true);
    setError("");
    try {
      await exportFacultyScores(result.data, semester);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xuất được bảng điểm toàn khoa.");
    } finally {
      setExporting(false);
    }
  }

  const reviews = result?.data ?? [];
  const totals = reviews.reduce((sum, review) => {
    const count = (review.scores as Score[]).length;
    const approved = review.approved_at ? count : review.approved_mssvs?.length || 0;
    return { approved: sum.approved + approved, pending: sum.pending + Math.max(0, count - approved) };
  }, { approved: 0, pending: 0 });
  return (
    <>
    {result?.data && (
      <WorkspaceStats items={[
        { label: "Chi đoàn đã gửi", value: reviews.length, icon: "users" },
        { label: "Phiếu chờ duyệt", value: totals.pending, icon: "file", tone: "amber" },
        { label: "Phiếu đã duyệt", value: totals.approved, icon: "check", tone: "neutral" },
      ]} />
    )}
    <section className="mb-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#004A52]">Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa</h2>
        <button type="button" disabled={exporting || !result?.data?.length} onClick={exportAll} className="rounded-lg border border-teal-200 px-3 py-2 text-xs font-bold text-teal-800 disabled:opacity-50">
          {exporting ? "Đang xuất..." : "Xuất ĐRL toàn khoa"}
        </button>
      </div>
      {(error || result?.error) && <p role="alert" className="text-xs text-red-700">{error || result?.error}</p>}
      {!result && <p role="status" className="text-sm text-slate-600">Đang tải bảng điểm các chi đoàn...</p>}
      {result?.data?.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Học kỳ này chưa có chi đoàn gửi bảng điểm.</p>}
      {result?.data?.map((review) => {
        const scores = review.scores as Score[];
        const approved = new Set<string>(review.approved_mssvs);
        const approvedCount = review.approved_at ? scores.length : approved.size;
        return (
          <details key={review.branch_class} className="staff-disclosure rounded-xl border border-slate-200 p-3 text-xs">
            <summary className="cursor-pointer font-bold text-[#004A52]">
              <span>{review.branch_class}</span>
              <span className="staff-review-count">Đã duyệt {approvedCount}/{scores.length}</span>
            </summary>
            <div className="mt-2 sm:max-h-[28rem] overflow-auto">
              <table className="staff-responsive-table w-full text-left">
                <thead className="bg-slate-50 text-slate-700"><tr><th className="p-2">MSSV</th><th className="p-2">Họ tên</th><th className="p-2">Phiếu ĐRL</th><th className="p-2">Tự chấm đã nộp</th><th className="p-2">Chi đoàn chấm</th><th className="p-2">BTV duyệt</th><th className="p-2">Chi tiết</th></tr></thead>
                <tbody>{scores.map((score) => {
                  const publishedScore = publishedScoreFor(review, score.mssv);
                  return (
                    <tr key={score.mssv} className={`border-t border-slate-100 ${score.selfScore > 0 || score.score > 0 ? "bg-emerald-50 hover:bg-emerald-100/70" : "hover:bg-slate-50"}`}>
                      <td className="p-2" data-label="MSSV">{score.mssv}</td>
                      <td className="p-2 font-bold" data-label="Họ tên">{score.name}</td>
                      <td className="p-2" data-label="Phiếu ĐRL">{score.submitted === false ? "Chưa nộp" : "Đã nộp"}</td>
                      <td className="p-2" data-label="Tự chấm đã nộp">{score.submitted === false ? "—" : (score.selfScore ?? "—")}</td>
                      <td className="p-2" data-label="Chi đoàn chấm">{score.score ?? "—"}</td>
                      <td className="p-2" data-label="BTV duyệt">
                        {review.approved_at || approved.has(score.mssv)
                          ? <span className="font-semibold text-teal-700">
                            {publishedScore === null
                              ? "Đã duyệt · Chưa có điểm công bố" : `Đã duyệt · ${publishedScore} đ`}
                          </span>
                          : <button type="button" disabled={pending} aria-label={`Duyệt điểm cho ${score.name} (${score.mssv})`} onClick={() => approve(review.branch_class, score)} className="rounded-lg border border-teal-200 px-2 py-1 font-bold text-teal-800 disabled:opacity-50">Duyệt</button>}
                      </td>
                      <td className="p-2">
                        <button type="button" aria-label={`Xem phiếu của ${score.name} (${score.mssv})`} onClick={() => setSelected({ branch: review.branch_class, mssv: score.mssv })} className="rounded-lg border border-slate-200 px-2 py-1 font-bold text-[#007A87] hover:bg-teal-50">Xem phiếu</button>
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            {!review.approved_at && <button type="button" disabled={pending} onClick={() => approve(review.branch_class)} className="mt-3 rounded-lg bg-[#007A87] px-3 py-2 font-bold text-white disabled:opacity-50">Duyệt cả lớp</button>}
          </details>
        );
      })}
      {selected && <FacultySubmissionDialog semester={semester} branch={selected.branch} mssv={selected.mssv} onClose={() => setSelected(null)} />}
    </section>
    </>
  );
}

function LegacyFacultyAccounts() {
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof listLegacyFacultyBoardAccounts>>["data"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    listLegacyFacultyBoardAccounts().then((result) => {
      if (active) {
        setAccounts(result.data);
        setError(result.error || "");
      }
    }).catch(() => { if (active) setError("Không tải được tài khoản BCH Đoàn khoa cũ."); });
    return () => { active = false; };
  }, []);

  async function revoke(id: number, username: string) {
    if (!confirm(`Thu hồi tài khoản BCH Đoàn khoa "${username}"?`)) return;
    setBusy(true);
    setError("");
    try {
      const result = await revokeLegacyFacultyBoardAccount(id);
      if (result.error) setError(result.error);
      else setAccounts((values) => values?.filter((account) => account.id !== id));
    } catch {
      setError("Không thu hồi được tài khoản.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {accounts?.length === 0 && <p className="text-slate-600">Không còn tài khoản BCH Đoàn khoa cũ.</p>}
      <ul className="divide-y divide-slate-100">
        {accounts?.map((account) => (
          <li key={account.id} className="flex items-center justify-between gap-3 py-2">
            <span>{account.full_name} · {account.username}</span>
            <button type="button" disabled={busy} onClick={() => revoke(account.id, account.username)} className="text-xs font-bold text-red-700 disabled:opacity-50">Thu hồi</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FacultyReviewWorkspace({ semesters, loadError, account, administrator, initialSection }: {
  semesters: { id: string; title: string }[]; loadError?: string; account: string; administrator: boolean;
  initialSection: Exclude<FacultySection, "events">;
}) {
  const router = useRouter();
  const [section, setSection] = useState<FacultySection>(initialSection);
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
    <StaffWorkspace role="BTV Đoàn khoa" account={account} active={section} groups={facultyNavigation} onSelect={setSection}
      onLogout={logout} logoutPending={loggingOut} returnHref={administrator ? "/admin" : "/"} returnLabel={administrator ? "Quản trị" : "Trang chủ"}>
      {logoutError && <p role="alert" className="mb-3 text-sm text-red-700">{logoutError}</p>}
      {section === "members" && <FacultyMembers />}
      {section === "legacy" && <LegacyFacultyAccounts />}
      {section === "review" && (
        <>
          <label className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-[#004A52]">
            Học kỳ
            <select value={semester} onChange={(event) => setSemester(event.target.value)} disabled={!semesters.length} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2">
              {semesters.length ? semesters.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)
                : <option value="">Chưa có học kỳ</option>}
            </select>
          </label>
          {loadError && <p role="alert" className="mb-3 text-sm text-red-700">{loadError}</p>}
          {semester && <FacultyReviews key={semester} semester={semester} />}
        </>
      )}
    </StaffWorkspace>
  );
}
