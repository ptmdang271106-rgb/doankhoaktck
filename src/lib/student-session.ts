import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const cookieName = "ctut_student_session";
const lifetime = 7 * 24 * 60 * 60;

function sign(value: string) {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!).update(value).digest("hex");
}

export async function startStudentSession(mssv: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  const session = Buffer.from(JSON.stringify({ mssv, expires: Date.now() + lifetime * 1000 })).toString("base64url");
  (await cookies()).set(cookieName, `${session}.${sign("student-session:" + session)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: lifetime,
  });
}

export async function currentStudentMssv() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const match = (await cookies()).get(cookieName)?.value.match(/^([\w-]+)\.([a-f0-9]{64})$/);
  if (!match || !timingSafeEqual(Buffer.from(match[2], "hex"), Buffer.from(sign("student-session:" + match[1]), "hex"))) return null;
  const { mssv, expires } = JSON.parse(Buffer.from(match[1], "base64url").toString());
  return typeof mssv === "string" && Date.now() < expires ? mssv : null;
}

export async function clearStudentSession() {
  (await cookies()).delete(cookieName);
}

export function studentDraftTopic(mssv: string, semester: string) {
  return "drl-draft-" + sign(JSON.stringify(["student-draft", mssv, semester]));
}
