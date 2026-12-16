import { NextResponse } from "next/server";
import { currentProofUrl } from "@/lib/media-urls";

export const runtime = "nodejs";

const MEDIA_GROUPS = new Set(["minhchung", "avatar", "file", "web"]);

function mediaConfig() {
  return {
    apiKey: process.env.MEDIA_STORAGE_API_KEY || process.env.GOOGLE_DRIVE_STORAGE_API_KEY || "",
    apiBase: (process.env.MEDIA_STORAGE_API_URL || process.env.GOOGLE_DRIVE_STORAGE_API_URL || "https://media.khanhduy.id.vn").replace(/\/$/, ""),
  };
}

function safeFolderPath(value: string) {
  return value.split("/")
    .map((part) => part.trim().replace(/[\\\x00-\x1f]/g, "-").replace(/^\.+$|[<>:"|?*]/g, "-"))
    .filter(Boolean)
    .slice(0, 20)
    .join("/");
}

async function readApiResponse(response: Response) {
  const raw = await response.text();
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return { error: raw.slice(0, 500) }; }
}

function normalizeMediaUrl(value: unknown, apiBase: string) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    return new URL(value.trim(), `${apiBase}/`).toString()
      .replace(/^http:\/\/media\.khanhduy\.id\.vn/i, "https://media.khanhduy.id.vn");
  } catch {
    return "";
  }
}

export async function POST(request: Request) {
  try {
    const { apiKey, apiBase } = mediaConfig();
    if (!apiKey) return NextResponse.json({ error: "Chưa cấu hình MEDIA_STORAGE_API_KEY." }, { status: 503 });

    const requestUrl = new URL(request.url);
    const requestedGroup = requestUrl.searchParams.get("group") || "minhchung";
    if (!MEDIA_GROUPS.has(requestedGroup)) return NextResponse.json({ error: "Nhóm lưu trữ Media không hợp lệ." }, { status: 400 });
    const declaredMimeType = (requestUrl.searchParams.get("mimeType") || "").trim().toLowerCase();
    if (requestedGroup === "avatar" && declaredMimeType && !["image/jpeg", "image/png", "image/webp"].includes(declaredMimeType)) {
      return NextResponse.json({ error: "Ảnh đại diện chỉ chấp nhận tệp JPG, PNG hoặc WEBP." }, { status: 415 });
    }
    const group = requestedGroup === "minhchung" || requestedGroup === "avatar" || requestedGroup === "file"
      ? requestedGroup
      : declaredMimeType
        ? (declaredMimeType.startsWith("image/") ? "web" : "file")
        : requestedGroup;
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      return NextResponse.json({ error: "Yêu cầu tải tệp phải dùng multipart/form-data." }, { status: 415 });
    }
    if (!request.body) return NextResponse.json({ error: "Không tìm thấy dữ liệu tệp tải lên." }, { status: 400 });

    const folder = safeFolderPath(requestUrl.searchParams.get("folder") || "");
    let folderId = "";
    if (folder) {
      const createResponse = await fetch(`${apiBase}/api/v1/${group}/create`, {
        method: "POST",
        headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ folder }),
        cache: "no-store",
      });
      const created = await readApiResponse(createResponse);
      if (!createResponse.ok || typeof created?.folderId !== "string") {
        return NextResponse.json({ error: created?.error || "Không tạo được thư mục Media." }, { status: createResponse.status || 502 });
      }
      folderId = created.folderId;
    }

    const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
    const uploadResponse = await fetch(`${apiBase}/api/v1/${group}/upload${query}`, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": contentType },
      body: request.body,
      duplex: "half",
      cache: "no-store",
    } as RequestInit & { duplex: "half" });
    const uploaded = await readApiResponse(uploadResponse);
    const fileId = uploaded?.id || uploaded?.fileId || uploaded?.data?.id || uploaded?.data?.fileId
      || uploaded?.file?.id || uploaded?.file?.fileId || uploaded?.data?.file?.id || uploaded?.data?.file?.fileId;
    const mimeType = uploaded?.mimeType || uploaded?.data?.mimeType || uploaded?.file?.mimeType || uploaded?.data?.file?.mimeType;
    const rawThumbnailUrl = uploaded?.thumbnailUrl || uploaded?.data?.thumbnailUrl
      || uploaded?.file?.thumbnailUrl || uploaded?.data?.file?.thumbnailUrl;
    // Media API chỉ trả thumbnailUrl cho ảnh; ưu tiên trường này ngay cả khi
    // metadata MIME của một số file bị trống hoặc chưa xử lý xong.
    const isImage = Boolean(rawThumbnailUrl)
      || declaredMimeType.startsWith("image/")
      || (typeof mimeType === "string" && mimeType.startsWith("image/"));
    const thumbnailUrl = isImage
      ? normalizeMediaUrl(rawThumbnailUrl, apiBase)
      : "";
    const streamUrl = normalizeMediaUrl(
      uploaded?.streamUrl || uploaded?.data?.streamUrl || uploaded?.file?.streamUrl || uploaded?.data?.file?.streamUrl
        || (typeof fileId === "string" ? `${apiBase}/api/v1/${group}/stream/${encodeURIComponent(fileId)}` : ""),
      apiBase,
    );
    const displayUrl = thumbnailUrl || streamUrl;
    if (!uploadResponse.ok || !displayUrl) {
      return NextResponse.json({ error: uploaded?.error || `Media API trả lỗi HTTP ${uploadResponse.status}.` }, { status: uploadResponse.status || 502 });
    }

    return NextResponse.json({
      url: displayUrl,
      thumbnailUrl,
      streamUrl,
      storage: "media-api",
      group,
      id: fileId || null,
      mimeType: typeof mimeType === "string" ? mimeType : null,
      name: uploaded?.name || uploaded?.fileName || uploaded?.data?.name || uploaded?.data?.fileName
        || uploaded?.file?.name || uploaded?.file?.fileName || uploaded?.data?.file?.name || uploaded?.data?.file?.fileName || null,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không kết nối được Media API." }, { status: 502 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { apiKey, apiBase } = mediaConfig();
    if (!apiKey) return NextResponse.json({ error: "Chưa cấu hình MEDIA_STORAGE_API_KEY." }, { status: 503 });
    const body = await request.json().catch(() => null);
    const rawUrl = typeof body?.url === "string" ? body.url : "";
    if (!rawUrl) return NextResponse.json({ error: "Thiếu đường dẫn tệp cần xóa." }, { status: 400 });
    const parsed = currentProofUrl(new URL(rawUrl));
    const expected = new URL(apiBase);
    const pathMatch = parsed.pathname.match(/^\/api\/v1\/(minhchung|avatar|file|web)\/(?:stream|thumbnail)\/([A-Za-z0-9_-]{1,256})\/?$/);
    const queryMatch = parsed.pathname.match(/^\/api\/v1\/(minhchung|avatar|file|web)\/(?:stream|thumbnail)\/?$/);
    const queryFileId = parsed.searchParams.get("id") || parsed.searchParams.get("fileId") || "";
    const group = pathMatch?.[1] || queryMatch?.[1] || "";
    const fileId = pathMatch?.[2] || queryFileId;
    if (parsed.hostname !== expected.hostname || !MEDIA_GROUPS.has(group) || !/^[A-Za-z0-9_-]{1,256}$/.test(fileId)) {
      return NextResponse.json({ error: "Đường dẫn không thuộc Media Storage API." }, { status: 400 });
    }
    const response = await fetch(`${apiBase}/api/v1/${group}/delete?id=${encodeURIComponent(fileId)}`, {
      method: "DELETE", headers: { "X-API-Key": apiKey }, cache: "no-store",
    });
    const result = await readApiResponse(response);
    if (!response.ok) return NextResponse.json({ error: result?.error || `Media API trả lỗi HTTP ${response.status}.` }, { status: response.status || 502 });
    return NextResponse.json({ success: true, deleted: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không xóa được tệp Media." }, { status: 400 });
  }
}
