"use server";

import { createHash } from "node:crypto";
import { supabase } from "@/lib/supabase";
import qrcode from "qrcode-generator";

function normalizeMediaUrl(value: unknown, apiBase: string) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    return new URL(value.trim(), `${apiBase}/`).toString()
      .replace(/^http:\/\/media\.khanhduy\.id\.vn/i, "https://media.khanhduy.id.vn");
  } catch {
    return "";
  }
}

function signatureFor(params: Record<string, string>, secret: string) {
  const canonical = Object.entries(params).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}=${value}`).join("&");
  return createHash("sha256").update(canonical + secret).digest("hex");
}

export async function deleteCloudinaryProof(url: string) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !secret) return { error: "Máy chủ chưa cấu hình Cloudinary." } as const;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "res.cloudinary.com") return { skipped: true } as const;
    const prefix = `/${cloudName}/image/upload/`;
    if (!parsed.pathname.startsWith(prefix)) return { error: "Tệp không thuộc Cloudinary của hệ thống." } as const;
    const storedPath = parsed.pathname.slice(prefix.length).replace(/^v\d+\//, "");
    const publicId = decodeURIComponent(storedPath).replace(/\.[^/.]+$/, "");
    if (!publicId.startsWith("doankhoaktck/")) return { error: "Không được phép xóa tệp ngoài thư mục hệ thống." } as const;

    const params = { public_id: publicId, timestamp: String(Math.floor(Date.now() / 1000)) };
    const body = new URLSearchParams({ ...params, api_key: apiKey, signature: signatureFor(params, secret) });
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
      method: "POST",
      body,
      cache: "no-store",
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !["ok", "not found"].includes(result?.result)) {
      return { error: result?.error?.message || "Không xóa được tệp trên Cloudinary." } as const;
    }
    return { success: true } as const;
  } catch {
    return { error: "Đường dẫn Cloudinary không hợp lệ." } as const;
  }
}

export async function getEventQr(id: string) {
  const apiKey = process.env.MEDIA_STORAGE_API_KEY || process.env.GOOGLE_DRIVE_STORAGE_API_KEY;
  const apiBase = (process.env.MEDIA_STORAGE_API_URL || process.env.GOOGLE_DRIVE_STORAGE_API_URL || "https://media.khanhduy.id.vn").replace(/\/$/, "");
  if (!apiKey) return { error: "Chưa cấu hình MEDIA_STORAGE_API_KEY." };
  if (typeof id !== "string" || !/^[\w-]{1,128}$/.test(id)) return { error: "Mã sự kiện không hợp lệ." };
  const { data } = await supabase.from("events").select("id").eq("id", id).maybeSingle();
  if (!data) return { error: "Không tìm thấy sự kiện." };

  const qr = qrcode(0, "M");
  qr.addData(id);
  qr.make();
  const dataUrl = qr.createDataURL(8);
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return { error: "Không tạo được dữ liệu mã QR." };

  const createResponse = await fetch(`${apiBase}/api/v1/web/create`, {
    method: "POST",
    headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ folder: "website/qr" }),
    cache: "no-store",
  });
  const folder = await createResponse.json().catch(() => null);
  if (!createResponse.ok || typeof folder?.folderId !== "string") {
    return { error: folder?.error || "Không tạo được thư mục QR trên Media API." };
  }

  const form = new FormData();
  form.append("file", new Blob([Buffer.from(match[2], "base64")], { type: match[1] }), `qr-${id}-${Date.now()}.gif`);
  const response = await fetch(`${apiBase}/api/v1/web/upload?folderId=${encodeURIComponent(folder.folderId)}`, {
    method: "POST",
    headers: { "X-API-Key": apiKey },
    body: form,
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  const fileId = result?.id || result?.fileId || result?.data?.id || result?.data?.fileId
    || result?.file?.id || result?.file?.fileId || result?.data?.file?.id || result?.data?.file?.fileId;
  const thumbnailUrl = normalizeMediaUrl(
    result?.thumbnailUrl || result?.data?.thumbnailUrl || result?.file?.thumbnailUrl || result?.data?.file?.thumbnailUrl,
    apiBase,
  );
  const streamUrl = normalizeMediaUrl(
    result?.streamUrl || result?.data?.streamUrl || result?.file?.streamUrl || result?.data?.file?.streamUrl
      || (typeof fileId === "string" ? `${apiBase}/api/v1/web/stream/${encodeURIComponent(fileId)}` : ""),
    apiBase,
  );
  const displayUrl = thumbnailUrl || streamUrl;
  if (!response.ok || !displayUrl) return { error: result?.error || "Không lưu được mã QR trên Media API." };
  return { url: displayUrl, thumbnailUrl, streamUrl };
}
