"use server";

import { randomUUID } from "node:crypto";
import { currentStaff, staffDatabase } from "@/lib/staff-session";
import { criterionCode, DRL_SECTIONS_FULL } from "@/lib/drl-criteria";
import {
  branchAttendancePrefix, eventCheckinSource, eventCheckinTitle, eventDateTime, legacyEventCheckinSource,
  reconcileEventAttendance, type EventCheckin, type EventRegistration,
} from "@/lib/event-attendance";

const denied = "Chỉ Admin và BTV Đoàn khoa được quản lý sự kiện.";

async function canManageEvents() {
  const user = await currentStaff();
  return user?.role === "super_admin" || user?.role === "faculty_reviewer";
}

async function readAll<T>(readPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await readPage(offset, offset + 499);
    if (error || !data) throw new Error(error?.message || "Không tải được danh sách.");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

export async function createFacultyEvent(input: {
  title: string; location: string; category: string; categoryCode: string; categoryLabel?: string;
  points: number; start: string; end: string; description: string; useCampusGps: boolean;
}) {
  if (!(await canManageEvents())) return { error: denied };
  const title = input.title.trim();
  const location = input.location.trim();
  const start = eventDateTime(input.start);
  const end = eventDateTime(input.end);
  if (!title || !location || !(end > start) || !["Phong trào", "Học thuật - NCKH", "Tình nguyện"].includes(input.category)) {
    return { error: "Nhập tên, địa điểm và giờ kết thúc điểm danh sau giờ bắt đầu." };
  }
  if (!Number.isInteger(input.points) || input.points < 1 || input.points > 10 ||
    !DRL_SECTIONS_FULL.some((section) => section.items.some((item) => criterionCode(item.id) === input.categoryCode))) {
    return { error: "Mục ĐRL hoặc số điểm của sự kiện chưa hợp lệ." };
  }
  const id = `ev-${randomUUID()}`;
  const { error } = await staffDatabase().from("events").insert({
    id, title, location, category: input.category, category_code: input.categoryCode,
    category_label: input.categoryLabel || input.categoryCode, points: input.points, description: input.description,
    time: new Date(start).toISOString(), deadline: new Date(end).toISOString(),
    lat: 10.0469, lng: 105.7681, gps_radius: input.useCampusGps ? "200" : "none",
  });
  return error ? { error: error.message } : { id };
}

export async function getFacultyEventAttendance(eventId: string) {
  if (!(await canManageEvents())) return { error: denied };
  if (typeof eventId !== "string" || !/^[\w-]{1,128}$/.test(eventId)) return { error: "Mã sự kiện không hợp lệ." };
  const db = staffDatabase();
  const { data: event, error } = await db.from("events").select("id,title,time,deadline,location,category").eq("id", eventId).maybeSingle();
  if (error || !event || String(event.category ?? "").startsWith(branchAttendancePrefix)) {
    return { error: "Không tìm thấy sự kiện Đoàn khoa." };
  }
  try {
    const sameTitle = await db.from("events").select("id").eq("title", event.title).neq("id", eventId).limit(1);
    if (sameTitle.error) throw new Error(sameTitle.error.message);
    const titleIsUnique = sameTitle.data.length === 0;
    const regPage = () => db.from("registrations").select("mssv,full_name,student_class")
      .order("mssv").order("full_name").order("student_class");
    const checkinPage = () => db.from("proofs").select("mssv,full_name,created_at").order("id");
    const [registrations, checkins, legacyRegistrations, legacyCheckins] = await Promise.all([
      readAll<EventRegistration>((from, to) => regPage().eq("event_id", eventId).range(from, to)),
      readAll<EventCheckin>((from, to) => checkinPage().eq("source", eventCheckinSource(eventId)).range(from, to)),
      readAll<EventRegistration>((from, to) => regPage().is("event_id", null).eq("event_title", event.title).range(from, to)),
      readAll<EventCheckin>((from, to) => checkinPage().eq("source", legacyEventCheckinSource)
        .eq("title", eventCheckinTitle(event.title)).range(from, to)),
    ]);
    if (titleIsUnique) {
      registrations.push(...legacyRegistrations);
      checkins.push(...legacyCheckins);
    }
    const knownClasses = new Set(registrations.filter((row) => row.student_class)
      .map((row) => String(row.mssv || "").trim().toUpperCase()));
    const missingClasses = [...new Set([...registrations, ...checkins].map((row) => String(row.mssv || "").trim().toUpperCase()))]
      .filter((mssv) => mssv && !knownClasses.has(mssv));
    const batches = [];
    for (let index = 0; index < missingClasses.length; index += 60) batches.push(missingClasses.slice(index, index + 60));
    const directory = await Promise.all(batches.map(async (ids) => {
      const result = await db.from("students").select("mssv,full_name,student_class").in("mssv", ids);
      if (result.error) throw new Error(result.error.message);
      return result.data;
    }));
    return {
      data: {
        event, rows: reconcileEventAttendance(registrations, checkins, directory.flat()),
        ambiguousLegacyCount: titleIsUnique ? 0 : legacyRegistrations.length + legacyCheckins.length,
      },
    };
  } catch {
    return { error: "Không tải đủ dữ liệu đăng ký hoặc điểm danh. Vui lòng thử lại." };
  }
}
