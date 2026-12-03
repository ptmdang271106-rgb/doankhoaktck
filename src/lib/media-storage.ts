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

export async function uploadMediaFile(file: File, group: MediaStorageGroup, folder = "") {
  const storageGroup = resolveStorageGroup(file, group);
  const body = new FormData();
  body.append("file", uniqueUploadFile(file));
  const params = new URLSearchParams({ group: storageGroup, mimeType: file.type.toLowerCase() });
  if (folder.trim()) params.set("folder", folder.trim());
  const response = await fetch(`/api/media-storage?${params.toString()}`, { method: "POST", body });
  const result = await response.json().catch(() => null);
  const thumbnailUrl = typeof result?.thumbnailUrl === "string" ? result.thumbnailUrl.trim() : "";
  const streamUrl = typeof result?.streamUrl === "string" ? result.streamUrl.trim() : "";
  const responseUrl = typeof result?.url === "string" ? result.url.trim() : "";
  const displayUrl = isImageFile(file) ? (thumbnailUrl || streamUrl || responseUrl) : (streamUrl || responseUrl);
  if (!response.ok || !displayUrl) throw new Error(result?.error || "Không tải được tệp lên Media API.");
  return displayUrl;
}

export async function deleteMediaFile(url: string) {
  const response = await fetch("/api/media-storage", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || "Không xóa được tệp trên Media API.");
  return true;
}
