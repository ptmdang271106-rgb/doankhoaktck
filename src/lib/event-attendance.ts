export const branchAttendancePrefix = "Điểm danh Chi đoàn:";
export const legacyEventCheckinSource = "Điểm danh QR (GPS)";
export const eventCheckinSource = (eventId: string) => `${legacyEventCheckinSource}:${eventId}`;
export const eventCheckinTitle = (title: string) => `Được điểm danh hoạt động Tại sự kiện "${title}"`;

export type EventRegistration = { mssv: string; full_name?: string; student_class?: string };
export type EventCheckin = { mssv: string; full_name?: string; created_at?: string };
export type EventAttendanceStatus = "present" | "absent" | "walkIn";

export const eventAttendanceLabels: Record<EventAttendanceStatus, string> = {
  present: "Đã đăng ký và điểm danh",
  absent: "Đã đăng ký, chưa điểm danh",
  walkIn: "Chưa đăng ký, đã điểm danh",
};

export function eventDateTime(value: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? Date.parse(`${value}:00+07:00`) : NaN;
}

export function registrationClosed(event: { time?: string; deadline?: string }, now = Date.now()) {
  const time = event.time ?? "";
  const deadline = event.deadline ?? "";
  const startsAt = Date.parse(time);
  return time.includes("T") && deadline.includes("T") && Date.parse(deadline) > startsAt && now >= startsAt;
}

export function formatEventTime(value?: string | null) {
  const timestamp = Date.parse(value ?? "");
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : value || "";
}

export function reconcileEventAttendance(registrations: EventRegistration[], checkins: EventCheckin[], students: EventRegistration[]) {
  const key = (value: string) => String(value ?? "").trim().toUpperCase();
  const registered = new Map<string, EventRegistration>();
  const checkedIn = new Map<string, EventCheckin>();
  const directory = new Map(students.map((student) => [key(student.mssv), student]));
  for (const row of registrations) {
    const mssv = key(row.mssv);
    if (mssv && !registered.has(mssv)) registered.set(mssv, row);
  }
  for (const row of checkins) {
    const mssv = key(row.mssv);
    if (!mssv) continue;
    const previous = checkedIn.get(mssv);
    if (!previous || Date.parse(row.created_at || "") < (Date.parse(previous.created_at || "") || Infinity)) {
      checkedIn.set(mssv, row);
    }
  }
  return [...new Set([...registered.keys(), ...checkedIn.keys()])].map((mssv) => {
    const registration = registered.get(mssv);
    const checkin = checkedIn.get(mssv);
    const student = directory.get(mssv);
    const status: EventAttendanceStatus = registration ? (checkin ? "present" : "absent") : "walkIn";
    return {
      mssv, status,
      name: registration?.full_name || checkin?.full_name || student?.full_name || "",
      studentClass: registration?.student_class || student?.student_class || "",
      checkedInAt: checkin?.created_at || null,
    };
  }).sort((a, b) => a.studentClass.localeCompare(b.studentClass, "vi") ||
    a.name.localeCompare(b.name, "vi") || a.mssv.localeCompare(b.mssv));
}
