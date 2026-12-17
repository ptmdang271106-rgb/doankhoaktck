import type { StaffNavItem } from "./StaffWorkspace";

export type FacultySection = "review" | "members" | "submission" | "events";

export const facultyNavigation: { label: string; items: StaffNavItem<FacultySection>[] }[] = [
  { label: "Đoàn khoa", items: [
    { id: "review", label: "Duyệt điểm rèn luyện", icon: "check" },
    { id: "members", label: "Quản lý đoàn viên", icon: "users" },
    { id: "events", label: "Sự kiện & điểm danh", icon: "calendar", href: "/admin/su-kien" },
  ] },
  { label: "Quản lý", items: [{ id: "submission", label: "Quản lý nộp DRL", icon: "shield" }] },
];
