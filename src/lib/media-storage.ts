export type MediaStorageGroup = "minhchung" | "avatar" | "file" | "web";

const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|heic|heif|ico|jpe?g|jfif|png|svg|tiff?|webp)$/i;
const AVATAR_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const AVATAR_EXTENSION = /\.(?:jpe?g|png|webp)$/i;

function isImageFile(file: File) {
  return file.type.toLowerCase().startsWith("image/") || IMAGE_EXTENSION.test(file.name);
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

function uniqueUploadFile(file: File) {
  const extension = file.name.match(/\.[^.]+$/)?.[0] || "";
  const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(0, 80) || "media";
  return new File([file], `${baseName}-${Date.now()}${extension}`, { type: file.type, lastModified: file.lastModified });
}

async function prepareImageForUpload(file: File) {
  if (!isImageFile(file) || file.size <= 8 * 1024 * 1024 || typeof window === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

export async function uploadMediaFile(file: File, group: MediaStorageGroup, folder = "") {
  const preparedFile = await prepareImageForUpload(file);
  const storageGroup = resolveStorageGroup(preparedFile, group);
  const apiBase = (process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_URL || "https://media.khanhduy.id.vn").replace(/\/$/, "");
  const apiKey = process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_KEY;
  if (!apiKey) throw new Error("Chưa cấu hình NEXT_PUBLIC_MEDIA_STORAGE_API_KEY cho upload trực tiếp.");

  let folderId = "";
  if (folder.trim()) {
    const folderResponse = await fetch(`${apiBase}/api/v1/${storageGroup}/create`, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ folder: folder.trim() }),
    });
    const folderResult = await folderResponse.json().catch(() => null);
    if (!folderResponse.ok || typeof folderResult?.folderId !== "string") {
      throw new Error(folderResult?.error || "Không tạo được thư mục Media.");
    }
    folderId = folderResult.folderId;
  }

  const body = new FormData();
  body.append("file", uniqueUploadFile(preparedFile));
  const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
  const response = await fetch(`${apiBase}/api/v1/${storageGroup}/upload${query}`, {
    method: "POST",
    headers: { "X-API-Key": apiKey },
    body,
  });
  const result = await response.json().catch(() => null);
  const thumbnailUrl = typeof result?.thumbnailUrl === "string" ? result.thumbnailUrl.trim() : "";
  const streamUrl = typeof result?.streamUrl === "string" ? result.streamUrl.trim() : "";
  const responseUrl = typeof result?.url === "string" ? result.url.trim() : "";
  const displayUrl = isImageFile(preparedFile) ? (thumbnailUrl || streamUrl || responseUrl) : (streamUrl || responseUrl);
  if (!response.ok || !displayUrl) throw new Error(result?.error || "Không tải được tệp lên Media API.");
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
