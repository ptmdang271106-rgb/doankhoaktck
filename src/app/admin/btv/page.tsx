import { redirect } from "next/navigation";
import { pickCurrentSemester } from "@/lib/branch-workflow";
import { currentStaff, staffDatabase } from "@/lib/staff-session";
import { FacultyReviewWorkspace } from "../BranchReviews";

export default async function FacultyReviewPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return <main className="p-6 text-sm text-red-700">Cần cấu hình Supabase phía máy chủ để mở trang BTV Đoàn khoa.</main>;
  }
  const user = await currentStaff();
  if (!user) redirect("/dang-nhap?redirect=/admin/btv");
  if (user.role === "branch_admin") redirect("/admin/chi-doan");

  const { data, error } = await staffDatabase().from("drl_semesters")
    .select("id,title,start_date,end_date,is_active,closed_at").order("created_at", { ascending: false });

  const { view } = await searchParams;
  const initialSection = view === "members" ? view : view === "legacy" || view === "submission" ? "submission" : "review";
  const initialSemester = pickCurrentSemester(data ?? [])?.id ?? "";
  return <FacultyReviewWorkspace key={initialSection} account={user.fullName} administrator={user.role === "super_admin"}
    initialSection={initialSection} semesters={data ?? []} initialSemester={initialSemester}
    loadError={error ? "Không tải được học kỳ. Vui lòng tải lại trang." : undefined} />;
}
