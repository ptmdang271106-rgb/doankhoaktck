import Link from "next/link";
import { redirect } from "next/navigation";
import { currentStaff, staffDatabase } from "@/lib/staff-session";
import { FacultyReviewWorkspace } from "../BranchReviews";

export default async function FacultyReviewPage() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return <main className="p-6 text-sm text-red-700">Cần cấu hình Supabase phía máy chủ để mở trang BTV Đoàn khoa.</main>;
  }
  const user = await currentStaff();
  if (!user) redirect("/dang-nhap?redirect=/admin/btv");
  if (user.role === "branch_admin") redirect("/admin/chi-doan");

  const { data, error } = await staffDatabase().from("drl_semesters")
    .select("id,title").order("created_at", { ascending: false });

  return (
    <main className="min-h-screen bg-slate-50 px-3 py-6 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-lg font-black text-[#004A52]">BTV Đoàn khoa · Duyệt điểm rèn luyện</h1>
            <p className="text-xs text-slate-600">{user.fullName}</p>
          </div>
          <Link href={user.role === "super_admin" ? "/admin" : "/"} className="text-xs font-bold text-[#007A87]">
            {user.role === "super_admin" ? "Về trang quản trị" : "Về trang chủ"}
          </Link>
        </header>
        <FacultyReviewWorkspace semesters={data ?? []} loadError={error ? "Không tải được học kỳ. Vui lòng tải lại trang." : undefined} />
      </div>
    </main>
  );
}
