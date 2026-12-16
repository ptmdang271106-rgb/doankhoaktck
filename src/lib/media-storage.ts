export type MediaStorageGroup = "minhchung" | "avatar" | "file" | "web";

const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|heic|heif|ico|jpe?g|jfif|png|svg|tiff?|webp)$/i;
const AVATAR_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const AVATAR_EXTENSION = /\.(?:jpe?g|png|webp)$/i;

function isImageFile(file: File) {
  return file.type.toLowerCase().startsWith("image/") || IMAGE_EXTENSION.test(file.name);
}

function normalizeMediaUrl(value: string, apiBase: string) {
  if (!value) return "";
  try {
    const parsed = new URL(value, `${apiBase}/`);
    // API self-host có thể trả localhost trong streamUrl; thay bằng host công khai.
    if (["localhost", "127.0.0.1"].includes(parsed.hostname)) {
      const base = new URL(apiBase);
      parsed.protocol = base.protocol;
      parsed.hostname = base.hostname;
      parsed.port = base.port;
    }
    return parsed.toString();
  } catch {
    return value;
  }
}

function resolveStorageGroup(file: File, requestedGroup: MediaStorageGroup): MediaStorageGroup {
  if (requestedGroup === "minhchung") return "minhchung";
  if (requestedGroup === "file") return "file";
  if (requestedGroup === "avatar") {
    const mimeType = file.type.toLowerCase();
    if (!(AVATAR_MIME_TYPES.has(mimeType) || (!mimeType && AVATAR_EXTENSION.test(file.name)))) {
      throw new Error("Ảnh đại diện chỉ chấp nhận tệp JPG, PNG hoặc WEBP.");
    }
    return "avatar";
  }

  // Nhóm web chỉ giữ ảnh; tệp không phải ảnh tự chuyển sang nhóm file.
  return isImageFile(file) ? "web" : "file";
}

function uniqueUploadName(file: File) {
  const extension = file.name.match(/\.[^.]+$/)?.[0] || "";
  const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(0, 80) || "media";
  return `${baseName}-${Date.now()}${extension}`;
}

async function prepareImageForUpload(file: File) {
  // Giữ nguyên file gốc: không resize, không đổi định dạng, không giảm chất lượng.
  return file;
}

export async function uploadMediaFile(file: File, group: MediaStorageGroup, folder = "", preferStream = false) {
  const preparedFile = await prepareImageForUpload(file);
  const storageGroup = resolveStorageGroup(preparedFile, group);
  const apiBase = (process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_URL || "https://media.khanhduy.id.vn").replace(/\/$/, "");
  const apiKey = process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_KEY;
  if (!apiKey) throw new Error("Chưa cấu hình NEXT_PUBLIC_MEDIA_STORAGE_API_KEY cho upload trực tiếp.");

  let folderId = "";
  let folderCreationFailed = false;
  if (folder.trim()) {
    const folderResponse = await fetch(`${apiBase}/api/v1/${storageGroup}/create`, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ folder: folder.trim() }),
    });
    const folderResult = await folderResponse.json().catch(() => null);
    if (folderResponse.ok && typeof folderResult?.folderId === "string" && folderResult.folderId.trim()) {
      folderId = folderResult.folderId;
    } else if (storageGroup === "minhchung" && folderResponse.status >= 500) {
      // The API can store proof files in the group's default folder when creation fails.
      folderCreationFailed = true;
    } else {
      const message = typeof folderResult?.error === "string" ? folderResult.error : "Không tạo được thư mục Media.";
      throw new Error(`${message} (HTTP ${folderResponse.status})`);
    }
  }

  const body = new FormData();
  // Keep the original File as-is. The optional third argument only changes
  // the Drive filename; it does not re-encode, resize, or recompress bytes.
  body.append("file", preparedFile, uniqueUploadName(preparedFile));
  const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
  const response = await fetch(`${apiBase}/api/v1/${storageGroup}/upload${query}`, {
    method: "POST",
    headers: { "X-API-Key": apiKey },
    body,
  });
  const result = await response.json().catch(() => null);
  const thumbnailUrl = typeof result?.thumbnailUrl === "string" ? normalizeMediaUrl(result.thumbnailUrl.trim(), apiBase) : "";
  const streamUrl = typeof result?.streamUrl === "string" ? normalizeMediaUrl(result.streamUrl.trim(), apiBase) : "";
  const responseUrl = typeof result?.url === "string" ? normalizeMediaUrl(result.url.trim(), apiBase) : "";
  const displayUrl = preferStream
    ? (streamUrl || thumbnailUrl || responseUrl)
    : isImageFile(preparedFile) ? (thumbnailUrl || streamUrl || responseUrl) : (streamUrl || responseUrl);
  if (!response.ok || !displayUrl) {
    const message = typeof result?.error === "string" ? result.error : "Không tải được tệp lên Media API.";
    const stage = folderCreationFailed ? "Tải vào thư mục minh chứng mặc định" : "Tải tệp";
    throw new Error(`${stage} (HTTP ${response.status}). ${message}`);
  }
  return displayUrl;
}

export async function deleteMediaFile(url: string) {
  const apiBase = (process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_URL || "https://media.khanhduy.id.vn").replace(/\/$/, "");
  const apiKey = process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_KEY;
  if (!apiKey) throw new Error("Chưa cấu hình NEXT_PUBLIC_MEDIA_STORAGE_API_KEY cho xóa tệp.");
  const parsed = new URL(url);
  const match = parsed.pathname.match(/^\/api\/v1\/(minhchung|avatar|file|web)\/(?:stream|thumbnail)\/([A-Za-z0-9_-]+)$/);
  const group = match?.[1] || parsed.pathname.match(/^\/api\/v1\/(minhchung|avatar|file|web)\/(?:stream|thumbnail)$/)?.[1];
  const fileId = match?.[2] || parsed.searchParams.get("id") || parsed.searchParams.get("fileId");
  if (parsed.hostname !== new URL(apiBase).hostname || !group || !fileId) throw new Error("URL Media không hợp lệ.");
  const response = await fetch(`${apiBase}/api/v1/${group}/delete?id=${encodeURIComponent(fileId)}`, {
    method: "DELETE", headers: { "X-API-Key": apiKey },
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || "Không xóa được tệp trên Media API.");
  return true;
}
