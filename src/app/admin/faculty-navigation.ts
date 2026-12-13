import type { StaffNavItem } from "./StaffWorkspace";

export type FacultySection = "review" | "members" | "legacy" | "events";

export const facultyNavigation: { label: string; items: StaffNavItem<FacultySection>[] }[] = [
  { label: "Đoàn khoa", items: [
    { id: "review", label: "Duyệt điểm rèn luyện", icon: "check" },
    { id: "members", label: "Quản lý đoàn viên", icon: "users" },
    { id: "events", label: "Sự kiện & Điểm danh", icon: "calendar", href: "/admin/su-kien" },
  ] },
  { label: "Tài khoản", items: [{ id: "legacy", label: "Tài khoản BCH cũ", icon: "shield" }] },
];
