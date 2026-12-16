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

const proofNames = new Set<string>();

function reserveProofName(folder: string, original: string) {
  const name = original.normalize("NFC").replace(/[\\/\x00-\x1f]/g, "-").trim() || "minh-chung";
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const extension = name.slice(base.length);
  const suffix = base.match(/ \(([1-9]\d{0,8})\)$/);
  const stem = suffix ? base.slice(0, -suffix[0].length) : base;
  let candidate = name;
  let index = Number(suffix?.[1] ?? 0);
  for (;;) {
    const key = `proof-name:${folder}:${candidate.toLowerCase()}`;
    let taken = proofNames.has(key);
    try {
      taken ||= localStorage.getItem(key) === "1";
    } catch {
      // Private browsing may restrict storage. In-flight names still stay distinct.
    }
    if (!taken) {
      proofNames.add(key);
      return { key, name: candidate };
    }
    candidate = `${stem} (${++index})${extension}`;
  }
}

function rememberProofName(key: string) {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // The in-memory reservation lasts until the page is closed.
  }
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

  const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
  const uploadUrl = `${apiBase}/api/v1/${storageGroup}/upload${query}`;
  const scope = folderId ? folder.trim() : "";
  const isProof = storageGroup === "minhchung";
  for (let attempt = 0; attempt < 10; attempt++) {
    const reserved = isProof ? reserveProofName(scope, preparedFile.name) : null;
    try {
      const body = new FormData();
      body.append("file", preparedFile, reserved?.name ?? uniqueUploadName(preparedFile));
      const { response, result } = await sendMediaFile(uploadUrl, apiKey, body, isProof);
      if (reserved && isNameConflict(response, result?.error)) {
        rememberProofName(reserved.key);
        continue;
      }
      const url = uploadedUrl(response, result, apiBase, preparedFile, preferStream, folderCreationFailed);
      if (reserved) rememberProofName(reserved.key);
      return url;
    } catch (error) {
      if (reserved) proofNames.delete(reserved.key);
      throw error;
    }
  }
  throw new Error("Tên minh chứng đã tồn tại sau nhiều lần đổi tên. Vui lòng chọn tên khác.");
}

function isNameConflict(response: Response, message: unknown) {
  if (response.status === 409) return true;
  if (response.ok || typeof message !== "string") return false;
  return /trùng tên|(?:tệp|file|tên).{0,80}đã tồn tại|duplicate file|file.{0,80}already exists/i.test(message);
}

async function sendMediaFile(uploadUrl: string, apiKey: string, body: FormData, isProof: boolean) {
  const sendFile = () => fetch(uploadUrl, {
    method: "POST",
    headers: { "X-API-Key": apiKey },
    body,
  });
  let response = await sendFile();
  let result = await response.json().catch(() => null);
  if (isProof && response.status >= 500 && typeof result?.error === "string" && !isNameConflict(response, result.error)) {
    // Only retry a failure reported by Media. An interrupted connection may have stored the file.
    await new Promise((resolve) => setTimeout(resolve, 900));
    response = await sendFile();
    result = await response.json().catch(() => null);
  }
  return { response, result };
}

function uploadedUrl(
  response: Response,
  result: { thumbnailUrl?: string; streamUrl?: string; url?: string; error?: string } | null,
  apiBase: string,
  preparedFile: File,
  preferStream: boolean,
  folderCreationFailed: boolean,
) {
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
