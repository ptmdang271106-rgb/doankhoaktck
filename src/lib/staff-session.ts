import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { BranchRank } from "./branch-workflow";
import { getOfficerRole } from "./officer-roles";

const cookieName = "ctut_staff_session";
const maxAge = 7 * 24 * 60 * 60;

export function staffDatabase() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Máy chủ chưa cấu hình SUPABASE_SERVICE_ROLE_KEY.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function signature(payload: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.ADMIN_PASSWORD;
  if (!secret) throw new Error("Máy chủ chưa cấu hình phiên quản trị.");
  return createHmac("sha256", secret).update("ctut-staff:" + payload).digest();
}

export async function startStaffSession(username: string, admin: boolean, officerId?: string, password?: string) {
  const credential = officerId ? signature(JSON.stringify([officerId, password])).toString("hex") : undefined;
  const payload = Buffer.from(JSON.stringify({ username, admin, officerId, credential, expires: Date.now() + maxAge * 1000 })).toString("base64url");
  (await cookies()).set(cookieName, payload + "." + signature(payload).toString("hex"), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge,
  });
}

export async function clearStaffSession() {
  (await cookies()).delete(cookieName);
}

export async function currentStaff() {
  const token = (await cookies()).get(cookieName)?.value;
  const match = token?.match(/^([\w-]+)\.([a-f0-9]{64})$/);
  if (!match || !timingSafeEqual(Buffer.from(match[2], "hex"), signature(match[1]))) return null;
  const { username, admin, officerId, credential, expires } = JSON.parse(Buffer.from(match[1], "base64url").toString());
  if (expires <= Date.now()) return null;
  if (admin && username === process.env.ADMIN_USERNAME) {
    return { role: "super_admin" as const, username: username as string, studentClass: "", fullName: "BTV Đoàn khoa" };
  }

  if (!officerId || !credential) return null;
  const { data, error } = await staffDatabase().from("branch_officers")
    .select("username,full_name,branch_class,branch_rank,password").eq("id", officerId).eq("username", username).maybeSingle();
  if (error) throw error;
  if (!data || credential !== signature(JSON.stringify([officerId, data.password])).toString("hex")) return null;
  const role = getOfficerRole(data.branch_class);
  if (role === "content_editor" || role === "faculty_board") return null;
  if (role === "faculty_reviewer") {
    return { role: "faculty_reviewer" as const, username: data.username as string, fullName: data.full_name as string };
  }
  return {
    role: "branch_admin" as const, username: data.username as string, studentClass: String(data.branch_class).trim(),
    fullName: data.full_name as string, branchRank: data.branch_rank as BranchRank,
  };
}
