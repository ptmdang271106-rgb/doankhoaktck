import { redirect } from "next/navigation";
import { branchAttendancePrefix } from "@/lib/event-attendance";
import { currentStaff, staffDatabase } from "@/lib/staff-session";
import EventAttendanceWorkspace from "./workspace";
import StaffWorkspace, { type StaffNavItem } from "../StaffWorkspace";
import { facultyNavigation } from "../faculty-navigation";

export default async function FacultyEventsPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return <main className="p-6 text-sm text-red-700">Máy chủ chưa cấu hình quyền quản lý sự kiện.</main>;
  }
  const user = await currentStaff();
  if (!user) redirect("/dang-nhap?redirect=/admin/su-kien");
  if (user.role === "branch_admin") redirect("/admin/chi-doan");
  const { event } = await searchParams;
  const { data, error } = await staffDatabase().from("events").select("id,title,category")
    .or(`category.is.null,category.not.like.${branchAttendancePrefix}%`).order("created_at", { ascending: false });
  const administrator = user.role === "super_admin";
  const groups: { label: string; items: StaffNavItem<string>[] }[] = administrator
    ? [{ label: "Hoạt động", items: [
      { id: "admin", label: "Quản trị hệ thống", icon: "shield", href: "/admin" },
      { id: "events", label: "Sự kiện & điểm danh", icon: "calendar", href: "/admin/su-kien" },
    ] }]
    : facultyNavigation.map((group) => ({
      ...group,
      items: group.items.map((item) => ({ ...item, href: item.href || `/admin/btv?view=${item.id}` })),
    }));
  return (
    <StaffWorkspace role={administrator ? "Quản trị hệ thống" : "BTV Đoàn khoa"} account={user.fullName} active="events"
      groups={groups} returnHref={administrator ? "/admin" : "/admin/btv"} returnLabel="Quản trị" showLogout>
        {error ? <p role="alert" className="text-sm text-red-700">Không tải được sự kiện. Vui lòng tải lại trang.</p>
          : <EventAttendanceWorkspace events={data ?? []} initialEvent={typeof event === "string" ? event : undefined} />}
    </StaffWorkspace>
  );
}
